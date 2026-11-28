import { reactive } from 'vue'
import { webIncident } from '@/mocks/hosts'
import type { Host, Section } from '@/mocks/hosts'

export type WorkloadSection = Extract<Section, 'services' | 'docker' | 'sites'>
export type ServiceAction = 'start' | 'stop' | 'restart'
export type SiteStatus = '200' | '502' | 'unreachable'

export interface WorkloadLog {
  time: string
  level: 'INFO' | 'WARN' | 'ERROR'
  message: string
}

interface Service {
  id: string
  description: string
  state: 'active' | 'inactive'
  enabled: boolean
  changedAt: string
  logs: WorkloadLog[]
}

interface Container {
  id: string
  image: string
  endpoint: string
  containerPort: number
  state: 'running' | 'exited'
  exitCode: number | null
  changedAt: string
  logs: WorkloadLog[]
}

export const nginxPresets = [
  { id: 'balanced', label: '延长上游读取超时', value: '45s', line: 'proxy_read_timeout 45s;', valid: true },
  { id: 'baseline', label: '恢复默认超时', value: '30s', line: 'proxy_read_timeout 30s;', valid: true },
  { id: 'invalid', label: '演示语法错误（缺少分号）', value: '45s', line: 'proxy_read_timeout 45s', valid: false },
] as const

type NginxPresetId = (typeof nginxPresets)[number]['id']

interface Site {
  id: string
  upstream: string
  containerId: string
  certificateExpiry: string
  observedResponse: SiteStatus
  checkedAt: string
  timeout: string
  lastReloadAt: string | null
  presetId: NginxPresetId
  check: { ok: boolean; message: string } | null
  logs: WorkloadLog[]
}

interface HostWorkloads {
  services: Service[]
  containers: Container[]
  sites: Site[]
  selection: Record<WorkloadSection, string>
}

const nginxUnit = 'nginx.service'
const snapshots = new Map<string, HostWorkloads>()

function utcTime() {
  return new Date().toISOString().slice(11, 19)
}

function service(id: string, description: string, changedAt: string, active = true, enabled = true): Service {
  return {
    id, description, changedAt, enabled, state: active ? 'active' : 'inactive',
    logs: [{ time: changedAt, level: 'INFO', message: `systemd[1]: ${active ? 'Started' : 'Stopped'} ${id}.` }],
  }
}

function container(id: string, image: string, endpoint: string, containerPort: number): Container {
  const changedAt = '20:48:02'
  return {
    id, image, endpoint, containerPort, changedAt, state: 'running', exitCode: null,
    logs: [
      { time: changedAt, level: 'INFO', message: `Container ${id} started` },
      { time: '20:48:03', level: 'INFO', message: `Listening on :${containerPort}/tcp` },
    ],
  }
}

function site(id: string, backend: Container, checkedAt: string, certificateExpiry: string): Site {
  return {
    id, upstream: backend.endpoint, containerId: backend.id, certificateExpiry, checkedAt, observedResponse: '200',
    timeout: '30s', lastReloadAt: null, presetId: 'balanced', check: null,
    logs: [{ time: checkedAt, level: 'INFO', message: 'GET /health → HTTP 200' }],
  }
}

function incidentLines(log: string): WorkloadLog[] {
  const entries: WorkloadLog[] = []
  for (const line of log.split('\n')) {
    const match = /^(\d{2}:\d{2}:\d{2}) \[(info|warn|error)\] (.*)$/.exec(line)
    if (match) {
      entries.push({ time: match[1], level: match[2].toUpperCase() as WorkloadLog['level'], message: match[3] })
    } else {
      const previous = entries.at(-1)
      if (previous) previous.message += `\n${line}`
    }
  }
  return entries
}

