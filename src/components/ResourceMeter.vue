<script setup lang="ts">
withDefaults(defineProps<{ label: string; value: number; display?: string; warning?: boolean }>(), { warning: false })
</script>

<template>
  <div class="min-w-0">
    <div class="mb-1.5 flex min-w-0 items-baseline justify-between gap-2 text-xs">
      <span class="text-muted-foreground">{{ label }}</span>
      <span class="text-right font-mono text-[.72rem] font-medium tabular-nums">{{ display ?? `${value}%` }}</span>
    </div>
    <div class="resource-meter" :data-warning="warning" role="meter" :aria-label="label" :aria-valuemin="0" :aria-valuemax="100" :aria-valuenow="value">
      <div :style="{ width: `${value}%` }" />
    </div>
  </div>
</template>

<style scoped>
.resource-meter { height: 4px; overflow: hidden; border-radius: 4px; background: var(--track); }
.resource-meter > div { height: 100%; border-radius: 0 4px 4px 0; background: var(--mark); }
.resource-meter[data-warning='true'] { background: #47382a; }
.resource-meter[data-warning='true'] > div { background: var(--tone-warning); }
@media (forced-colors: active) {
  .resource-meter { border: 1px solid CanvasText; }
  .resource-meter > div { background: CanvasText; forced-color-adjust: none; }
}
</style>
