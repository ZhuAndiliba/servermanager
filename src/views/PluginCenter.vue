<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { PhCube, PhPulse, PhTerminalWindow, PhPlugsConnected, PhGlobe, PhTreeStructure, PhKey, PhChatCircleText } from '@phosphor-icons/vue'
import { plugins, isEnabled, setEnabled, pluginStorageWarning } from '@/composables/usePlugins'

const enabledCount = computed(() => plugins.filter((plugin) => isEnabled(plugin.id)).length)
const icons = { docker: PhCube, monitoring: PhPulse, systemd: PhTerminalWindow, network: PhPlugsConnected, websites: PhGlobe, domains: PhTreeStructure, 'ssh-keys': PhKey, chat: PhChatCircleText } as const
</script>

<template>
  <main class="ops-page" aria-labelledby="list-title">
    <header class="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b pb-2.5">
      <h1 id="list-title" class="text-xl font-semibold">插件中心</h1>
      <span class="font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">已启用 {{ enabledCount }} / {{ plugins.length }}</span>
    </header>
    <p class="mb-3 text-xs leading-relaxed text-muted-foreground">开关对当前浏览器中的所有主机生效，刷新后保留。停用不会停止服务或删除数据。</p>
    <p v-if="pluginStorageWarning" role="alert" class="mb-3 rounded-md border border-caution/40 bg-card p-3 text-sm text-caution">{{ pluginStorageWarning }}</p>

    <ul class="plugin-grid" aria-label="内置插件">
      <li v-for="plugin in plugins" :key="plugin.id" class="ops-panel flex flex-col" :data-enabled="isEnabled(plugin.id)">
        <div class="flex items-start justify-between gap-2 px-3.5 pt-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="plugin-icon inline-grid size-8 shrink-0 place-items-center rounded-sm border"><component :is="icons[plugin.id as keyof typeof icons] ?? PhCube" :size="17" aria-hidden="true" /></span>
            <div class="min-w-0"><p class="text-xs text-muted-foreground">{{ plugin.scope }}</p><h2 :id="`plugin-name-${plugin.id}`" class="text-sm font-semibold">{{ plugin.name }}</h2></div>
          </div>
          <button type="button" role="switch" :aria-labelledby="`plugin-name-${plugin.id}`" :aria-describedby="`plugin-desc-${plugin.id}`" :aria-checked="isEnabled(plugin.id)" class="group flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-1 text-xs" @click="setEnabled(plugin.id, !isEnabled(plugin.id))">
            <span aria-hidden="true" class="text-muted-foreground">{{ isEnabled(plugin.id) ? '已启用' : '已停用' }}</span>
            <span aria-hidden="true" class="inline-flex h-5 w-9 items-center rounded-full border border-input bg-muted px-0.5 group-aria-checked:border-primary group-aria-checked:bg-primary"><span class="size-3.5 rounded-full bg-muted-foreground transition-transform group-aria-checked:translate-x-4 group-aria-checked:bg-primary-foreground" /></span>
          </button>
        </div>
        <p :id="`plugin-desc-${plugin.id}`" class="grow px-3.5 pt-2 pb-3 text-sm leading-relaxed text-muted-foreground">{{ plugin.description }}</p>
        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t px-3.5 py-2 text-xs"><span class="text-subtle">展示位置</span><span>{{ plugin.placements.join(' · ') }}</span></div>
      </li>
    </ul>

    <nav aria-label="查看插件影响" class="mt-2 flex flex-wrap items-center gap-x-4 text-xs">
      <span class="text-muted-foreground">查看开关效果</span>
      <RouterLink class="ops-link inline-flex min-h-11 items-center" :to="{ name: 'servers' }">前往首页</RouterLink>
      <RouterLink class="ops-link inline-flex min-h-11 items-center" :to="{ name: 'host', params: { hostId: 'web-hkg-01', section: 'overview' } }">查看香港单机概览</RouterLink>
    </nav>
  </main>
</template>

<style scoped>
.plugin-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: .7rem; }
.plugin-icon { color: var(--primary); background: var(--muted); }
[data-enabled='false'] .plugin-icon { color: var(--ink-quiet); background: transparent; }
</style>
