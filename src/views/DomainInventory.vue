<script setup lang="ts">
import PluginLink from '@/components/PluginLink.vue'
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import { PhMagnifyingGlass } from '@phosphor-icons/vue'
import InventorySplit from '@/components/InventorySplit.vue'
import DomainMaintenance from '@/features/DomainMaintenance.vue'
import { domainSnapshotDate, getDomainInventory, type DomainRow } from '@/mocks/domains'

const route = useRoute()
const inventory = computed(getDomainInventory)
const zoneCount = computed(() => new Set(inventory.value.map((row) => row.zone)).size)
const isDetail = computed(() => route.name === 'domain-detail')
const domain = computed(() => inventory.value.find((row) => row.id === route.params.domainId))
const query = ref('')
const attentionOnly = ref(false)
const pickedId = ref<string>()

const dnsLabels = { matched: '与预期一致', mismatch: '与预期不符', unknown: '未知' } as const
const dnsTones = { matched: 'good', mismatch: 'fault', unknown: 'warning' } as const
function httpTone(http: string | null) {
  return http === null ? 'warning' : /^HTTP 2\d\d$/.test(http) ? 'good' : 'fault'
}
function daysLabel(days: number | null) {
  if (days === null) return '未知'
  if (days < 0) return `已过期 ${-days} 天`
  return days === 0 ? '今日到期' : `${days} 天`
}
function needsAttention(row: DomainRow) {
  // 到期预警由清单数据提供；即使没有告警文字，也不把未知状态算作正常。
  return row.issues.length > 0 || row.dnsStatus !== 'matched' || httpTone(row.http) !== 'good'
    || row.tlsDays === null || row.tlsDays <= 0 || row.tlsExpiry === null
    || row.registrationDays === null || row.registrationDays <= 0 || row.registrationExpiry === null || row.autoRenew === null
}
const visible = computed(() => {
  const term = query.value.trim().toLowerCase()
  return inventory.value.filter((row) => (!attentionOnly.value || needsAttention(row))
    && [row.id, row.zone, row.owner].some((value) => value.toLowerCase().includes(term)))
})
const picked = computed(() => visible.value.find((row) => row.id === pickedId.value) ?? visible.value[0])
function clearFilters() {
  query.value = ''
  attentionOnly.value = false
}
const [DefineDns, DnsObservation] = createReusableTemplate<{ row: DomainRow }>()
</script>

