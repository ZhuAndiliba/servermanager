<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhArrowUpRight, PhSparkle } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { sections, webIncident } from '@/mocks/hosts'
import type { Host, Section } from '@/mocks/hosts'

const props = defineProps<{ host: Host; section: Section }>()
const emit = defineEmits<{ evidence: [section: Section] }>()
const asked = ref(false)
const isWeb = computed(() => props.host.id === webIncident.hostId)
const isDisk = computed(() => props.host.alert?.section === 'disks')
const contextLabel = computed(() => {
  if (isWeb.value && props.section === 'sites') return webIncident.domain
  if (isWeb.value && props.section === 'docker') return webIncident.container
  if (isDisk.value && props.section === 'disks') return props.host.metrics?.disk
  return sections.flatMap((group) => group.items).find((item) => item.id === props.section)?.label
})
const prompt = computed(() => isWeb.value ? '这个站点为什么返回 502？' : isDisk.value ? '哪个挂载点需要关注？' : '这台服务器现在能查到什么？')
</script>

<template>
  <div class="grid content-start gap-4">
    <div class="rounded-lg border bg-muted/50 p-3">
      <p class="text-xs text-muted-foreground">当前查看范围</p>
      <p class="mt-1 text-sm font-medium break-words">{{ host.name }}</p>
      <p class="mt-1 font-mono text-xs break-words text-muted-foreground">{{ contextLabel }} · 最近 1 小时</p>
    </div>
    <div class="flex items-start gap-2.5 text-sm">
      <span class="grid size-7 shrink-0 place-items-center rounded-md bg-muted"><PhSparkle :size="15" aria-hidden="true" /></span>
      <p class="pt-1 leading-relaxed">我可以对照这台机器的样例指标与日志，帮你定位问题。</p>
    </div>
    <Button v-if="!asked" variant="outline" class="!h-auto justify-start !py-2 whitespace-normal text-left" @click="asked = true">{{ prompt }}</Button>
    <div v-else class="grid gap-3" aria-live="polite">
      <p class="justify-self-end rounded-md bg-muted px-3 py-2 text-sm">{{ prompt }}</p>
      <div class="rounded-lg border bg-background p-3 text-sm leading-relaxed">
        <template v-if="isWeb">
          <p><strong>证据：</strong>Nginx 仍在运行，但连接上游 {{ webIncident.upstream }} 时被拒绝。容器 {{ webIncident.container }} 在此前一秒退出。</p>
          <p class="mt-2"><strong>下一步：</strong>查看容器日志，确认退出原因再决定是否重启。</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" @click="emit('evidence', 'sites')">站点日志 <PhArrowUpRight aria-hidden="true" /></Button>
            <Button size="sm" variant="outline" @click="emit('evidence', 'docker')">容器日志 <PhArrowUpRight aria-hidden="true" /></Button>
          </div>
        </template>
        <template v-else-if="isDisk">
          <p><strong>证据：</strong>{{ host.metrics?.disk }} 的容量使用率为 {{ host.metrics?.diskUsage }}%。还需要结合 inode 使用率判断是哪种空间不足。</p>
          <Button size="sm" variant="outline" class="mt-3" @click="emit('evidence', 'disks')">查看挂载点 <PhArrowUpRight aria-hidden="true" /></Button>
        </template>
        <p v-else>当前只有这台机器的监控快照，没有足够的日志用于诊断。可先查看探针最后上报时间及 SSH 状态。</p>
      </div>
    </div>
    <p class="border-t pt-3 text-xs text-muted-foreground">固定示例回复，不调用模型或执行操作。</p>
  </div>
</template>
