export type Section = 'overview' | 'events' | 'disks' | 'services' | 'docker' | 'network' | 'sites' | 'ssh' | 'activity'

export interface Host {
  id: string
  name: string
  group: string
  os: string
  region: string
  uptime?: string
  heartbeat: 'fresh' | 'stale'
  observedAt: string
  ssh: 'ready' | 'failed' | 'unknown'
  metrics?: { cpu: number; memory: string; memoryUsage: number; disk: string; diskUsage: number; up: string; down: string }
  alert?: { label: string; section: Section }
}

export const hosts: Host[] = [
  {
    id: 'web-hkg-01', name: '香港 · Web 01', group: '生产', os: 'Ubuntu 24.04 LTS',
    region: 'HKG', uptime: '28 天 06 小时', heartbeat: 'fresh', observedAt: '21:40:12', ssh: 'ready',
    metrics: { cpu: 24, memory: '3.2 / 8 GB', memoryUsage: 40, disk: '/', diskUsage: 48, up: '2.1', down: '8.4' },
    alert: { label: '站点 HTTP 502', section: 'sites' },
  },
  {
    id: 'app-tyo-02', name: '东京 · 应用与异步任务调度节点 02', group: '生产', os: 'Debian 12',
    region: 'NRT', uptime: '12 天 19 小时', heartbeat: 'fresh', observedAt: '21:40:09', ssh: 'ready',
    metrics: { cpu: 41, memory: '4.8 / 8 GB', memoryUsage: 60, disk: '/var', diskUsage: 92, up: '0.8', down: '2.3' },
    alert: { label: '/var 空间不足', section: 'disks' },
  },
  {
    id: 'backup-fra-01', name: '法兰克福 · Backup 01', group: '备份', os: 'Debian 12',
    region: 'FRA', heartbeat: 'stale', observedAt: '21:34:05', ssh: 'unknown',
  },
  {
    id: 'worker-sin-01', name: '新加坡 · Worker 01', group: '测试', os: 'Ubuntu 22.04 LTS',
    region: 'SIN', uptime: '6 天 04 小时', heartbeat: 'fresh', observedAt: '21:40:11', ssh: 'failed',
    metrics: { cpu: 12, memory: '1.3 / 4 GB', memoryUsage: 33, disk: '/', diskUsage: 39, up: '0.2', down: '0.6' },
  },
  {
    id: 'edge-icn-01', name: '首尔 · Edge 01', group: '生产', os: 'Debian 12',
    region: 'ICN', uptime: '41 天 08 小时', heartbeat: 'fresh', observedAt: '21:40:10', ssh: 'ready',
    metrics: { cpu: 8, memory: '0.9 / 4 GB', memoryUsage: 23, disk: '/', diskUsage: 31, up: '0.3', down: '1.4' },
  },
  {
    id: 'db-iad-01', name: '弗吉尼亚 · Database 01', group: '生产', os: 'Debian 12',
    region: 'IAD', uptime: '63 天 12 小时', heartbeat: 'fresh', observedAt: '21:40:10', ssh: 'ready',
    metrics: { cpu: 19, memory: '11.2 / 16 GB', memoryUsage: 70, disk: '/data', diskUsage: 64, up: '1.8', down: '3.6' },
  },
]

export const heartbeatLabels = { fresh: '探针在线', stale: '心跳中断' }
export const sshLabels = { ready: 'SSH 可连接', failed: 'SSH 连接失败', unknown: 'SSH 未测试' }

export const sections: { label: string; items: { id: Section; label: string }[] }[] = [
  { label: '监控', items: [{ id: 'overview', label: '概览' }, { id: 'events', label: '事件' }] },
  {
    label: '资源与服务', items: [
      { id: 'disks', label: '磁盘' }, { id: 'services', label: '系统服务' },
      { id: 'docker', label: 'Docker' }, { id: 'network', label: '网络与端口' },
    ],
  },
  { label: '站点与访问', items: [{ id: 'sites', label: '网站与 Nginx' }, { id: 'ssh', label: 'SSH 与公钥' }] },
  { label: '记录', items: [{ id: 'activity', label: '操作记录' }] },
]

export const webIncident = {
  hostId: 'web-hkg-01',
  domain: 'api.example.test',
  container: 'api-web',
  upstream: '127.0.0.1:8080',
  time: '21:36:08',
  nginxLog: '21:36:08 [error] connect() failed (111: Connection refused) while connecting to upstream\nupstream: "http://127.0.0.1:8080/health"\nrequest: "GET /health HTTP/1.1", status: 502',
  containerLog: '21:36:06 [info] Stopping api-web\n21:36:07 [error] Process exited with code 1',
}