<template>
  <main class="ops-page" aria-labelledby="list-title">
    <DefineDns v-slot="{ row }">
      <dl class="facts">
        <div><dt>DNS 观测</dt><dd><span class="ops-chip" :data-tone="dnsTones[row.dnsStatus]">{{ dnsLabels[row.dnsStatus] }}</span></dd></div>
        <div><dt>DNS 提供商</dt><dd>{{ row.dnsProvider }}</dd></div>
        <div><dt>预期解析值</dt><dd class="font-mono">{{ row.expected ?? '未知' }}</dd></div>
        <div><dt>观测解析值</dt><dd class="font-mono">{{ row.observed ?? '未知' }}</dd></div>
        <div class="col-span-full"><dt>观测时间（UTC）</dt><dd class="font-mono">{{ row.observedAt ?? '未知' }}</dd></div>
      </dl>
      <p class="scope-note">DNS 仅反映主服务器单探针的模拟观测，不代表其他地区或解析器的状态。</p>
    </DefineDns>

    <template v-if="!isDetail">
      <header class="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="list-title" class="text-xl font-semibold tracking-tight">域名清单</h1>
        <span class="text-xs text-muted-foreground">{{ zoneCount }} 个注册域 · {{ inventory.length }} 个主机名入口</span>
      </header>
      <InventorySplit :available="!!picked" :title="picked?.id ?? '域名摘要'" :subtitle="picked && `所属注册域 · ${picked.zone}`" panel-id="domain-summary">
        <template #default="{ showDetails, detailsOpen }">
          <section class="ops-panel catalog overflow-hidden" aria-label="域名清单">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2.5">
              <label class="relative min-w-0">
                <PhMagnifyingGlass aria-hidden="true" :size="15" class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
                <input v-model="query" type="search" aria-label="搜索主机名、注册域或负责人" placeholder="主机名、注册域或负责人" class="ops-field h-8 w-56 max-w-full !pl-8" />
              </label>
              <label class="inline-flex cursor-pointer items-center gap-2 text-sm"><input v-model="attentionOnly" type="checkbox" class="accent-primary" />只看需关注</label>
              <span class="ml-auto text-xs text-muted-foreground" aria-live="polite">显示 {{ visible.length }} / {{ inventory.length }}</span>
            </div>
            <table class="ops-table domain-table" aria-label="主机名与独立观测结果">
              <thead><tr><th scope="col">主机名 / 所属注册域</th><th scope="col">DNS 观测</th><th scope="col">TLS 剩余天数</th><th scope="col">站点 HTTP</th><th scope="col" class="extra-col">关联服务</th><th scope="col" class="extra-col">注册域续费</th></tr></thead>
              <tbody>
                <tr v-for="row in visible" :key="row.id" :class="{ selected: detailsOpen && picked?.id === row.id }">
                  <td>
                    <button type="button" class="ops-link break-all text-left font-mono font-medium" aria-controls="domain-summary" :aria-expanded="detailsOpen && picked?.id === row.id" @click="pickedId = row.id; showDetails($event)">{{ row.id }}</button>
                    <span class="subline break-all font-mono">{{ row.zone }}</span>
                  </td>
                  <td><span aria-hidden="true" class="mobile-label">DNS 观测</span><span class="ops-chip" :data-tone="dnsTones[row.dnsStatus]">{{ dnsLabels[row.dnsStatus] }}</span></td>
                  <td><span aria-hidden="true" class="mobile-label">TLS 剩余天数</span><span class="tabular-nums" :class="{ 'text-[var(--tone-warning)]': row.tlsDays !== null && row.tlsDays >= 0 && row.tlsDays <= 30, 'text-[var(--tone-fault)]': row.tlsDays !== null && row.tlsDays < 0 }">{{ daysLabel(row.tlsDays) }}</span></td>
                  <td><span aria-hidden="true" class="mobile-label">站点 HTTP</span><span class="ops-chip font-mono" :data-tone="httpTone(row.http)">{{ row.http ?? '未知' }}</span></td>
                  <td class="extra-col"><RouterLink v-for="service in row.services" :key="service.id" class="ops-link block text-xs" :to="{ name: 'service-detail', params: { serviceId: service.id } }">{{ service.name }}</RouterLink><span v-if="!row.services.length" class="subline">未关联</span></td>
                  <td class="extra-col text-xs tabular-nums" :class="{ 'text-caution': row.registrationDays !== null && row.registrationDays <= 30 }">{{ daysLabel(row.registrationDays) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!visible.length" class="p-5 text-center text-sm text-muted-foreground">没有匹配的主机名。<button v-if="query || attentionOnly" type="button" class="ops-link" @click="clearFilters">清除筛选</button></p>
            <p class="border-t px-3 py-2 text-xs text-muted-foreground">DNS 来自主服务器单探针；站点 HTTP 来自关联站点快照，不代表公网可达。到期天数以 {{ domainSnapshotDate }} UTC 为准。</p>
          </section>
        </template>
        <template #details>
          <template v-if="picked">
            <DnsObservation :row="picked" />
            <dl class="facts border-y">
              <div><dt>TLS 证书剩余</dt><dd>{{ daysLabel(picked.tlsDays) }}</dd></div>
              <div><dt>站点 HTTP</dt><dd>{{ picked.http ?? '未知' }}</dd></div>
              <div><dt>注册域续费剩余</dt><dd>{{ daysLabel(picked.registrationDays) }}</dd></div>
              <div><dt>负责人</dt><dd>{{ picked.owner }}</dd></div>
            </dl>
            <ul v-if="picked.issues.length" aria-label="需关注事项" class="issues"><li v-for="issue in picked.issues" :key="issue">{{ issue }}</li></ul>
            <RouterLink class="ops-link inline-block px-3 py-2.5 text-sm" :to="{ name: 'domain-detail', params: { domainId: picked.id } }">查看完整域名详情</RouterLink>
          </template>
        </template>
      </InventorySplit>
    </template>

    <template v-else>
      <RouterLink class="ops-link text-sm" :to="{ name: 'domain-list' }">返回域名清单</RouterLink>
      <template v-if="domain">
        <header class="my-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 id="list-title" class="break-all font-mono text-xl font-semibold tracking-tight">{{ domain.id }}</h1>
          <span class="break-all text-sm text-muted-foreground">所属注册域 · {{ domain.zone }}</span>
          <p class="basis-full text-xs text-muted-foreground">注册域和 TLS 证书的到期天数均以演示基准 {{ domainSnapshotDate }} UTC 计算。</p>
        </header>
        <div class="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section class="ops-panel overflow-hidden" aria-labelledby="dns-title">
            <h2 id="dns-title" class="section-title">DNS 解析</h2>
            <DnsObservation :row="domain" />
            <h3 class="border-y px-3 py-2 text-sm font-medium">DNS 记录 <span class="ml-1 font-mono text-xs text-muted-foreground">{{ domain.records.length }}</span></h3>
            <table v-if="domain.records.length" class="ops-table records" aria-label="DNS 记录表">
              <thead><tr><th scope="col">类型</th><th scope="col">主机</th><th scope="col">值</th><th scope="col">TTL（秒）</th></tr></thead>
              <tbody><tr v-for="record in domain.records" :key="`${record.type}/${record.name}/${record.value}`"><td>{{ record.type }}</td><td>{{ record.name }}</td><td>{{ record.value }}</td><td>{{ record.ttl }}</td></tr></tbody>
            </table>
            <p v-else class="empty-note">没有登记的 DNS 记录。</p>
          </section>
          <div class="grid min-w-0 gap-3">
            <section class="ops-panel" aria-labelledby="registration-title">
              <h2 id="registration-title" class="section-title">注册域续费</h2>
              <dl class="facts">
                <div><dt>注册域</dt><dd class="font-mono">{{ domain.zone }}</dd></div>
                <div><dt>注册商</dt><dd>{{ domain.registrar }}</dd></div>
                <div><dt>注册到期日</dt><dd>{{ domain.registrationExpiry ?? '未知' }}</dd></div>
                <div><dt>距注册到期</dt><dd>{{ daysLabel(domain.registrationDays) }}</dd></div>
                <div><dt>自动续费</dt><dd>{{ domain.autoRenew === null ? '未知' : domain.autoRenew ? '已开启' : '未开启' }}</dd></div>
                <div><dt>负责人</dt><dd>{{ domain.owner }}</dd></div>
              </dl>
            </section>
            <section class="ops-panel" aria-labelledby="endpoint-title">
              <h2 id="endpoint-title" class="section-title">TLS 证书与 站点 HTTP</h2>
              <dl class="facts">
                <div><dt>证书到期日</dt><dd>{{ domain.tlsExpiry ?? '未知' }}</dd></div>
                <div><dt>距证书到期</dt><dd>{{ daysLabel(domain.tlsDays) }}</dd></div>
                <div><dt>站点 HTTP</dt><dd><span class="ops-chip font-mono" :data-tone="httpTone(domain.http)">{{ domain.http ?? '未知' }}</span></dd></div>
              </dl>
              <p class="scope-note">HTTP 结果取自关联站点的已有快照，未从公网测试此主机名。</p>
            </section>
          </div>
          <section class="ops-panel" aria-labelledby="links-title">
            <h2 id="links-title" class="section-title">关联资源</h2>
            <dl class="facts">
              <div><dt>关联服务</dt><dd><ul v-if="domain.services.length" class="space-y-1"><li v-for="service in domain.services" :key="service.id"><RouterLink class="ops-link" :to="{ name: 'service-detail', params: { serviceId: service.id } }">{{ service.name }}</RouterLink></li></ul><span v-else>未关联服务</span></dd></div>
              <div><dt>主机站点</dt><dd><ul v-if="domain.sites.length" class="space-y-1"><li v-for="site in domain.sites" :key="`${site.hostId}/${site.siteId}`"><PluginLink plugin="websites" class="ops-link" :to="{ name: 'host', params: { hostId: site.hostId, section: 'sites' }, query: { object: site.siteId } }">{{ site.hostName }} / {{ site.siteId }}</PluginLink></li></ul><span v-else>未关联站点</span></dd></div>
            </dl>
          </section>
          <section v-if="domain.issues.length" class="ops-panel" aria-labelledby="issues-title"><h2 id="issues-title" class="section-title">需关注事项</h2><ul class="issues"><li v-for="issue in domain.issues" :key="issue">{{ issue }}</li></ul></section>
        </div>
        <div class="mt-3"><DomainMaintenance :domain="domain" /></div>
      </template>
      <section v-else class="ops-panel mt-3 p-4"><h1 id="list-title" class="text-xl font-semibold">未找到域名</h1><p class="mt-1 break-all text-sm text-muted-foreground">清单中没有主机名「{{ route.params.domainId }}」。</p></section>
    </template>
  </main>
</template>

<style scoped>
.catalog { container: domains / inline-size; }
.ops-table :is(th, td) { padding: .55rem .75rem; vertical-align: middle; }
.domain-table .selected { background: var(--accent); }
.selected > td:first-child { box-shadow: inset 2px 0 var(--primary); }
.subline, .mobile-label { display: block; color: var(--muted-foreground); font-size: .73rem; }
.mobile-label { display: none; }
.ops-chip { padding: .12rem .35rem; }
.ops-chip[data-tone='good'] { background: transparent; border-color: transparent; color: var(--muted-foreground); }
.facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem .9rem; padding: .7rem .75rem; }
.facts dt { margin-bottom: .15rem; color: var(--muted-foreground); font-size: .75rem; }
.facts dd { overflow-wrap: anywhere; font-size: .875rem; }
.section-title { padding: .5rem .75rem; border-bottom: 1px solid var(--border); font-size: .875rem; font-weight: 600; }
.scope-note, .empty-note { color: var(--muted-foreground); font-size: .8rem; }
.scope-note { padding: 0 .75rem .7rem; }
.empty-note { padding: .75rem; }
.issues { list-style: disc; padding: .55rem .75rem .55rem 1.8rem; font-size: .8rem; color: var(--tone-warning); }
.records { table-layout: fixed; overflow-wrap: anywhere; }
.records td { font: .8rem/1.4 var(--font-mono); }
.records th:first-child { width: 17%; }
.records th:nth-child(3) { width: 41%; }
@container domains (max-width: 55rem) { .domain-table .extra-col { display: none; } }
@container domains (max-width: 36rem) {
  .domain-table, .domain-table tbody { display: block; }
  .domain-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .domain-table tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; padding: .55rem .75rem; }
  .domain-table tbody tr + tr { border-top: 1px solid var(--border); }
  .domain-table td { padding: 0; border: 0; }
  .domain-table td:first-child { grid-column: 1 / -1; box-shadow: none; }
  .domain-table .selected { box-shadow: inset 2px 0 var(--primary); }
  .mobile-label { display: block; margin-bottom: .15rem; }
}
</style>
