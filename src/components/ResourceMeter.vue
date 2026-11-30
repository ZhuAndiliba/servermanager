<script setup lang="ts">
import { computed } from 'vue'
import { PhWarning } from '@phosphor-icons/vue'

const props = defineProps<{ label: string; value: number; display?: string; warning?: boolean; detail?: string }>()
const reading = computed(() => props.display ?? `${props.value}%`)
const tooltip = computed(() => [props.label, reading.value, props.warning && '使用率偏高', props.detail].filter(Boolean).join(' · '))
</script>

<template>
  <div class="meter min-w-0" :data-warning="warning" :title="tooltip">
    <div class="mb-1.5 flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5">
      <span class="text-xs text-muted-foreground">{{ label }}</span>
      <span class="font-mono text-sm leading-tight font-semibold text-foreground tabular-nums">
        <PhWarning v-if="warning" class="warning-icon inline align-baseline" :size="12" aria-hidden="true" />{{ reading }}
      </span>
    </div>
    <div class="track" role="meter" :aria-label="label" :aria-valuemin="0" :aria-valuemax="100" :aria-valuenow="value" :aria-valuetext="tooltip">
      <div class="mark" :style="{ width: `${value}%` }" />
    </div>
  </div>
</template>

<style scoped>
.meter { overflow-wrap: anywhere; }
.track { height: 4px; overflow: hidden; border-radius: 0 2px 2px 0; background: var(--track); }
.mark { height: 100%; border-radius: 0 2px 2px 0; background: var(--mark); }
.meter[data-warning='true'] .mark { background: var(--tone-warning); }
.warning-icon { color: var(--tone-warning); }
@media (forced-colors: active) {
  .track { border: 1px solid CanvasText; }
  .mark { background: CanvasText !important; forced-color-adjust: none; }
}
</style>
