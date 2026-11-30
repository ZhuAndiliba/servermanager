<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { isEnabled, pluginFor } from '@/composables/usePlugins'
import type { Section } from '@/mocks/hosts'
import { computed } from 'vue'

const props = defineProps<{ to: RouteLocationRaw; section?: Section; plugin?: string }>()
const id = computed(() => props.plugin ?? pluginFor(props.section)?.id)
const enabled = computed(() => !id.value || isEnabled(id.value))
</script>

<template>
  <RouterLink v-if="enabled" :to="to"><slot /></RouterLink>
  <span v-else class="inactive-reference" title="对应管理插件已停用，仅显示已登记对象"><slot /></span>
</template>

<style scoped>
.inactive-reference { color: var(--muted-foreground); cursor: default; text-decoration: none; }
.inactive-reference :deep(svg) { display: none; }
</style>
