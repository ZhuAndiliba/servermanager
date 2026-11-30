<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import {
  PhActivity, PhArrowClockwise, PhBellSimple, PhClockCounterClockwise, PhCube, PhGlobe, PhHardDrive,
  PhPuzzlePiece, PhList, PhListBullets, PhLockKey, PhPlugsConnected, PhSidebarSimple, PhSquaresFour, PhStack, PhTerminalWindow, PhX,
} from '@phosphor-icons/vue'
import { isEnabled, pluginFor, sectionEnabled } from '@/composables/usePlugins'
import ChatLaunch from '@/components/ChatLaunch.vue'
import AppearanceSelect from '@/components/AppearanceSelect.vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { sections } from '@/mocks/hosts'
import type { Host, Section } from '@/mocks/hosts'

defineProps<{ host?: Host; currentSection: Section; incidents: number }>()
const emit = defineEmits<{ reset: [] }>()
const route = useRoute()
const desktop = useMediaQuery('(min-width: 48rem)')
const collapsed = ref(false)
const menuOpen = ref(false)
watch([desktop, () => route.fullPath], () => { menuOpen.value = false })
const [DefineMenu, MenuContent] = createReusableTemplate<{ iconsOnly: boolean }>()
const tabs = [
  { name: 'servers', label: '服务器总览', icon: PhSquaresFour, matches: ['servers', 'host'] },
  { name: 'service-list', label: '服务总览', icon: PhStack, matches: ['service-list', 'service-detail'] },
  { name: 'domain-list', label: '域名资产', icon: PhGlobe, matches: ['domain-list', 'domain-detail'] },
  { name: 'alerts', label: '告警中心', icon: PhBellSimple, matches: ['alerts'] },
  { name: 'plugins', label: '插件中心', icon: PhPuzzlePiece, matches: ['plugins'] },
]
const visibleTabs = computed(() => tabs.filter((tab) => {
  const owner = pluginFor(undefined, tab.name)
  return !owner || isEnabled(owner.id)
}))
const visibleSections = computed(() => sections.map((group) => ({ ...group, items: group.items.filter((item) => sectionEnabled(item.id)) })).filter((group) => group.items.length))
const icons = { overview: PhActivity, events: PhListBullets, disks: PhHardDrive, services: PhTerminalWindow, docker: PhCube, network: PhPlugsConnected, sites: PhGlobe, ssh: PhLockKey, activity: PhClockCounterClockwise }
</script>

