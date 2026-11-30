<script setup lang="ts">
import PluginLink from '@/components/PluginLink.vue'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import { PhMagnifyingGlass } from '@phosphor-icons/vue'
import InventorySplit from '@/components/InventorySplit.vue'
import { hasDomain } from '@/mocks/domains'
import { getServiceInventory, serviceStateLabels } from '@/mocks/serviceCatalog'
import type { ServiceRow, ServiceState } from '@/mocks/serviceCatalog'

const route = useRoute()
const inventory = computed(getServiceInventory)
const detail = computed(() => route.name === 'service-detail')
const routeService = computed(() => inventory.value.find((item) => item.id === route.params.serviceId))
const query = ref('')
const environment = ref('')
const state = ref<ServiceState | ''>('')
const environments = computed(() => [...new Set(inventory.value.map((item) => item.environment))])
const visible = computed(() => {
  const term = query.value.trim().toLowerCase()
  return inventory.value.filter((item) => {
    if (environment.value && item.environment !== environment.value || state.value && item.state !== state.value) return false
    return [item.name, item.id, item.entry.siteId, ...item.instances.flatMap((i) => [i.hostId, i.hostName, i.target])]
      .some((field) => field?.toLowerCase().includes(term))
  })
})
const currentId = ref<string>()
watch(visible, (rows) => {
  if (!rows.some((row) => row.id === currentId.value)) currentId.value = rows[0]?.id
}, { immediate: true })
const current = computed(() => visible.value.find((row) => row.id === currentId.value))
const filtered = computed(() => Boolean(query.value || environment.value || state.value))
function resetFilters() {
  query.value = ''
  environment.value = ''
  state.value = ''
}
function regions(service: ServiceRow) {
  return [...new Set(service.instances.map((instance) => instance.region))].join(' / ')
}
const stateTone = { running: 'good', partial: 'warning', stopped: 'fault', uncertain: 'warning', unknown: 'neutral' }
const entryTone = { pass: 'good', fail: 'fault', unknown: 'neutral' }
const [DefineSummary, ServiceSummary] = createReusableTemplate<{ service: ServiceRow }>()
const [DefineInstances, InstanceTable] = createReusableTemplate<{ service: ServiceRow }>()
</script>

