import { reactive } from 'vue'
import { fleet } from './fleet'
import { serviceCatalog } from './serviceCatalog'
import { getWorkloads, siteStatusLabels } from './workloads'

export const domainSnapshotDate = '2026-11-29'
const dayMs = 86_400_000

interface Zone {
  owner: string
  registrar: string
  registrationExpiry: string | null
  autoRenew: boolean | null
  dnsProvider: string
}

const zones: Record<string, Zone> = {
  'example.test': { owner: '平台运维组', registrar: '演示注册商 A', registrationExpiry: '2027-06-30', autoRenew: true, dnsProvider: '主 DNS 托管区' },
  'edge-lab.test': { owner: '边缘网络组', registrar: '演示注册商 B', registrationExpiry: '2026-12-12', autoRenew: false, dnsProvider: '实验 DNS 托管区' },
}

type AddressRecord = { type: 'A' | 'AAAA' | 'CNAME' | 'TXT'; name: string; value: string; ttl: number }
interface Binding {
  id: string
  zone: string
  record: AddressRecord
  expected: string | null
  answer: string | null
  hostId?: string
  extra?: AddressRecord[]
}

function binding(id: string, zone: string, hostId: string | undefined, address: string, options: Partial<Pick<Binding, 'expected' | 'answer' | 'extra'>> = {}): Binding {
  return { id, zone, hostId, record: { type: 'A', name: id, value: address, ttl: 300 }, expected: address, answer: address, ...options }
}

const bindings = [
  binding('api.example.test', 'example.test', 'web-hkg-01', '192.0.2.10'),
  binding('console.example.test', 'example.test', 'web-hkg-01', '192.0.2.10'),
  binding('jobs.example.test', 'example.test', 'app-tyo-02', '198.51.100.24', { expected: '198.51.100.20' }),
  binding('status.example.test', 'example.test', 'edge-icn-01', '203.0.113.30'),
  binding('worker.example.test', 'example.test', 'worker-sin-01', '203.0.113.40', { answer: null }),
  binding('edge-lab.test', 'edge-lab.test', undefined, '192.0.2.70', { extra: [{ type: 'TXT', name: 'edge-lab.test', value: 'environment=lab', ttl: 3600 }] }),
  binding('preview.edge-lab.test', 'edge-lab.test', undefined, '192.0.2.71', { answer: null }),
]

export interface DomainRow {
  id: string; zone: string; owner: string; registrar: string; registrationExpiry: string | null; registrationDays: number | null; autoRenew: boolean | null; dnsProvider: string
  dnsStatus: 'matched' | 'mismatch' | 'unknown'; expected: string | null; observed: string | null; observedAt: string | null
  records: AddressRecord[]; tlsExpiry: string | null; tlsDays: number | null; http: string | null; issues: string[]
  services: { id: string; name: string }[]; sites: { hostId: string; hostName: string; siteId: string }[]
}

type ChangeEntry = { at: string; text: string }
const dns = reactive<Record<string, { published: string; answer: string | null; at: string | null; history: ChangeEntry[] }>>(Object.fromEntries(bindings.map((b) => [b.id, { published: b.record.value, answer: b.answer, at: b.answer !== null ? '21:40:05' : null, history: [] }])))
const reminders = reactive<Record<string, number>>({})
let checks = 0
function sampleTime() {
  const start = Date.parse(`${domainSnapshotDate}T21:40:12Z`)
  return new Date(start + (++checks * 1000)).toISOString().slice(11, 19)
}
function daysUntil(date: string | null) {
  return date ? Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${domainSnapshotDate}T00:00:00Z`)) / dayMs) : null
}

export function getDomainInventory(): DomainRow[] {
  return bindings.map((b) => {
    const zone = zones[b.zone]!
    const state = dns[b.id]!
    const host = fleet.value.find((item) => item.id === b.hostId)
    const site = host && getWorkloads(host.id).sites.find((item) => item.id === b.id)
    const tlsExpiry = site?.certificateExpiry ?? null
    const tlsDays = daysUntil(tlsExpiry)
    const registrationDays = daysUntil(zone.registrationExpiry)
    const dnsStatus = state.answer === null || b.expected === null ? 'unknown' : state.answer === b.expected ? 'matched' : 'mismatch'
    const http = site ? siteStatusLabels[site.observedResponse] : null
    const issues: string[] = []
    if (registrationDays !== null && registrationDays <= 30) issues.push(registrationDays < 0 ? '注册域已到期' : '注册域即将到期')
    if (tlsDays !== null && tlsDays <= 30) issues.push(tlsDays < 0 ? '证书已到期' : '证书即将到期')
    if (dnsStatus !== 'matched') issues.push(dnsStatus === 'unknown' ? 'DNS 未观测' : 'DNS 指向偏差')
    if (site && site.observedResponse !== '200') issues.push(http!)
    if (!site) issues.push('TLS / HTTP 未观测')
    return {
      id: b.id, zone: b.zone, ...zone, registrationDays, dnsStatus, expected: b.expected, observed: state.answer, observedAt: state.at,
      records: [{ ...b.record, value: state.published }, ...(b.extra ?? [])],
      tlsExpiry, tlsDays, http, issues,
      services: serviceCatalog.filter((s) => s.entry?.siteId === b.id && s.entry.hostId === b.hostId).map(({ id, name }) => ({ id, name })),
      sites: host && site ? [{ hostId: host.id, hostName: host.name, siteId: site.id }] : [],
    }
  })
}

export const hasDomain = (name: string) => bindings.some((b) => b.id === name)
export const dnsHistory = (name: string) => dns[name]?.history ?? []
export const reminderFor = (zone: string) => reminders[zone] ?? null
export function setReminder(zone: string, days: number) {
  if (!(zone in zones) || ![0, 7, 14, 30].includes(days)) return
  if (days === 0) delete reminders[zone]
  else reminders[zone] = days
}

export function applyExpectedRecord(name: string, previous: string) {
  const b = bindings.find((entry) => entry.id === name)
  const state = dns[name]
  if (!b?.expected || !state || state.published !== previous || state.published === b.expected) return false
  state.published = b.expected
  state.history.unshift({ at: sampleTime(), text: `模拟记录变更：${previous} → ${b.expected}` })
  return true
}

export function sampleDNS(name: string) {
  const state = dns[name]
  if (!state) return
  const time = sampleTime()
  state.answer = state.published
  state.at = time
  state.history.unshift({ at: time, text: `模拟 DNS 复查：主服务器观察到 ${state.answer}` })
}
