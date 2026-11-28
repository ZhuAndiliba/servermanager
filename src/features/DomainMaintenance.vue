<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { applyExpectedRecord, dnsHistory, reminderFor, sampleDNS, setReminder } from '@/mocks/domains'
import type { DomainRow } from '@/mocks/domains'

const props = defineProps<{ domain: DomainRow }>()
const preview = ref<{ id: string; before: string } | null>(null)
const message = ref('')
const record = computed(() => props.domain.records.find((item) => item.type === 'A' && item.name === props.domain.id))
const days = computed(() => reminderFor(props.domain.zone))
const history = computed(() => dnsHistory(props.domain.id))
watch(() => props.domain.id, () => { preview.value = null; message.value = '' })

function applyChange() {
  const change = preview.value
  preview.value = null
  if (!change || change.id !== props.domain.id) return
  message.value = applyExpectedRecord(change.id, change.before) ? '已更新托管区样例；最近一次 DNS 观测未改变，请复查。' : '样例已变化，请重新查看记录。'
}
</script>

<template>
  <section class="ops-panel overflow-hidden" aria-label="域名维护">
    <h2 class="border-b px-3 py-2 text-sm font-semibold">维护操作 <span class="ml-1 text-xs font-normal text-muted-foreground">仅当前演示会话</span></h2>
    <div class="grid divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
      <div class="space-y-2 px-3 py-3">
        <h3 class="text-sm font-medium">DNS 记录与观测</h3>
        <p class="text-xs text-muted-foreground">托管区记录是配置值；复查后才更新主服务器看到的结果。</p>
        <div class="flex flex-wrap gap-2">
          <Button v-if="domain.expected && record && record.value !== domain.expected && !preview" size="sm" variant="outline" @click="preview = { id: domain.id, before: record.value }; message = ''">预览修正记录</Button>
          <Button size="sm" variant="outline" :disabled="!!preview" @click="sampleDNS(domain.id); message = '已模拟一次单点复查，不代表所有解析器的缓存都已更新。'">模拟 DNS 复查</Button>
        </div>
        <div v-if="preview" class="space-y-2 rounded border p-2 text-xs"><p>只修改 <strong>{{ domain.id }}</strong> 的 A 记录，不修改 TTL 或站点配置。</p><p class="font-mono">{{ preview.before }} → {{ domain.expected }}</p><Button size="sm" @click="applyChange">确认模拟变更</Button> <Button size="sm" variant="ghost" @click="preview = null">取消</Button></div>
        <p v-if="message" role="status" class="text-xs text-muted-foreground">{{ message }}</p>
        <details v-if="history.length" class="text-xs"><summary>本域名的操作记录（{{ history.length }}）</summary><ol class="mt-2 space-y-1 text-muted-foreground"><li v-for="entry in history" :key="entry.at"><time class="font-mono">{{ entry.at }} UTC</time> · {{ entry.text }}</li></ol></details>
      </div>
      <div class="space-y-2 px-3 py-3">
        <label class="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">注册域续费提醒<select class="ops-field h-8 !py-0 text-xs" :value="days ?? 0" @change="setReminder(domain.zone, Number(($event.target as HTMLSelectElement).value))"><option :value="0">未设置</option><option v-for="n in [7, 14, 30]" :key="n" :value="n">提前 {{ n }} 天</option></select></label>
        <p class="text-xs leading-relaxed text-muted-foreground">同一注册域 <strong>{{ domain.zone }}</strong> 的所有入口共享提醒。此设置不改变注册商自动续费状态，也不发送通知。</p>
        <p v-if="days !== null" role="status" class="text-xs">{{ domain.registrationDays === null ? '未登记注册到期日' : domain.registrationDays <= days ? '已进入提醒窗口' : '尚未进入提醒窗口' }} · 提前 {{ days }} 天</p>
      </div>
    </div>
  </section>
</template>
