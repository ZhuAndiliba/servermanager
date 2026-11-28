<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'

const props = defineProps<{ available: boolean; title: string; subtitle?: string; panelId: string }>()
const wide = useMediaQuery('(min-width: 80rem)')
const dockedOpen = ref(true)
const drawerOpen = ref(false)
const master = ref<HTMLElement>()
let trigger: HTMLElement | null = null
const detailsOpen = computed(() => props.available && (wide.value ? dockedOpen.value : drawerOpen.value))

function showDetails(event?: Event) {
  if (event?.currentTarget instanceof HTMLElement) trigger = event.currentTarget
  if (wide.value) dockedOpen.value = true
  else drawerOpen.value = true
}

async function restoreFocus(event?: Event) {
  event?.preventDefault()
  await nextTick()
  const target = trigger?.isConnected ? trigger : master.value?.querySelector<HTMLElement>('button[aria-pressed="true"],input[type="search"]')
  target?.focus({ preventScroll: true })
}

function closeDock() {
  trigger = master.value?.querySelector<HTMLElement>('button[aria-controls][aria-expanded="true"]') ?? trigger
  dockedOpen.value = false
  void restoreFocus()
}

watch([wide, () => props.available], () => { drawerOpen.value = false })
</script>

<template>
  <div class="split-layout" :class="{ docked: wide && detailsOpen }">
    <div ref="master" class="min-w-0"><slot :show-details="showDetails" :details-open="detailsOpen" /></div>
    <aside v-if="wide && detailsOpen" :id="panelId" class="detail-dock" :aria-labelledby="`${panelId}-title`">
      <header class="detail-head">
        <div class="min-w-0"><h2 :id="`${panelId}-title`" class="text-sm font-semibold break-words">{{ title }}</h2><p v-if="subtitle" class="mt-0.5 font-mono text-xs text-muted-foreground">{{ subtitle }}</p></div>
        <Button variant="ghost" size="icon-sm" aria-label="收起详情" title="收起详情，为清单腾出空间" @click="closeDock"><PhX aria-hidden="true" /></Button>
      </header>
      <div class="detail-body"><slot name="details" /></div>
    </aside>
    <Sheet v-else-if="!wide && available" v-model:open="drawerOpen">
      <SheetContent :id="panelId" :show-close-button="false" side="right" class="gap-0 data-[side=right]:w-[min(27rem,95vw)] data-[side=right]:sm:max-w-none" @close-auto-focus="restoreFocus">
        <header class="detail-head">
          <div class="min-w-0"><SheetTitle class="text-base break-words">{{ title }}</SheetTitle><SheetDescription class="mt-0.5 font-mono text-xs">{{ subtitle ?? '所选对象详情' }}</SheetDescription></div>
          <SheetClose as-child><Button variant="ghost" size="icon-sm" aria-label="关闭详情"><PhX aria-hidden="true" /></Button></SheetClose>
        </header>
        <div class="detail-body min-h-0 overflow-y-auto"><slot name="details" /></div>
      </SheetContent>
    </Sheet>
  </div>
</template>

<style scoped>
.split-layout { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: .8rem; }
.split-layout.docked { grid-template-columns: minmax(0, 1fr) clamp(19rem, 25%, 29rem); }
.detail-dock { position: sticky; top: .75rem; max-height: calc(100dvh - 1.5rem); overflow: auto; min-width: 0; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); }
.detail-head { position: sticky; top: 0; z-index: 1; display: flex; flex: none; align-items: center; justify-content: space-between; gap: .5rem; padding: .6rem .8rem; border-bottom: 1px solid var(--border); background: var(--card); }
.detail-body { padding: .65rem; }
</style>