<template>
  <main class="ops-page service-inventory" aria-labelledby="list-title">
    <DefineSummary v-slot="{ service }">
      <div class="summary-container">
        <dl class="facts">
          <div><dt>环境 / 部署区域</dt><dd>{{ service.environment }} · {{ regions(service) }}</dd></div>
          <div><dt>实例汇总</dt><dd><span class="ops-chip" :data-tone="stateTone[service.state]">{{ serviceStateLabels[service.state] }}</span><span class="subline">运行 {{ service.running }} · 停止 {{ service.stopped }} · 未知 {{ service.unknown }}</span></dd></div>
          <div><dt>登记入口</dt><dd class="break-all font-mono"><PluginLink plugin="domains" v-if="service.entry.siteId && hasDomain(service.entry.siteId)" class="ops-link" :to="{ name: 'domain-detail', params: { domainId: service.entry.siteId } }">{{ service.entry.siteId }}</PluginLink><span v-else>{{ service.entry.siteId ?? '未登记' }}</span></dd></div>
          <div><dt>最近入口检查</dt><dd><span class="ops-chip" :data-tone="entryTone[service.entry.state]">{{ service.entry.label }}</span><span v-if="service.entry.checkedAt" class="subline font-mono">{{ service.entry.checkedAt }} UTC</span><span v-if="service.entry.note" class="subline">{{ service.entry.note }}</span></dd></div>
        </dl>
      </div>
    </DefineSummary>
    <DefineInstances v-slot="{ service }">
      <section class="instances-container" :aria-label="`${service.name}的部署实例`">
        <h2 class="border-b px-3 py-2 text-sm font-semibold">部署实例 <span class="ml-1 font-mono text-xs font-normal text-muted-foreground">{{ service.total }}</span></h2>
        <table class="ops-table instances-table" :aria-label="`${service.name}的部署实例清单`">
          <thead><tr><th scope="col">部署主机</th><th scope="col">运行对象</th><th scope="col">实例状态</th><th scope="col">最近状态变更</th></tr></thead>
          <tbody>
            <tr v-for="instance in service.instances" :key="`${instance.hostId}/${instance.section}/${instance.target}`">
              <td><span class="font-medium">{{ instance.hostName }}</span><span class="subline font-mono">{{ instance.hostId }} · {{ instance.region }}</span></td>
              <td>
                <PluginLink :section="instance.section" class="ops-link break-all font-mono" :to="{ name: 'host', params: { hostId: instance.hostId, section: instance.section }, query: { object: instance.target } }" :aria-label="`查看 ${instance.hostName} 的 ${instance.target}`">{{ instance.target }}</PluginLink>
                <span class="subline">{{ instance.section === 'services' ? 'systemd 单元' : 'Docker 容器' }}</span>
              </td>
              <td><span class="ops-chip" :data-tone="stateTone[instance.state]">{{ instance.label }}</span><span v-if="instance.note" class="subline">{{ instance.note }}</span></td>
              <td><span class="change-label">最近变更 </span><span class="font-mono">{{ instance.changedAt ?? '未知' }}</span></td>
            </tr>
          </tbody>
        </table>
      </section>
    </DefineInstances>

    <template v-if="!detail">
      <header class="mb-3 flex flex-wrap items-baseline gap-3"><h1 id="list-title" class="text-xl font-semibold tracking-tight">服务总览</h1><span class="text-subtle text-xs">{{ inventory.length }} 项服务 · {{ inventory.reduce((n, service) => n + service.total, 0) }} 个部署实例</span></header>
      <InventorySplit :available="!!current" :title="current?.name ?? '服务摘要'" :subtitle="current?.id" panel-id="service-summary">
        <template #default="{ showDetails, detailsOpen }">
          <section class="ops-panel catalog-container overflow-hidden" aria-label="服务目录">
            <div class="filter-bar flex flex-wrap items-center gap-2 border-b p-3">
              <label class="relative min-w-0">
                <span class="sr-only">搜索服务、主机、对象或入口</span>
                <PhMagnifyingGlass :size="15" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input v-model="query" type="search" placeholder="搜索服务、主机、对象或入口" class="ops-field h-9 w-full !pl-9" />
              </label>
              <select v-model="environment" aria-label="筛选服务环境" class="ops-field h-9 !py-0"><option value="">全部环境</option><option v-for="env in environments" :key="env">{{ env }}</option></select>
              <select v-model="state" aria-label="筛选实例汇总状态" class="ops-field h-9 !py-0"><option value="">全部实例状态</option><option v-for="(label, key) in serviceStateLabels" :key="key" :value="key">{{ label }}</option></select>
              <button v-if="filtered" type="button" class="ops-link px-1 text-xs" @click="resetFilters">清除筛选</button>
              <span v-if="filtered" class="ml-auto text-xs text-muted-foreground" aria-live="polite">显示 {{ visible.length }} / {{ inventory.length }} 项服务</span>
            </div>
            <table class="ops-table catalog-table" aria-label="服务清单">
              <thead><tr><th scope="col">服务 / 标识</th><th scope="col" class="env-col">环境</th><th scope="col" class="region-col">部署区域</th><th scope="col">实例状态</th><th scope="col" class="count-col">运行 / 总数</th><th scope="col">入口检查</th><th scope="col" class="time-col">检查 UTC</th></tr></thead>
              <tbody>
                <tr v-for="item in visible" :key="item.id" :class="{ 'current-row': detailsOpen && currentId === item.id }">
                  <td>
                    <button type="button" class="ops-link text-left font-medium" aria-controls="service-summary" :aria-expanded="detailsOpen && currentId === item.id" @click="currentId = item.id; showDetails($event)">{{ item.name }}</button>
                    <span class="subline break-all font-mono">{{ item.id }}</span>
                    <span class="subline env-inline">{{ item.environment }}</span>
                  </td>
                  <td class="env-col">{{ item.environment }}</td>
                  <td class="region-col font-mono text-xs">{{ regions(item) }}</td>
                  <td><span class="ops-chip" :data-tone="stateTone[item.state]">{{ serviceStateLabels[item.state] }}</span><span class="subline count-inline">运行 {{ item.unknown === item.total ? '—' : item.running }} / {{ item.total }}</span></td>
                  <td class="count-col font-mono">{{ item.unknown === item.total ? '—' : item.running }} / {{ item.total }}</td>
                  <td><span class="ops-chip" :data-tone="entryTone[item.entry.state]">{{ item.entry.label }}</span><span class="subline break-all">{{ item.entry.siteId ?? item.entry.note }}</span></td>
                  <td class="time-col font-mono text-xs tabular-nums text-muted-foreground">{{ item.entry.checkedAt ?? '—' }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!visible.length" class="p-6 text-center text-sm text-muted-foreground">没有匹配的服务。<button v-if="filtered" type="button" class="ops-link" @click="resetFilters">清除筛选</button></p>
          </section>
        </template>
        <template #details>
          <template v-if="current">
            <ServiceSummary :service="current" />
            <div class="border-y"><InstanceTable :service="current" /></div>
            <RouterLink class="ops-link inline-block px-3 py-2.5 text-sm" :to="{ name: 'service-detail', params: { serviceId: current.id } }">查看完整服务详情</RouterLink>
          </template>
        </template>
      </InventorySplit>
    </template>

    <template v-else>
      <RouterLink class="ops-link text-sm" :to="{ name: 'service-list' }">返回服务总览</RouterLink>
      <template v-if="routeService">
        <header class="my-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 id="list-title" class="text-2xl font-semibold tracking-tight">{{ routeService.name }}</h1><span class="font-mono text-sm text-muted-foreground">{{ routeService.id }}</span>
        </header>
        <section class="ops-panel mb-4" aria-label="服务状态与入口"><ServiceSummary :service="routeService" /></section>
        <div class="ops-panel overflow-hidden"><InstanceTable :service="routeService" /></div>
      </template>
      <div v-else class="ops-panel mt-3 p-4"><h1 id="list-title" class="text-xl font-semibold">未找到服务</h1><p class="mt-1 break-all text-sm text-muted-foreground">目录中没有标识为「{{ route.params.serviceId }}」的服务。</p></div>
    </template>
  </main>
</template>

<style scoped>
.catalog-container { container: catalog / inline-size; }
.instances-container { container: instances / inline-size; }
.summary-container { container: summary / inline-size; }
:is(.catalog-table, .instances-table) :is(td, th) { padding: .55rem .75rem; vertical-align: middle; }
.ops-chip { padding: .12rem .35rem; }
.ops-chip[data-tone='good'], .ops-chip[data-tone='neutral'] { color: var(--muted-foreground); background: transparent; border-color: transparent; }
.ops-chip[data-tone='good']::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: var(--tone-good); }
.subline { display: block; margin-top: .15rem; color: var(--muted-foreground); font-size: .73rem; line-height: 1.35; }
.filter-bar label { width: 16rem; }
.catalog-table .current-row { background: var(--accent); }
.current-row > td:first-child { box-shadow: inset 2px 0 var(--primary); }
.env-inline, .count-inline, .change-label { display: none; }
.instances-table { table-layout: fixed; overflow-wrap: anywhere; }
.facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.facts > div { min-width: 0; padding: .65rem .75rem; }
.facts dt { margin-bottom: .25rem; font-size: .75rem; color: var(--muted-foreground); }
.facts dd { font-size: .875rem; }
@container catalog (max-width: 57rem) {
  .time-col, .region-col { display: none; }
}
@container catalog (max-width: 40rem) {
  .count-col, .env-col { display: none; }
  .count-inline, .env-inline { display: block; }
  .catalog-table { table-layout: fixed; }
  .catalog-table th:first-child { width: 40%; }
  .catalog-table th:nth-child(4) { width: 26%; }
  .catalog-table :is(td, th) { padding: .5rem .4rem; }
}
@container catalog (max-width: 31rem) {
  .filter-bar label { width: 100%; }
}
@container summary (max-width: 44rem) {
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container instances (max-width: 40rem) {
  .instances-table, .instances-table tbody { display: block; }
  .instances-table thead { position: absolute; height: 1px; width: 1px; overflow: hidden; clip-path: inset(50%); }
  .instances-table tbody tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .4rem .75rem; padding: .6rem .75rem; }
  .instances-table tbody tr + tr { border-top: 1px solid var(--border); }
  .instances-table td { border: 0; padding: 0; font-size: .8rem; }
  .change-label { display: block; font-size: .73rem; color: var(--muted-foreground); }
}
</style>
