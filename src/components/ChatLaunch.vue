<script setup lang="ts">
import { useRoute } from 'vue-router'
import { PhChatCircleText, PhClockCounterClockwise } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { contextForPage } from '@/mocks/chatContext'
import { useChatDemo } from '@/composables/useChatDemo'

withDefaults(defineProps<{ compact?: boolean; history?: boolean; label?: string }>(), { compact: false, history: false, label: '快捷聊天' })
const route = useRoute()
const { launch } = useChatDemo()
</script>

<template>
  <Button type="button" :size="compact ? 'icon-sm' : 'sm'" :variant="history ? 'ghost' : 'outline'" :aria-label="history ? 'Claude 会话历史' : label" :title="history ? 'Claude 会话历史' : `${label} · 主服务器 Claude 原型`" aria-haspopup="dialog" @click="launch(contextForPage(route), history)">
    <PhClockCounterClockwise v-if="history" aria-hidden="true" /><PhChatCircleText v-else aria-hidden="true" />
    <span v-if="!compact">{{ history ? '会话历史' : label }}</span>
  </Button>
</template>
