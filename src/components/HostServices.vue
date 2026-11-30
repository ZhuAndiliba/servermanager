<script setup lang="ts">
import PluginLink from '@/components/PluginLink.vue'
import { computed } from 'vue'
import { PhArrowUpRight } from '@phosphor-icons/vue'
import { projectsOnHost } from '@/mocks/projects'
import type { Host } from '@/mocks/hosts'

const props = defineProps<{ host: Host }>()
const projects = computed(() => projectsOnHost(props.host.id))
</script>

<template>
  <section class="ops-panel overflow-hidden" aria-label="本机部署项目">
    <header class="flex flex-wrap items-baseline justify-between gap-2 border-b px-3.5 py-2.5">
      <h3 class="text-sm font-semibold">本机部署项目 <span class="ml-1 font-mono text-xs font-normal text-muted-foreground">{{ projects.length }}</span></h3>
      <span class="text-subtle font-mono text-xs">{{ host.id }}</span>
    </header>
    <div v-for="project in projects" :key="project.id" class="border-b last:border-b-0">
      <h4 class="flex items-center gap-2 bg-muted/50 px-3.5 py-2 text-sm font-medium">{{ project.name }}<span class="text-xs font-normal text-muted-foreground">{{ project.services.length }} 项服务</span></h4>
      <div v-for="service in project.services" :key="service.id" class="project-row border-t border-border/60 px-3.5 py-2">
        <RouterLink class="ops-link self-start text-sm" :to="{ name: 'service-detail', params: { serviceId: service.id } }">{{ service.name }}</RouterLink>
        <div class="min-w-0 space-y-1">
          <div v-for="instance in service.instances" :key="`${instance.section}:${instance.target}`" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span class="w-14 text-muted-foreground">{{ instance.section === 'docker' ? 'Docker' : 'systemd' }}</span>
            <PluginLink :section="instance.section" class="inline-flex min-w-0 items-center gap-1 break-all font-mono hover:text-primary" :to="{ name: 'host', params: { hostId: host.id, section: instance.section }, query: { object: instance.target } }">{{ instance.target }} <PhArrowUpRight class="shrink-0" aria-hidden="true" /></PluginLink>
            <span class="ml-auto" :class="instance.state === 'stopped' ? 'text-caution' : 'text-muted-foreground'" :title="instance.note">{{ instance.label }}</span>
          </div>
        </div>
      </div>
    </div>
    <p v-if="!projects.length" class="px-3.5 py-3 text-sm text-muted-foreground">本机暂无已登记的项目。</p>
  </section>
</template>

<style scoped>
.project-row { display: grid; grid-template-columns: minmax(7rem, 22%) minmax(0, 1fr); gap: .5rem; }
@media (max-width: 36rem) { .project-row { grid-template-columns: 1fr; } }
</style>
