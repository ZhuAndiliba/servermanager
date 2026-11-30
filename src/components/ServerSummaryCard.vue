<script lang="ts">
import type { Host } from '@/mocks/hosts'
import { getWorkloads, workloadBlockedReason } from '@/mocks/workloads'

export function dockerSummary(host: Host) {
  if (workloadBlockedReason(host)) return '状态未知'
  const { containers } = getWorkloads(host.id)
  return `${containers.length} 个容器 · ${containers.filter(({ state }) => state === 'exited').length} 个已退出`
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { PhArrowDown, PhArrowRight, PhArrowUp, PhArrowUpRight, PhCube, PhWarningCircle } from '@phosphor-icons/vue'
import ResourceMeter from '@/components/ResourceMeter.vue'
import { isEnabled, sectionEnabled } from '@/composables/usePlugins'
import { sshLabels, type Section } from '@/mocks/hosts'
import type { incidentsFor } from '@/mocks/fleet'

const props = defineProps<{ host: Host; projects: number; issue?: ReturnType<typeof incidentsFor>[number] }>()
const monitoring = computed(() => isEnabled('monitoring'))
const summary = computed(() => dockerSummary(props.host))
const emit = defineEmits<{ openIssue: [host: Host, section: Section] }>()
</script>

<template>
  <article class="summary-card flex h-full min-w-0 flex-col border bg-card text-foreground">
    <RouterLink class="host-link flex min-w-0 grow flex-col" :to="{ name: 'host', params: { hostId: host.id, section: 'overview' } }" :aria-label="`查看主机：${host.name}`">
      <div class="plate flex items-center gap-2 border-b px-3 py-1.5 text-xs">
        <span class="region shrink-0 border-r pr-2 font-mono font-semibold"><span class="sr-only">地区 </span>{{ host.region }}</span>
        <span class="min-w-0 font-mono text-muted-foreground"><span class="sr-only">节点编号 </span>{{ host.id }}</span>
        <span class="heartbeat ml-auto inline-flex shrink-0 items-center gap-1.5 text-muted-foreground" :data-stale="host.heartbeat === 'stale'">
          <i aria-hidden="true" />{{ host.heartbeat === 'fresh' ? '探针在线' : '心跳中断' }}
        </span>
      </div>

      <div class="grow px-3 pt-2.5 pb-2">
        <h2 class="host-name flex items-start justify-between gap-2 text-base leading-snug font-semibold">
          {{ host.name }}<PhArrowUpRight class="mt-0.5 shrink-0 text-subtle" :size="15" aria-hidden="true" />
        </h2>
        <div class="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
          <span>{{ host.group }}</span><span class="border-l pl-2.5">{{ host.os }}</span>
          <span class="ml-auto">项目 <b class="font-mono font-semibold text-foreground">{{ projects }}</b></span>
        </div>
      </div>

      <div v-if="monitoring" class="mx-3 border-y py-2">
        <div v-if="host.metrics" class="meters grid grid-cols-3" aria-label="资源使用率">
          <ResourceMeter label="CPU" :value="host.metrics.cpu" />
          <ResourceMeter label="内存" :value="host.metrics.memoryUsage" :detail="host.metrics.memory" />
          <ResourceMeter label="磁盘" :value="host.metrics.diskUsage" :warning="host.metrics.diskUsage >= 90" :detail="`最满挂载点 ${host.metrics.disk}`" />
        </div>
        <p v-else class="py-1 text-xs text-muted-foreground">暂无资源采样</p>
      </div>
      <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 px-3 py-2 text-xs text-muted-foreground">
        <span v-if="monitoring && host.metrics" class="inline-flex flex-wrap items-baseline gap-x-1 font-mono tabular-nums">
          <span><PhArrowUp class="inline" aria-hidden="true" /><span class="sr-only">上行 </span>{{ host.metrics.up }}</span>
          <span><PhArrowDown class="inline" aria-hidden="true" /><span class="sr-only">下行 </span>{{ host.metrics.down }}</span> Mbps
        </span>
        <span v-if="!monitoring || host.ssh !== 'ready'">{{ sshLabels[host.ssh] }}</span>
        <span>{{ monitoring && host.metrics ? '采样' : '最后心跳' }} <span class="font-mono tabular-nums">{{ host.observedAt }} UTC</span></span>
      </div>
      <span v-if="!issue" class="status-row border-t px-3 text-xs text-muted-foreground">无活动告警</span>
    </RouterLink>
    <RouterLink v-if="isEnabled('docker')" class="status-row gap-2 border-t px-3 text-xs hover:bg-accent focus-visible:bg-accent" :to="{ name: 'host', params: { hostId: host.id, section: 'docker' } }">
      <PhCube class="shrink-0" :size="15" aria-hidden="true" /><span>Docker<span class="sr-only"> · {{ host.name }}</span></span>
      <span class="text-muted-foreground tabular-nums">{{ summary }}</span><PhArrowRight class="ml-auto shrink-0" :size="14" aria-hidden="true" />
    </RouterLink>
    <button v-if="issue && sectionEnabled(issue.section)" type="button" class="status-row issue flex w-full items-center gap-2 border-t px-3 text-left text-xs font-medium" :data-tone="issue.tone" :aria-label="`${host.name}：查看${issue.label}`" @click="emit('openIssue', host, issue.section)">
      <PhWarningCircle class="issue-mark shrink-0" :size="15" aria-hidden="true" />
      <span>{{ issue.label }}</span><PhArrowRight class="ml-auto shrink-0" :size="14" aria-hidden="true" />
    </button>
  </article>
</template>

<style scoped>
.summary-card { border-radius: 4px; overflow-wrap: anywhere; }
.summary-card:has(.host-link:hover), .summary-card:focus-within { border-color: var(--primary); }
.host-link { border-radius: inherit; }
.host-link:hover .host-name, .host-link:focus-visible .host-name { color: var(--primary); }
.plate { border-radius: 3px 3px 0 0; background: var(--surface-rail); }
.region { letter-spacing: .06em; }
.heartbeat i { width: .45rem; height: .45rem; border-radius: 50%; background: var(--tone-good); }
.heartbeat[data-stale='true'] i { background: none; border: 2px solid var(--tone-fault); }
.meters > :not(:first-child) { border-inline-start: 1px solid var(--border); padding-inline-start: .625rem; }
.meters > :not(:last-child) { padding-inline-end: .625rem; }
.status-row { display: flex; align-items: center; min-height: 2rem; padding-block: .3rem; }
.issue { background: var(--surface-rail); border-radius: 0 0 3px 3px; }
.issue-mark { color: var(--tone-warning); }
.issue[data-tone='fault'] .issue-mark { color: var(--tone-fault); }
.issue:hover, .issue:focus-visible { color: var(--primary); text-decoration: underline; text-underline-offset: .18em; }
</style>