function seed(hostId: string): HostWorkloads {
  let services: Service[] = []
  let containers: Container[] = []
  let sites: Site[] = []
  switch (hostId) {
    case webIncident.hostId: {
      const api = container(webIncident.container, 'example/api-web:1.8.2', webIncident.upstream, 8080)
      api.state = 'exited'
      api.exitCode = 1
      api.changedAt = '21:36:07'
      api.logs.push(...incidentLines(webIncident.containerLog))
      const consoleApp = container('console-web', 'example/console:2.4.0', '127.0.0.1:8081', 3000)
      const apiSite = site(webIncident.domain, api, webIncident.time, '2027-02-18')
      apiSite.observedResponse = '502'
      apiSite.logs = incidentLines(webIncident.nginxLog)
      services = [
        service(nginxUnit, 'HTTP 反向代理', '19:24:18'),
        service('cron.service', '计划任务调度', '18:52:09'),
        service('node-exporter.service', '本地指标导出', '19:29:02'),
        service('report-worker.service', '离线报表生成', '20:00:01', false, false),
      ]
      containers = [api, consoleApp, container('web-cache', 'redis:7.4-alpine', '127.0.0.1:6379', 6379)]
      sites = [apiSite, site('console.example.test', consoleApp, '21:40:12', '2026-12-08')]
      break
    }
    case 'app-tyo-02': {
      const jobs = container('job-scheduler', 'example/job-scheduler:3.6.1', '127.0.0.1:9000', 9000)
      services = [
        service('app-gateway.service', '应用进程网关', '19:40:05'),
        service('production-api.service', '生产 API · 东京实例', '20:12:46'),
        service(nginxUnit, 'HTTP 反向代理', '19:43:05'),
        service('cron.service', '计划任务调度', '19:15:21'),
      ]
      containers = [jobs, container('job-queue', 'redis:7.4-alpine', '127.0.0.1:6380', 6379)]
      sites = [site('jobs.example.test', jobs, '21:40:09', '2027-02-11')]
      break
    }
    case 'backup-fra-01':
      services = [service('backup-agent.service', '本地快照代理', '20:15:20'), service('cron.service', '计划任务调度', '18:20:12')]
      break
    case 'worker-sin-01': {
      const worker = container('test-worker', 'example/worker:0.9.4', '127.0.0.1:8091', 8091)
      services = [service('worker-agent.service', '测试任务执行', '20:10:21'), service(nginxUnit, 'HTTP 反向代理', '20:18:11')]
      containers = [worker, container('test-cache', 'redis:7.4-alpine', '127.0.0.1:6379', 6379)]
      sites = [site('worker.example.test', worker, '21:39:16', '2027-01-29')]
      break
    }
    case 'edge-icn-01': {
      const status = container('edge-status', 'example/edge-status:1.4.0', '127.0.0.1:8082', 8080)
      services = [service(nginxUnit, 'HTTP 反向代理', '19:26:05'), service('node-exporter.service', '本地指标导出', '18:43:14')]
      containers = [status, container('edge-cache', 'redis:7.4-alpine', '127.0.0.1:6379', 6379)]
      sites = [site('status.example.test', status, '21:40:10', '2027-02-06')]
      break
    }
    case 'db-iad-01':
      services = [service('postgresql@16-main.service', 'PostgreSQL 主实例', '17:42:03'), service('backup-agent.service', '本地快照代理', '18:13:28')]
      break
  }
  return {
    services, containers, sites,
    selection: { services: services[0]?.id ?? '', docker: containers[0]?.id ?? '', sites: sites[0]?.id ?? '' },
  }
}

export function getWorkloads(hostId: string): HostWorkloads {
  let snapshot = snapshots.get(hostId)
  if (!snapshot) {
    snapshot = reactive(seed(hostId))
    snapshots.set(hostId, snapshot)
  }
  return snapshot
}

export function workloadBlockedReason(host: Host): string | undefined {
  if (host.heartbeat === 'stale') return '探针心跳已中断，无法确认主机状态。'
  if (host.ssh === 'failed') return 'SSH 管理连接失败。'
  if (host.ssh !== 'ready') return 'SSH 管理连接尚未就绪。'
}

function assertWritable(host: Host) {
  const reason = workloadBlockedReason(host)
  if (reason) throw new Error(`${reason} 未执行模拟变更。`)
}

export function nginxRunning(workloads: HostWorkloads): boolean {
  return workloads.services.some((unit) => unit.id === nginxUnit && unit.state === 'active')
}

export function getSiteStatus(workloads: HostWorkloads, target: Site): SiteStatus {
  if (!nginxRunning(workloads)) return 'unreachable'
  return workloads.containers.some((item) => item.id === target.containerId && item.state === 'running') ? '200' : '502'
}

export const siteStatusLabels: Record<SiteStatus, string> = {
  '200': 'HTTP 200', '502': 'HTTP 502', unreachable: '不可达',
}

