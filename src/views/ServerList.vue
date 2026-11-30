<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhArrowRight, PhMagnifyingGlass, PhPlus, PhWarningCircle } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { isEnabled, sectionEnabled } from '@/composables/usePlugins'
import ServerSummaryCard from '@/components/ServerSummaryCard.vue'
import { activeAlerts as alertRows } from '@/mocks/alerts'
import { fleet, incidentsFor } from '@/mocks/fleet'
import { projectsOnHost } from '@/mocks/projects'
import type { Host, Section } from '@/mocks/hosts'

export type Filter = 'all' | 'online' | 'stale' | 'attention'
const props = defineProps<{ alertMode: boolean }>()
const query = defineModel<string>('query', { required: true })
const filter = defineModel<Filter>('filter', { required: true })
const emit = defineEmits<{ open: [host: Host, section?: Section]; add: [] }>()
const order = ref<'status' | 'disk' | 'cpu' | 'name'>('status')
const rows = computed(() => fleet.value.map((host) => ({ host, issues: incidentsFor(host).filter((issue) => sectionEnabled(issue.section)), projects: projectsOnHost(host.id) })))
const projectCount = computed(() => new Set(rows.value.flatMap((row) => row.projects.map((p) => p.id))).size)
const filters = computed<{ value: Filter; label: string; count: number }[]>(() => [
  { value: 'all', label: '全部', count: rows.value.length },
  { value: 'online', label: '在线', count: rows.value.filter(({ host }) => host.heartbeat === 'fresh').length },
  { value: 'stale', label: '心跳中断', count: rows.value.filter(({ host }) => host.heartbeat === 'stale').length },
  { value: 'attention', label: '需关注', count: rows.value.filter(({ issues }) => issues.length).length },
])
const visible = computed(() => rows.value.filter(({ host, issues, projects }) => {
  if (filter.value === 'online' && host.heartbeat !== 'fresh') return false
  if (filter.value === 'stale' && host.heartbeat !== 'stale') return false
  if (filter.value === 'attention' && !issues.length) return false
  const text = [host.name, host.id, host.group, host.os, host.region, ...projects.map((p) => p.name)].join(' ')
  return text.toLowerCase().includes(query.value.trim().toLowerCase())
}).sort((a, b) => {
  if (order.value === 'name') return a.host.name.localeCompare(b.host.name, 'zh-CN')
  if (isEnabled('monitoring') && order.value === 'cpu') return (b.host.metrics?.cpu ?? -1) - (a.host.metrics?.cpu ?? -1)
  if (isEnabled('monitoring') && order.value === 'disk') return (b.host.metrics?.diskUsage ?? -1) - (a.host.metrics?.diskUsage ?? -1)
  return Number(Boolean(b.issues.length)) - Number(Boolean(a.issues.length))
}))
const visibleAlerts = computed(() => alertRows.value.filter((row) => `${row.label} ${row.resource} ${row.detail} ${row.id}`.toLowerCase().includes(query.value.trim().toLowerCase())))
</script>

<template>
  <main class="ops-page" aria-labelledby="list-title">
    <header class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h1 id="list-title" class="text-xl font-semibold tracking-tight">{{ props.alertMode ? '告警中心' : '服务器总览' }}</h1><span class="text-subtle text-xs">{{ props.alertMode ? `${alertRows.length} 条活动告警` : `${fleet.length} 台服务器 · ${projectCount} 个项目` }}</span></div>
      <Button v-if="!props.alertMode" size="sm" @click="emit('add')"><PhPlus aria-hidden="true" /> 接入服务器</Button>
    </header>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-y py-2">
      <div v-if="!props.alertMode" class="flex flex-wrap gap-1" aria-label="节点筛选"><Button v-for="item in filters" :key="item.value" size="sm" :variant="filter === item.value ? 'secondary' : 'ghost'" :aria-pressed="filter === item.value" @click="filter = item.value">{{ item.label }} <span class="text-subtle font-mono">{{ item.count }}</span></Button></div>
      <span v-else class="text-sm font-medium">当前异常</span>
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative"><PhMagnifyingGlass class="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" :size="14" aria-hidden="true" /><input v-model="query" type="search" aria-label="搜索" :placeholder="props.alertMode ? '搜索异常或资源' : '搜索节点、区域或项目'" class="ops-field h-8 w-44 !py-0 !pl-8 !text-xs" /></label>
        <select v-if="!props.alertMode" v-model="order" class="ops-field h-8 !py-0 !text-xs" aria-label="排序"><option value="status">异常优先</option><option v-if="isEnabled('monitoring')" value="disk">磁盘占用 ↓</option><option v-if="isEnabled('monitoring')" value="cpu">CPU 占用 ↓</option><option value="name">按名称</option></select>
      </div>
    </div>
    <ul v-if="!props.alertMode && visible.length" class="card-grid" aria-label="服务器卡片">
      <li v-for="{ host, projects, issues } in visible" :key="host.id" class="min-w-0"><ServerSummaryCard :host="host" :projects="projects.length" :issue="issues[0]" @open-issue="(target, section) => emit('open', target, section)" /></li>
    </ul>
    <section v-else-if="props.alertMode && visibleAlerts.length" class="ops-panel overflow-x-auto" aria-label="活动告警">
      <table class="ops-table text-sm"><caption class="sr-only">活动告警及关联资源</caption><thead><tr><th scope="col">异常</th><th scope="col">关联资源</th><th scope="col" class="hidden md:table-cell">快照 UTC</th><th scope="col">定位</th></tr></thead>
        <tbody><tr v-for="alert in visibleAlerts" :key="alert.id"><td><span class="inline-flex items-center gap-1" :class="alert.tone === 'fault' ? 'text-fault' : 'text-caution'"><PhWarningCircle aria-hidden="true" /> {{ alert.label }}</span><span class="text-subtle mt-0.5 block text-xs">{{ alert.detail }}</span></td><td class="break-words">{{ alert.resource }}</td><td class="hidden font-mono text-xs text-muted-foreground md:table-cell">{{ alert.time }}</td><td><RouterLink class="ops-link whitespace-nowrap" :to="alert.to">查看 <PhArrowRight class="inline" aria-hidden="true" /></RouterLink></td></tr></tbody>
      </table>
    </section>
    <div v-else class="ops-panel py-6 text-center text-sm text-muted-foreground">没有匹配项 <Button v-if="query || filter !== 'all'" size="sm" variant="ghost" @click="query = ''; filter = 'all'">清除筛选</Button></div>
  </main>
</template>

<style scoped>
.card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: .7rem; }
</style>
