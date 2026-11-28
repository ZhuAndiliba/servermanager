import { reactive } from 'vue'
import type { Host } from '@/mocks/hosts'

interface Listener {
  address: string
  port: number
  process: string
  bind: string
}

interface Rule {
  id: string
  label: string
  port: number
  source: string
  protected?: boolean
}

interface Probe {
  id: string
  endpoint: string
  vantage: string
  reachable: boolean
}

interface MockKey {
  id: string
  label: string
  user: 'ops' | 'deploy'
  fingerprint: string
  preset: boolean
  verified: boolean
}

interface AccessSnapshot {
  listeners: Listener[]
  rules: Rule[]
  probes: Probe[]
  probedAt?: string
  passwordEnabled: boolean
  keys: MockKey[]
}

export type AccessChange =
  | { type: 'add-rule' | 'remove-rule' | 'add-key' | 'verify-key' | 'revoke-key'; id: string }
  | { type: 'probe' | 'disable-password' }

interface Profile {
  address: string
  service: string
  port: number
  publicService: boolean
  passwordEnabled: boolean
}

const profiles: Partial<Record<string, Profile>> = {
  'web-hkg-01': { address: '192.0.2.21', service: 'nginx', port: 443, publicService: true, passwordEnabled: true },
  'app-tyo-02': { address: '192.0.2.42', service: 'api-gateway', port: 8443, publicService: false, passwordEnabled: true },
  'worker-sin-01': { address: '192.0.2.63', service: 'worker-agent', port: 9000, publicService: false, passwordEnabled: true },
  'edge-icn-01': { address: '192.0.2.84', service: 'nginx', port: 443, publicService: true, passwordEnabled: false },
}

export const rulePresets: readonly Rule[] = [
  { id: 'metrics-sample', label: '指标采集', port: 9100, source: '203.0.113.0/24' },
  { id: 'alternate-https-sample', label: '备用 HTTPS', port: 9443, source: '198.51.100.0/24' },
]

export const sshUsers = [
  { name: 'ops', role: '运维管理', use: '服务器管理入口' },
  { name: 'deploy', role: '应用部署', use: '不计入管理密钥验证' },
] as const

const keySamples = [
  { id: 'ops-rotation', label: '运维轮换样例', user: 'ops', suffix: 'ROTATION' },
  { id: 'deploy-release', label: '部署发布样例', user: 'deploy', suffix: 'RELEASE' },
] as const

type KeyPreset = (typeof keySamples)[number]

function makeFingerprint(hostId: string, suffix: string) {
  return `DEMO:${hostId}/${suffix}`
}

export function getKeyPresets(hostId: string) {
  return keySamples.map((key) => ({ ...key, fingerprint: makeFingerprint(hostId, key.suffix) }))
}

const snapshots = reactive(new Map<string, AccessSnapshot>())

export function getAccessSnapshot(hostId: string) {
  const existing = snapshots.get(hostId)
  if (existing) return existing

  const profile = profiles[hostId]
  if (!profile) return undefined
  const { address, service, port, publicService, passwordEnabled } = profile
  snapshots.set(hostId, {
    listeners: [
      { address: '0.0.0.0', port: 22, process: 'sshd', bind: '所有 IPv4 接口' },
      { address, port, process: service, bind: '指定 IPv4 接口' },
      { address: '127.0.0.1', port: 9100, process: 'node_exporter', bind: '仅本机回环' },
    ],
    rules: [
      { id: 'management', label: 'SSH 管理通道', port: 22, source: '198.51.100.0/24', protected: true },
      { id: 'application', label: '应用入口', port, source: publicService ? '任意 IPv4' : '198.51.100.0/24' },
    ],
    probes: [
      { id: 'ssh', endpoint: `${address}:22`, vantage: '演示管理网', reachable: true },
      { id: 'app', endpoint: `${address}:${port}`, vantage: '演示外部探测点', reachable: publicService },
      { id: 'metrics', endpoint: `${address}:9100`, vantage: '演示外部探测点', reachable: false },
    ],
    passwordEnabled,
    keys: [
      { id: 'ops-primary', label: '运维主密钥', user: 'ops', fingerprint: makeFingerprint(hostId, 'PRIMARY'), preset: false, verified: true },
      { id: 'deploy-ci', label: '部署流水线', user: 'deploy', fingerprint: makeFingerprint(hostId, 'PIPELINE'), preset: false, verified: true },
    ],
  })
  return snapshots.get(hostId)
}