export function siteHealthy(hostId: string): boolean {
  const workloads = getWorkloads(hostId)
  const primary = workloads.sites[0]
  return Boolean(primary && getSiteStatus(workloads, primary) === '200')
}

function observeSite(workloads: HostWorkloads, target: Site, time: string): SiteStatus {
  const status = getSiteStatus(workloads, target)
  target.checkedAt = time
  target.observedResponse = status
  target.logs.push({
    time,
    level: status === '200' ? 'INFO' : 'ERROR',
    message: status === 'unreachable' ? '模拟复检：Nginx 未运行，站点未返回 HTTP 响应' : `模拟复检：GET /health → ${siteStatusLabels[status]}`,
  })
  return status
}

export function applyServiceAction(host: Host, unitId: string, action: ServiceAction): string {
  assertWritable(host)
  const workloads = getWorkloads(host.id)
  const unit = workloads.services.find((item) => item.id === unitId)
  if (!unit) throw new Error('未找到该服务。')
  if (action === 'start' ? unit.state === 'active' : unit.state !== 'active') throw new Error('服务状态已变化，请重新查看后操作。')
  const time = utcTime()
  unit.state = action === 'stop' ? 'inactive' : 'active'
  unit.changedAt = time
  const state = { start: '已启动', stop: '已停止', restart: '已重启' }[action]
  unit.logs.push({ time, level: 'INFO', message: `模拟操作：${unit.id} ${state}（${unit.state}）` })
  if (unitId === nginxUnit) workloads.sites.forEach((target) => observeSite(workloads, target, time))
  return `${unit.id} ${state}，开机启用设置未变更。`
}

export function applyContainerRestart(host: Host, containerId: string): string {
  assertWritable(host)
  const workloads = getWorkloads(host.id)
  const target = workloads.containers.find((item) => item.id === containerId)
  if (!target) throw new Error('未找到该容器。')
  const relatedSites = workloads.sites.filter((item) => item.containerId === containerId)
    .map((item) => ({ item, before: getSiteStatus(workloads, item) }))
  const time = utcTime()
  target.state = 'running'
  target.exitCode = null
  target.changedAt = time
  target.logs.push(
    { time, level: 'INFO', message: `模拟重启：${target.id} 已启动，监听 :${target.containerPort}/tcp` },
    { time, level: 'INFO', message: '模拟容器健康检查通过' },
  )
  const results = relatedSites.map(({ item, before }) => {
    const after = observeSite(workloads, item, time)
    return `${item.id} ${before === '502' && after === '200' ? '已由 HTTP 502 恢复至 HTTP 200' : siteStatusLabels[after]}`
  })
  return `${target.id} 已模拟重启。${results.length ? `${results.join('；')}。` : ''}`
}

export function selectNginxPreset(target: Site, id: NginxPresetId) {
  if (target.presetId === id) return
  target.presetId = id
  target.check = null
}

export function getNginxPreset(target: Site) {
  return nginxPresets.find((preset) => preset.id === target.presetId) ?? nginxPresets[0]
}

export function checkNginxPreset(target: Site) {
  const preset = getNginxPreset(target)
  if (`proxy_read_timeout ${target.timeout};` === preset.line) return
  target.check = preset.valid
    ? { ok: true, message: '预设语法通过。该检查不验证上游或站点健康。' }
    : { ok: false, message: '预设语法未通过：proxy_read_timeout 指令末尾缺少分号。' }
}

export function applyNginxReload(host: Host, domain: string, presetId: NginxPresetId): string {
  assertWritable(host)
  const workloads = getWorkloads(host.id)
  if (!nginxRunning(workloads)) throw new Error('Nginx 未运行，不能重载。')
  const target = workloads.sites.find((item) => item.id === domain)
  if (!target || target.presetId !== presetId || !target.check?.ok) throw new Error('配置差异已变化，请重新进行模拟检查。')
  const preset = getNginxPreset(target)
  const time = utcTime()
  target.timeout = preset.value
  target.lastReloadAt = time
  target.check = null
  target.logs.push({ time, level: 'INFO', message: `模拟重载成功：${preset.line}` })
  const status = observeSite(workloads, target, time)
  return `${domain} 已模拟重载，采用 ${preset.line} 复检：${siteStatusLabels[status]}。`
}
