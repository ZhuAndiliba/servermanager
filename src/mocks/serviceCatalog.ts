import { fleet } from './fleet'
import { webIncident } from './hosts'
import { getWorkloads, siteStatusLabels } from './workloads'

interface InstanceRef {
  hostId: string
  section: 'services' | 'docker'
  target: string
}

interface CatalogEntry {
  id: string
  name: string
  environment: '生产' | '测试' | '备份'
  instances: InstanceRef[]
  entry?: { hostId: string; siteId: string }
}

// 归属与入口分别登记；同镜像、同名 unit 或同机部署均不构成关联。
export const serviceCatalog: readonly CatalogEntry[] = [
  {
    id: 'production-api', name: '生产 API', environment: '生产',
    instances: [
      { hostId: webIncident.hostId, section: 'docker', target: webIncident.container },
      { hostId: 'app-tyo-02', section: 'services', target: 'production-api.service' },
    ],
    entry: { hostId: webIncident.hostId, siteId: webIncident.domain },
  },
  {
    id: 'console-web', name: '管理控制台', environment: '生产',
    instances: [{ hostId: 'web-hkg-01', section: 'docker', target: 'console-web' }],
    entry: { hostId: 'web-hkg-01', siteId: 'console.example.test' },
  },
  {
    id: 'job-scheduler', name: '作业调度', environment: '生产',
    instances: [{ hostId: 'app-tyo-02', section: 'docker', target: 'job-scheduler' }],
    entry: { hostId: 'app-tyo-02', siteId: 'jobs.example.test' },
  },
  {
    id: 'test-worker', name: '测试任务执行器', environment: '测试',
    instances: [{ hostId: 'worker-sin-01', section: 'docker', target: 'test-worker' }],
    entry: { hostId: 'worker-sin-01', siteId: 'worker.example.test' },
  },
  {
    id: 'edge-status', name: '边缘状态页', environment: '生产',
    instances: [{ hostId: 'edge-icn-01', section: 'docker', target: 'edge-status' }],
    entry: { hostId: 'edge-icn-01', siteId: 'status.example.test' },
  },
  {
    id: 'primary-db', name: '主数据库', environment: '生产',
    instances: [{ hostId: 'db-iad-01', section: 'services', target: 'postgresql@16-main.service' }],
  },
  {
    id: 'snapshot-backup', name: '快照备份', environment: '备份',
    instances: [
      { hostId: 'backup-fra-01', section: 'services', target: 'backup-agent.service' },
      { hostId: 'db-iad-01', section: 'services', target: 'backup-agent.service' },
    ],
  },
  {
    id: 'report-worker', name: '离线报表', environment: '生产',
    instances: [{ hostId: 'web-hkg-01', section: 'services', target: 'report-worker.service' }],
  },
]

export function servicesOnHost(hostId: string) {
  return serviceCatalog.flatMap(({ id, name, instances }) => {
    const local = instances.filter((item) => item.hostId === hostId).map(({ target, section }) => ({ target, section }))
    return local.length ? [{ id, name, instances: local }] : []
  })
}

export type InstanceState = 'running' | 'stopped' | 'unknown'
interface InstanceObservation extends InstanceRef {
  hostName: string
  region: string
  state: InstanceState
  label: string
  changedAt?: string
  note?: string
}

function observeInstance(ref: InstanceRef): InstanceObservation {
  const host = fleet.value.find((item) => item.id === ref.hostId)
  const base = { ...ref, hostName: host?.name ?? '未登记主机', region: host?.region ?? '未知' }
  if (!host || host.heartbeat !== 'fresh') {
    return { ...base, state: 'unknown', label: '未知', note: host ? '探针心跳中断' : '主机不在清单中' }
  }
  if (host.ssh !== 'ready') return { ...base, state: 'unknown', label: '未知', note: '管理连接不可用，仅有历史快照' }
  const workloads = getWorkloads(ref.hostId)
  if (ref.section === 'services') {
    const unit = workloads.services.find((item) => item.id === ref.target)
    if (unit) return {
      ...base, state: unit.state === 'active' ? 'running' : 'stopped',
      label: unit.state === 'active' ? '运行中' : '已停止', changedAt: unit.changedAt,
    }
  } else {
    const container = workloads.containers.find((item) => item.id === ref.target)
    if (container) return {
      ...base, state: container.state === 'running' ? 'running' : 'stopped',
      label: container.state === 'running' ? '运行中' : '已退出', changedAt: container.changedAt,
      note: container.state === 'exited' && container.exitCode !== null ? `退出码 ${container.exitCode}` : undefined,
    }
  }
  return { ...base, state: 'unknown', label: '未知', note: '采样中未找到登记对象' }
}

interface EntryObservation {
  state: 'pass' | 'fail' | 'unknown'
  label: string
  siteId?: string
  checkedAt?: string
  note?: string
}

function observeEntry(entry: CatalogEntry['entry']): EntryObservation {
  if (!entry) return { state: 'unknown', label: '未知', note: '未配置入口检查' }
  const { hostId, siteId } = entry
  const host = fleet.value.find((item) => item.id === hostId)
  if (host?.heartbeat !== 'fresh') return { siteId, state: 'unknown', label: '未知', note: '入口主机无新采样' }
  const site = getWorkloads(hostId).sites.find((item) => item.id === siteId)
  if (site?.observedResponse) {
    const pass = site.observedResponse === '200'
    return { siteId, checkedAt: site.checkedAt, state: pass ? 'pass' : 'fail', label: siteStatusLabels[site.observedResponse] }
  }
  return { siteId, state: 'unknown', label: '未知', note: '没有可确认的入口观测' }
}

export const serviceStateLabels = {
  running: '全部运行', partial: '部分停止', stopped: '全部停止', uncertain: '部分未知', unknown: '未知',
} as const
export type ServiceState = keyof typeof serviceStateLabels

export function getServiceInventory() {
  return serviceCatalog.map(({ instances: refs, entry, ...meta }) => {
    const instances = refs.map(observeInstance)
    const total = instances.length
    const running = instances.filter((item) => item.state === 'running').length
    const stopped = instances.filter((item) => item.state === 'stopped').length
    const unknown = total - running - stopped
    const state: ServiceState = unknown === total ? 'unknown' : stopped === total ? 'stopped' : stopped ? 'partial'
      : unknown ? 'uncertain' : 'running'
    return { ...meta, instances, total, running, stopped, unknown, state, entry: observeEntry(entry) }
  })
}

export type ServiceRow = ReturnType<typeof getServiceInventory>[number]
