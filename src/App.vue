<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PhCheckCircle, PhWarningCircle, PhX } from '@phosphor-icons/vue'
import { isEnabled, pluginFor } from '@/composables/usePlugins'
import { useChatDemo } from '@/composables/useChatDemo'
import WorkspaceShell from '@/components/WorkspaceShell.vue'
import ClaudeChatDrawer from '@/components/ClaudeChatDrawer.vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useDemoOperations } from '@/composables/useDemoOperations'
import { addDemoHost, fleet } from '@/mocks/fleet'
import { activeAlerts } from '@/mocks/alerts'
import { sections, webIncident } from '@/mocks/hosts'
import type { Host, Section } from '@/mocks/hosts'
import { getWorkloads } from '@/mocks/workloads'
import type { Filter } from '@/views/ServerList.vue'

const route = useRoute()
const router = useRouter()
const { pending, latest, cancel, confirm, dismissResult } = useDemoOperations()
const selected = computed(() => fleet.value.find((host) => host.id === route.params.hostId))
const alertMode = computed(() => route.name === 'alerts')
const allSections = sections.flatMap((group) => group.items)
const currentSection = computed<Section>(() => allSections.find((item) => item.id === route.params.section)?.id ?? 'overview')
const blockedPlugin = computed(() => {
  const plugin = pluginFor(selected.value ? currentSection.value : undefined, String(route.name))
  return plugin && !isEnabled(plugin.id) ? plugin : null
})
watch(blockedPlugin, (blocked) => { if (blocked) cancel() }, { flush: 'sync' })
const chat = useChatDemo()
watch(() => isEnabled('chat'), (enabled) => { if (!enabled) chat.open.value = false })
const incidentCount = computed(() => activeAlerts.value.length)
const query = ref('')
const alertQuery = ref('')
const filter = ref<Filter>('all')
const addOpen = ref(false)
const addStep = ref(1)
const draftName = ref('')
const draftGroup = ref('测试')
const draftOS = ref('Debian 12')
const resetOpen = ref(false)

function openHost(host: Host, section: Section = 'overview') {
  void router.push({ name: 'host', params: { hostId: host.id, section } })
}

function openFromFleet(host: Host, section?: Section) {
  if (host.id === webIncident.hostId && section === 'sites') {
    getWorkloads(host.id).selection.sites = webIncident.domain
  }
  openHost(host, section)
}

function navigate(section: Section) {
  if (selected.value) openHost(selected.value, section)
}

async function reloadDemo() {
  await router.replace({ name: 'servers' })
  window.location.reload()
}

function showAdd() {
  addStep.value = 1
  draftName.value = ''
  draftGroup.value = '测试'
  draftOS.value = 'Debian 12'
  addOpen.value = true
}

function createHost() {
  const name = draftName.value.trim()
  if (!name || addStep.value !== 2) return
  const host = addDemoHost({ name, group: draftGroup.value, os: draftOS.value })
  addOpen.value = false
  openHost(host)
}

watch(() => route.fullPath, cancel)
watch(() => route.path, async () => {
  await nextTick()
  const heading = document.getElementById(selected.value ? 'section-title' : 'list-title')
  heading?.setAttribute('tabindex', '-1')
  heading?.focus({ preventScroll: true })
})
</script>

