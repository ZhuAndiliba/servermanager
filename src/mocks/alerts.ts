import { isEnabled, sectionEnabled } from '@/composables/usePlugins'
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { domainSnapshotDate, getDomainInventory } from './domains'
import { fleet, incidentsFor } from './fleet'
import { webIncident } from './hosts'

interface AlertRow {
  id: string
  label: string
  detail: string
  resource: string
  time: string
  tone: 'warning' | 'fault'
  to: RouteLocationRaw
}

export const activeAlerts = computed(() => {
  const alerts: AlertRow[] = fleet.value.flatMap((host) => incidentsFor(host).filter((issue) => sectionEnabled(issue.section)).map((issue) => ({
    ...issue, id: `${host.id}:${issue.section}`, resource: host.name,
    to: { name: 'host', params: { hostId: host.id, section: issue.section }, query: issue.section === 'sites' && host.id === webIncident.hostId ? { object: webIncident.domain } : {} },
  })))
  if (!isEnabled('domains')) return alerts
  const expiringZones = new Set<string>()
  for (const domain of getDomainInventory()) {
    const to = { name: 'domain-detail', params: { domainId: domain.id } }
    if (domain.dnsStatus === 'mismatch') alerts.push({
      id: `dns:${domain.id}`, label: 'DNS 指向偏差', detail: `预期 ${domain.expected}，主服务器观察到 ${domain.observed}。`, resource: domain.id, time: domain.observedAt ?? '—', tone: 'warning', to,
    })
    if (domain.tlsDays !== null && domain.tlsDays <= 30) alerts.push({
      id: `tls:${domain.id}`, label: domain.tlsDays < 0 ? 'TLS 证书已到期' : 'TLS 证书即将到期', detail: `证书有效期至 ${domain.tlsExpiry}。`, resource: domain.id, time: domainSnapshotDate, tone: domain.tlsDays < 0 ? 'fault' : 'warning', to,
    })
    if (domain.registrationDays !== null && domain.registrationDays <= 30 && !expiringZones.has(domain.zone)) {
      expiringZones.add(domain.zone)
      alerts.push({ id: `renew:${domain.zone}`, label: domain.registrationDays < 0 ? '注册域已到期' : '注册域即将到期', detail: `注册有效期至 ${domain.registrationExpiry}，同一注册域只提醒一次。`, resource: domain.zone, time: domainSnapshotDate, tone: domain.registrationDays < 0 ? 'fault' : 'warning', to })
    }
  }
  return alerts
})
