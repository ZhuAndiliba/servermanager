<script setup lang="ts">
import { PhArrowUpRight, PhArrowUp, PhArrowDown, PhWarningCircle } from '@phosphor-icons/vue'
import ResourceMeter from '@/components/ResourceMeter.vue'
import type { Host, Section } from '@/mocks/hosts'
import type { incidentsFor } from '@/mocks/fleet'

defineProps<{ host: Host; projects: number; issue?: ReturnType<typeof incidentsFor>[number] }>()
const emit = defineEmits<{ openIssue: [host: Host, section: Section] }>()
</script>

<template>
  <article class="summary-card ops-panel relative flex h-full flex-col px-3.5 py-3">
    <header class="flex items-center justify-between gap-2 text-xs">
      <span class="font-mono text-muted-foreground">{{ host.region }} <span aria-hidden="true">/</span> {{ host.group }}</span>
      <span class="flex items-center gap-1.5 whitespace-nowrap" :class="host.heartbeat === 'fresh' ? 'text-muted-foreground' : 'text-rose-300'"><i class="size-1.5 rounded-full" :class="host.heartbeat === 'fresh' ? 'bg-emerald-400' : 'border border-current'" />{{ host.heartbeat === 'fresh' ? '在线' : '心跳中断' }}</span>
    </header>
    <h2 class="mt-1.5 text-base font-semibold leading-tight"><RouterLink class="card-link flex items-center justify-between gap-2 hover:text-primary" :to="{ name: 'host', params: { hostId: host.id, section: 'overview' } }"><span class="min-w-0 break-words">{{ host.name }}</span><PhArrowUpRight class="shrink-0 text-subtle" :size="15" aria-hidden="true" /></RouterLink></h2>
    <p class="mt-1 text-xs text-muted-foreground">{{ host.os }} · <span class="font-medium text-foreground">{{ projects }} 个登记项目</span></p>
    <div v-if="host.metrics" class="mt-3 grid grid-cols-3 gap-3" aria-label="资源使用率">
      <ResourceMeter label="CPU" :value="host.metrics.cpu" />
      <ResourceMeter label="内存" :value="host.metrics.memoryUsage" />
      <ResourceMeter label="磁盘" :value="host.metrics.diskUsage" :warning="host.metrics.diskUsage >= 90" :title="`最满挂载点 ${host.metrics.disk}`" />
    </div>
    <div v-else class="mt-3 min-h-7 text-xs text-muted-foreground">暂无新采样 · 最后心跳 {{ host.observedAt }} UTC</div>
    <footer class="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-3 text-xs">
      <span v-if="host.metrics" class="flex items-center gap-1 font-mono tabular-nums text-muted-foreground"><PhArrowUp aria-hidden="true" /><span class="sr-only">上行</span>{{ host.metrics.up }} <PhArrowDown aria-hidden="true" /><span class="sr-only">下行</span>{{ host.metrics.down }} Mbps</span><span v-else class="text-muted-foreground">SSH 未测试</span>
      <button v-if="issue" class="relative z-10 inline-flex items-center gap-1 text-left hover:underline" :class="issue.tone === 'fault' ? 'text-rose-300' : 'text-amber-300'" @click="emit('openIssue', host, issue.section)"><PhWarningCircle aria-hidden="true" />{{ issue.label }}</button>
      <span v-else class="text-muted-foreground">无活动告警</span>
    </footer>
  </article>
</template>

<style scoped>
.card-link::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius); }
.summary-card:hover, .summary-card:focus-within { border-color: var(--ring); }
</style>