<template>
  <div>
    <WorkspaceShell :host="selected" :current-section="currentSection" :incidents="incidentCount" @reset="resetOpen = true">
      <RouterView v-slot="{ Component }">
        <main v-if="blockedPlugin" class="ops-page"><section class="ops-panel p-4"><h1 id="list-title" class="font-semibold">{{ blockedPlugin.name }} 插件已停用</h1><p class="my-2 text-sm text-muted-foreground">已登记的数据仍然保留，启用后可继续查看。</p><RouterLink class="ops-link text-sm" :to="{ name: 'plugins' }">前往插件中心</RouterLink></section></main>
        <component :is="Component" v-else-if="selected" :key="selected.id" :host="selected" :section="currentSection" @navigate="navigate" />
        <component :is="Component" v-else-if="alertMode" key="alerts" v-model:query="alertQuery" v-model:filter="filter" :alert-mode="true" @open="openFromFleet" />
        <component :is="Component" v-else-if="route.name === 'servers'" key="servers" v-model:query="query" v-model:filter="filter" :alert-mode="false" @open="openFromFleet" @add="showAdd" />
        <component :is="Component" v-else-if="route.name !== 'host'" />
        <main v-else-if="route.name === 'host'" class="ops-page"><div class="ops-panel p-5"><h1 class="font-semibold">未找到此服务器</h1><p class="mt-1 text-sm text-muted-foreground">样例服务器可能已随重置移除。</p><Button as-child class="mt-4"><RouterLink :to="{ name: 'servers' }">返回服务器总览</RouterLink></Button></div></main>
      </RouterView>
    </WorkspaceShell>
    <ClaudeChatDrawer v-if="isEnabled('chat')" />

    <Sheet v-model:open="addOpen">
      <SheetContent class="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader class="border-b p-5 pr-12">
          <p class="eyebrow">接入流程 · {{ addStep }} / 2</p>
          <SheetTitle class="text-lg">接入服务器</SheetTitle>
          <SheetDescription class="text-sm">向当前会话添加一台样机，不读取或创建连接凭据。</SheetDescription>
        </SheetHeader>
        <form v-if="addStep === 1" class="space-y-4 p-5 text-sm" @submit.prevent="draftName.trim() && (addStep = 2)">
          <label class="grid gap-1.5">显示名<input v-model="draftName" class="ops-field" placeholder="例如：北京 · Sandbox 01" maxlength="48" required /></label>
          <label class="grid gap-1.5">系统<select v-model="draftOS" class="ops-field"><option>Debian 12</option><option>Ubuntu 24.04 LTS</option><option>Ubuntu 22.04 LTS</option></select></label>
          <label class="grid gap-1.5">分组<select v-model="draftGroup" class="ops-field"><option>测试</option><option>生产</option><option>备份</option></select></label>
          <Button type="submit" class="mt-1" :disabled="!draftName.trim()">下一步：探针接入</Button>
        </form>
        <div v-else class="space-y-4 p-5">
          <dl class="ops-panel grid gap-2 p-4 text-sm">
            <div><dt class="text-subtle text-xs">样机</dt><dd class="break-words">{{ draftName }} · {{ draftOS }}</dd></div>
            <div><dt class="text-subtle text-xs">探针状态</dt><dd>等待生成首次模拟心跳</dd></div>
            <div><dt class="text-subtle text-xs">管理通道</dt><dd>SSH 未测试；仅接入监控</dd></div>
          </dl>
          <div class="flex flex-wrap gap-2"><Button variant="outline" @click="addStep = 1">上一步</Button><Button @click="createHost">模拟上报并完成</Button></div>
        </div>
      </SheetContent>
    </Sheet>

    <DialogRoot :open="Boolean(pending) || resetOpen" @update:open="(open) => { if (!open) { cancel(); resetOpen = false } }">
      <DialogPortal>
        <DialogOverlay class="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs" />
        <DialogContent class="ops-panel fixed top-1/2 left-1/2 z-50 w-[min(30rem,calc(100%-2rem))] -translate-1/2 p-5 shadow-2xl sm:p-6">
          <DialogTitle class="mt-2 text-lg font-semibold">{{ resetOpen ? '重置演示环境？' : pending?.label }}</DialogTitle>
          <DialogDescription class="mt-2 text-sm leading-relaxed text-muted-foreground">{{ resetOpen ? '这会清空演示样机、配置改动和操作记录，恢复预置数据。本浏览器保存的聊天历史会保留。' : pending?.detail }}</DialogDescription>
          <div v-if="pending && !resetOpen" class="mt-4 rounded-lg border bg-muted/55 p-3 text-sm">
            <p class="text-subtle text-xs">目标主机与对象</p><p class="mt-1 font-medium break-words">{{ selected?.name }} / {{ pending.target }}</p>
          </div>
          <div class="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" @click="cancel(); resetOpen = false">取消</Button><Button v-if="resetOpen" @click="reloadDemo">确认重置</Button><Button v-else @click="confirm(selected?.id)">确认模拟</Button></div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <div v-if="latest" class="ops-panel fixed right-4 bottom-4 z-40 w-[min(24rem,calc(100%-2rem))] p-3.5 shadow-xl" role="status">
      <div class="flex items-start gap-2.5">
        <PhCheckCircle v-if="latest.ok" :size="19" class="shrink-0 text-healthy" aria-hidden="true" /><PhWarningCircle v-else :size="19" class="shrink-0 text-fault" aria-hidden="true" />
        <div class="min-w-0 flex-1"><p class="text-sm font-semibold">{{ latest.ok ? '模拟操作完成' : '模拟操作未完成' }}</p><p class="mt-1 text-xs leading-relaxed text-muted-foreground">{{ latest.result }}</p><Button v-if="selected?.id === latest.hostId" class="mt-1 -ml-2" size="sm" variant="ghost" @click="navigate('activity'); dismissResult()">查看操作记录</Button></div>
        <Button size="icon-sm" variant="ghost" aria-label="关闭提示" @click="dismissResult"><PhX aria-hidden="true" /></Button>
      </div>
    </div>
  </div>
</template>
