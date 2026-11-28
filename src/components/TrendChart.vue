<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Point } from '@/mocks/telemetry'

const props = defineProps<{ label: string; unit: string; points: Point[]; max: number }>()
const active = ref<number | null>(null)
const width = 600
const height = 156
const plotInset = 6
const ticks = computed(() => [props.max, props.max * .75, props.max * .5, props.max * .25, 0])
const last = computed(() => props.points.at(-1)?.value)
const activePoint = computed(() => active.value === null ? undefined : props.points[active.value])
const activeX = computed(() => active.value === null ? 0 : x(active.value) / width * 100)
const axisDates = computed(() => [props.points[0], props.points[Math.floor(props.points.length / 2)], props.points.at(-1)])

function x(index: number) {
  return plotInset + index * (width - 2 * plotInset) / Math.max(1, props.points.length - 1)
}

function y(value: number) {
  return height - Math.min(1, Math.max(0, value / props.max)) * height
}

const segments = computed(() => {
  const sections: { x: number; y: number }[][] = []
  let run: { x: number; y: number }[] = []
  props.points.forEach((point, index) => {
    if (point.value === null) {
      if (run.length) sections.push(run)
      run = []
    } else {
      run.push({ x: x(index), y: y(point.value) })
    }
  })
  if (run.length) sections.push(run)
  return sections.map((path) => {
    const line = path.map((node, index) => `${index === 0 ? 'M' : 'L'}${node.x},${node.y}`).join(' ')
    return { line, fill: `${line} L${path.at(-1)?.x},${height} L${path[0]?.x},${height} Z` }
  })
})

function onPointer(event: PointerEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const relative = ((event.clientX - bounds.left) / bounds.width * width - plotInset) / (width - plotInset * 2)
  active.value = Math.min(props.points.length - 1, Math.max(0, Math.round(relative * (props.points.length - 1))))
}

function move(step: number) {
  const current = active.value ?? props.points.length - 1
  active.value = Math.min(props.points.length - 1, Math.max(0, current + step))
}

function format(value: number | null | undefined) {
  return value === null || value === undefined ? '缺少采样' : `${value}${props.unit === '%' ? '%' : ` ${props.unit}`}`
}

watch(() => props.points, () => { active.value = null })
</script>

<template>
  <figure class="ops-panel p-4 sm:p-5">
    <figcaption class="flex items-start justify-between gap-2">
      <div><h3 class="font-semibold">{{ label }}</h3><p class="text-subtle mt-0.5 text-xs">单位：{{ unit }} · UTC</p></div>
      <p v-if="last != null" class="font-mono text-base font-medium tabular-nums">{{ format(last) }}</p>
    </figcaption>
    <template v-if="points.length">
      <div class="mt-5 grid grid-cols-[2rem_minmax(0,1fr)] gap-2">
        <div class="relative h-[9.75rem] font-mono text-[.65rem] tabular-nums text-muted-foreground" aria-hidden="true">
          <span v-for="(tick, index) in ticks" :key="index" class="absolute right-0 -translate-y-1/2" :style="{ top: `${index * 25}%` }">{{ tick }}</span>
        </div>
        <div>
          <div
            class="relative h-[9.75rem] touch-pan-y" tabindex="0" role="group" :aria-label="`${label}曲线，按左右方向键查看采样`"
            @pointermove="onPointer" @pointerleave="active = null" @focus="active = points.length - 1" @blur="active = null"
            @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)" @keydown.escape="active = null"
          >
            <svg class="size-full overflow-visible" :viewBox="`0 0 ${width} ${height}`" preserveAspectRatio="none" aria-hidden="true">
              <line v-for="index in 5" :key="index" x1="0" :x2="width" :y1="(index - 1) * height / 4" :y2="(index - 1) * height / 4" stroke="var(--border)" vector-effect="non-scaling-stroke" />
              <g v-for="segment in segments" :key="segment.line">
                <path :d="segment.fill" fill="var(--mark)" opacity=".10" />
                <path :d="segment.line" class="trend-line" fill="none" stroke="var(--mark)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
              </g>
            </svg>
            <template v-if="activePoint">
              <div class="pointer-events-none absolute inset-y-0 w-px bg-primary/60" :style="{ left: `${activeX}%` }" aria-hidden="true" />
              <span v-if="activePoint.value !== null" class="trend-marker pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-card bg-[var(--mark)]" :style="{ left: `${activeX}%`, top: `${y(activePoint.value) / height * 100}%` }" aria-hidden="true" />
              <div class="pointer-events-none absolute top-1 z-10 min-w-28 rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-lg" :class="activeX > 55 ? 'left-1' : 'right-1'" aria-live="polite">
                <time class="block text-muted-foreground" :datetime="activePoint.time">{{ activePoint.time.slice(11, 16) }} UTC</time>
                <span class="font-mono font-medium">{{ format(activePoint.value) }}</span>
              </div>
            </template>
          </div>
          <div class="mt-2 flex justify-between font-mono text-[.65rem] text-muted-foreground" aria-hidden="true">
            <span v-for="point in axisDates" :key="point?.time">{{ point?.time.slice(11, 16) }}</span>
          </div>
        </div>
      </div>
      <details class="mt-3 border-t pt-2.5 text-xs text-muted-foreground">
        <summary>查看采样表</summary>
        <div class="mt-2 max-h-44 overflow-auto rounded-lg border">
          <table class="ops-table">
            <caption class="sr-only">{{ label }}样例数据</caption>
            <thead><tr><th scope="col">时间（UTC）</th><th scope="col">读数</th></tr></thead>
            <tbody><tr v-for="point in points" :key="point.time"><td class="font-mono tabular-nums">{{ point.time.slice(5, 16).replace('T', ' ') }}</td><td class="font-mono tabular-nums">{{ format(point.value) }}</td></tr></tbody>
          </table>
        </div>
      </details>
    </template>
    <p v-else class="mt-5 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">这一时间范围没有采样。</p>
  </figure>
</template>

<style scoped>
@media (forced-colors: active) {
  .trend-line { stroke: CanvasText; }
  .trend-marker { background: CanvasText; }
}
</style>