export function accessReadOnlyReason(host: Host) {
  if (host.heartbeat === 'stale') return `探针心跳中断（最后上报 ${host.observedAt} UTC），已停用模拟操作。`
  if (host.ssh === 'failed') return '模拟 SSH 连接失败，已停用模拟操作。'
  if (host.ssh !== 'ready') return '模拟 SSH 连接状态未知，已停用模拟操作。'
  return ''
}

export function isProtectedKey(snapshot: AccessSnapshot, key: MockKey) {
  return key.user === 'ops' && key.verified && !snapshot.keys.some((other) =>
    other.id !== key.id && other.user === 'ops' && other.verified,
  )
}

export function findVerifiedReplacement(snapshot: AccessSnapshot) {
  return snapshot.keys.find((key) => key.user === 'ops' && key.preset && key.verified)
}

function makePresetKey(hostId: string, preset: KeyPreset): MockKey {
  return {
    id: preset.id,
    label: preset.label,
    user: preset.user,
    fingerprint: makeFingerprint(hostId, preset.suffix),
    preset: true,
    verified: false,
  }
}

export function applyAccessChange(host: Host, change: AccessChange): string {
  const reason = accessReadOnlyReason(host)
  if (reason) throw new Error(reason)
  const snapshot = getAccessSnapshot(host.id)
  if (!snapshot) throw new Error('这台主机没有模拟访问快照。')

  switch (change.type) {
    case 'add-rule': {
      const rule = rulePresets.find((item) => item.id === change.id)
      if (!rule) throw new Error('只能添加预设 UFW 规则。')
      if (snapshot.rules.some((item) => item.id === rule.id)) throw new Error('该样例规则已存在。')
      snapshot.rules.push({ ...rule })
      return `已模拟添加「${rule.label}」${rule.port}/TCP 入站规则；监听及探测快照不变。`
    }
    case 'remove-rule': {
      const rule = snapshot.rules.find((item) => item.id === change.id)
      if (!rule) throw new Error('该规则已不存在。')
      if (rule.protected) throw new Error('SSH 管理通道受保护，不能移除此规则。')
      snapshot.rules = snapshot.rules.filter((item) => item.id !== rule.id)
      return `已模拟移除「${rule.label}」规则；监听及探测快照不变。`
    }
    case 'probe': {
      snapshot.probedAt = new Date().toISOString().slice(11, 19)
      return `已模拟探测 ${snapshot.probes.length} 个预设端点，结果来自固定样例，未发起网络请求。`
    }
    case 'add-key': {
      const preset = keySamples.find((item) => item.id === change.id)
      if (!preset) throw new Error('只能添加预设公钥样例。')
      if (snapshot.keys.some((item) => item.id === preset.id)) throw new Error('该样例公钥已存在。')
      snapshot.keys.push(makePresetKey(host.id, preset))
      return `已模拟向 ${preset.user} 添加「${preset.label}」，尚未验证。`
    }
    case 'verify-key': {
      const key = snapshot.keys.find((item) => item.id === change.id)
      if (!key?.preset || key.verified) throw new Error('该公钥不是待验证的预设样例。')
      key.verified = true
      return `「${key.label}」通过模拟登录验证；没有建立 SSH 连接。`
    }
    case 'revoke-key': {
      const key = snapshot.keys.find((item) => item.id === change.id)
      if (!key) throw new Error('该公钥已不存在。')
      if (isProtectedKey(snapshot, key)) throw new Error('必须保留至少一把已验证的管理公钥。')
      snapshot.keys = snapshot.keys.filter((item) => item.id !== key.id)
      return `已为 ${key.user} 模拟撤销「${key.label}」。`
    }
    case 'disable-password': {
      if (!snapshot.passwordEnabled) throw new Error('密码登录已在模拟策略中关闭。')
      const key = findVerifiedReplacement(snapshot)
      if (!key) throw new Error('须先添加并模拟验证一把新的运维样例公钥。')
      snapshot.passwordEnabled = false
      return `已模拟关闭密码登录，保留公钥认证；「${key.label}」已模拟验证。`
    }
  }
}
