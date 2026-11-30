<script setup lang="ts">
import { PhCaretDown, PhDesktop, PhMoon, PhSun } from '@phosphor-icons/vue'
import { useAppearance } from '@/composables/useAppearance'

defineProps<{ compact?: boolean }>()
const { preference, dark, select } = useAppearance()
const options = { system: '跟随系统', light: '日间', dark: '夜间' }
</script>

<template>
  <label class="appearance" :class="{ compact }" :title="`界面主题：${options[preference]}（当前${dark ? '夜间' : '日间'}）`">
    <component :is="preference === 'system' ? PhDesktop : dark ? PhMoon : PhSun" :size="16" aria-hidden="true" />
    <template v-if="!compact"><span>{{ options[preference] }}</span><PhCaretDown :size="12" class="ml-auto" aria-hidden="true" /></template>
    <select aria-label="界面主题" :value="preference" @change="select(($event.target as HTMLSelectElement).value)">
      <option v-for="(label, value) in options" :key="value" :value="value">{{ label }}</option>
    </select>
  </label>
</template>

<style scoped>
.appearance { position: relative; display: inline-flex; align-items: center; gap: .5rem; min-height: 2rem; flex: 1; padding: .25rem .5rem; border: 1px solid var(--input); border-radius: .2rem; font-size: .78rem; color: var(--foreground); background: var(--card); }
.appearance.compact { flex: none; width: 2.25rem; justify-content: center; }
.appearance select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.appearance:focus-within { outline: 2px solid var(--ring); outline-offset: 2px; }
</style>
