import { ref } from 'vue'
import { hosts as initialHosts, webIncident } from './hosts'
import type { Host, Section } from './hosts'
import { getSiteStatus, getWorkloads } from './workloads'

export const fleet = ref<Host[]>([...initialHosts])

interface Incident {
  section: Section
  label: string
  detail: string
  time: string
  tone: 'fault' | 'warning'
}

export function incidentsFor(host: Host): Incident[] {
  if (host.heartbeat === 'stale') return [{ section: 'events', label: '心跳中断', detail: '未收到探针的新采样；机器状态未确认。', time: '21:39:05', tone: 'fault' }]
  if (host.ssh === 'failed') return [{ section: 'ssh', label: 'SSH 连接失败', detail: '探针仍在上报，最近一次管理连接未通过。', time: '21:39:32', tone: 'warning' }]
  if (host.alert?.section === 'disks') return [{ ...host.alert, detail: '持久挂载点容量超过 90% 告警阈值。', time: '21:39:50', tone: 'warning' }]
  if (host.id === webIncident.hostId) {
    const workloads = getWorkloads(host.id)
    const site = workloads.sites.find((item) => item.id === webIncident.domain)
    if (site) {
      const status = getSiteStatus(workloads, site)
      if (status !== '200') {
        return [{
          section: 'sites', label: status === '502' ? '站点 HTTP 502' : '站点不可达', time: site.checkedAt, tone: 'fault',
          detail: status === '502' ? `${site.id} 无法连接上游容器。` : `${site.id} 未收到 Nginx 的 HTTP 响应。`,
        }]
      }
    }
  }
  return []
}

export function addDemoHost(input: { name: string; group: string; os: string }) {
  const host: Host = {
    ...input, id: `demo-${String(fleet.value.length + 1).padStart(2, '0')}`, region: 'LAB',
    heartbeat: 'fresh', observedAt: '21:40:12', ssh: 'unknown', uptime: '0 天 01 小时',
    metrics: { cpu: 6, memory: '0.8 / 4 GB', memoryUsage: 20, disk: '/', diskUsage: 24, up: '0.1', down: '0.4' },
  }
  fleet.value.push(host)
  return host
}