<template>
  <DefineMenu v-slot="{ iconsOnly }">
    <div class="flex min-h-0 flex-1 flex-col" :class="{ 'icons-only': iconsOnly }">
      <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
        <nav class="grid gap-0.5" aria-label="工作空间">
          <RouterLink v-for="tab in visibleTabs" :key="tab.name" :to="{ name: tab.name }" class="menu-link" :data-active="tab.matches.includes(String(route.name))" :title="tab.label" :aria-label="tab.name === 'alerts' ? `${tab.label} ${incidents}` : tab.label" @click="menuOpen = false">
            <component :is="tab.icon" :size="16" aria-hidden="true" /><span v-if="!iconsOnly">{{ tab.label }}</span><span v-if="!iconsOnly && tab.name === 'alerts' && incidents" class="ml-auto font-mono text-xs text-muted-foreground">{{ incidents }}</span>
          </RouterLink>
        </nav>
        <nav v-if="host" class="mt-3 border-t pt-2" :aria-label="`${host.name} 单机管理`">
          <p v-if="!iconsOnly" class="mb-2 px-2 font-mono text-xs break-words text-muted-foreground">{{ host.id }}</p>
          <div v-for="group in visibleSections" :key="group.label" class="mb-1.5">
            <p v-if="!iconsOnly" class="px-2 py-1 text-[.7rem] text-muted-foreground">{{ group.label }}</p>
            <RouterLink v-for="item in group.items" :key="item.id" class="menu-link sub-link" :to="{ name: 'host', params: { hostId: host.id, section: item.id } }" :data-active="currentSection === item.id" :title="item.label" :aria-label="item.label" @click="menuOpen = false"><component :is="icons[item.id]" :size="14" aria-hidden="true" /><span v-if="!iconsOnly">{{ item.label }}</span></RouterLink>
          </div>
        </nav>
      </div>
      <div v-if="desktop && isEnabled('chat')" class="flex shrink-0 items-center gap-1 border-t px-2 py-2" :class="iconsOnly ? 'flex-col' : 'justify-between'">
        <ChatLaunch :compact="iconsOnly" /><ChatLaunch compact history />
      </div>
      <div v-if="desktop" class="flex items-center border-t px-2 py-1.5" :class="{ 'justify-center': iconsOnly }"><AppearanceSelect :compact="iconsOnly" /></div>
      <div class="flex shrink-0 items-center justify-between gap-1 border-t px-2 py-1.5" :class="{ '!justify-center': iconsOnly }">
        <span v-if="!iconsOnly" class="text-xs text-muted-foreground">本地演示</span>
        <Button variant="ghost" size="icon-sm" aria-label="重置演示" title="重置演示" @click="menuOpen = false; emit('reset')"><PhArrowClockwise aria-hidden="true" /></Button>
      </div>
    </div>
  </DefineMenu>

  <div class="workspace" :class="{ collapsed }">
    <aside v-if="desktop" class="left-rail" aria-label="导航栏">
      <div class="flex min-h-12 items-center justify-between gap-1 border-b px-2" :class="{ '!justify-center': collapsed }">
        <RouterLink v-if="!collapsed" :to="{ name: 'servers' }" class="flex items-center gap-2 text-sm font-semibold tracking-widest" aria-label="Nexus 首页"><img src="/mark.svg" alt="" width="24" height="24" /> NEXUS</RouterLink>
        <Button size="icon-sm" variant="ghost" :aria-expanded="!collapsed" :aria-label="collapsed ? '展开菜单' : '收起菜单'" :title="collapsed ? '展开菜单' : '收起菜单'" @click="collapsed = !collapsed"><PhSidebarSimple aria-hidden="true" /></Button>
      </div>
      <MenuContent :icons-only="collapsed" />
    </aside>
    <header v-else class="flex h-10 items-center gap-2 border-b bg-[var(--surface-rail)] px-2">
      <Sheet v-model:open="menuOpen">
        <SheetTrigger as-child><Button variant="ghost" size="icon-sm" aria-label="打开菜单"><PhList aria-hidden="true" /></Button></SheetTrigger>
        <SheetContent side="left" :show-close-button="false" class="gap-0 bg-[var(--surface-rail)] data-[side=left]:w-[min(15rem,90vw)]">
          <div class="flex h-12 shrink-0 items-center justify-between border-b px-3"><SheetTitle class="text-sm">工作空间</SheetTitle><SheetClose as-child><Button size="icon-sm" variant="ghost" aria-label="关闭菜单"><PhX aria-hidden="true" /></Button></SheetClose></div>
          <SheetDescription class="sr-only">切换总览或选择当前主机的管理栏目。</SheetDescription>
          <MenuContent :icons-only="false" />
        </SheetContent>
      </Sheet>
      <RouterLink :to="{ name: 'servers' }" class="text-xs font-semibold tracking-widest">NEXUS</RouterLink><span class="ml-auto text-xs text-muted-foreground">本地演示</span><AppearanceSelect compact /><ChatLaunch v-if="isEnabled('chat')" />
    </header>
    <div class="workspace-content min-w-0"><slot /></div>
  </div>
</template>

<style scoped>
.workspace { min-height: 100dvh; }
.workspace-content :deep(.ops-page) { margin-inline: 0; }
.workspace-content :deep(.ops-page:has(.split-layout)) { max-width: none; }
@media (min-width: 48rem) {
  .workspace { display: grid; grid-template-columns: 10.75rem minmax(0, 1fr); }
  .workspace.collapsed { grid-template-columns: 3.25rem minmax(0, 1fr); }
}
.left-rail { display: flex; flex-direction: column; position: sticky; top: 0; height: 100dvh; min-width: 0; border-right: 1px solid var(--border); background: var(--surface-rail); }
.menu-link { display: flex; align-items: center; gap: .5rem; min-height: 2.15rem; padding: .3rem .55rem; border-radius: .35rem; font-size: .84rem; color: var(--muted-foreground); }
.menu-link:hover { background: var(--muted); color: var(--foreground); }
.menu-link[data-active='true'] { color: var(--primary); background: var(--secondary); box-shadow: inset 3px 0 var(--primary); }
.sub-link { min-height: 1.9rem; padding-left: 1rem; font-size: .8rem; }
.icons-only .menu-link { justify-content: center; padding-inline: 0; }
</style>
