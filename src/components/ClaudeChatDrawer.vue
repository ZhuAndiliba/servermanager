<script setup lang="ts">
import { ref, watch } from 'vue'
import { PhChatCircleText, PhClockCounterClockwise, PhPaperPlaneTilt, PhPlus, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useChatDemo } from '@/composables/useChatDemo'

const { open, tab, active, sessions, context, warning, startNew, resume, send } = useChatDemo()
const draft = ref('')
const input = ref<HTMLTextAreaElement | null>(null)
const transcript = ref<HTMLElement | null>(null)
const shortcuts = ['概括当前状态', '下一步查什么']
const historyTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
const messageTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })

// 同一范围内切换页签或收起抽屉时保留草稿，但不要将它带入另一段对话。
watch([() => active.value?.id, () => context.value.key], () => { draft.value = '' })
watch([open, tab, transcript, () => active.value?.id, () => active.value?.messages.length], () => {
  const pane = transcript.value
  if (pane && open.value && tab.value === 'chat') pane.scrollTop = pane.scrollHeight
}, { flush: 'post' })

function newSession() {
  startNew()
  draft.value = ''
  tab.value = 'chat'
}

function continueSession(id: string) {
  resume(id)
  tab.value = 'chat'
}

function choosePrompt(text: string) {
  draft.value = text
  input.value?.focus()
}

function submit() {
  const text = draft.value.trim()
  if (!text) return
  send(text)
  draft.value = ''
}

function onEnter(event: KeyboardEvent) {
  // Safari 在输入法确认候选词时可能已将 isComposing 置为 false。
  if (event.isComposing || event.keyCode === 229 || event.shiftKey) return
  event.preventDefault()
  if (!event.repeat) submit()
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" :show-close-button="false" class="overflow-y-auto data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
      <SheetHeader class="relative shrink-0 border-b pr-14">
        <SheetTitle>主服务器 Claude · 模拟</SheetTitle>
        <SheetDescription>历史只存本浏览器。未接入 Claude，不会执行服务器操作。</SheetDescription>
        <SheetClose as-child>
          <Button type="button" variant="ghost" size="icon" class="absolute top-3 right-3" aria-label="关闭聊天抽屉"><PhX aria-hidden="true" /></Button>
        </SheetClose>
      </SheetHeader>

      <div class="flex shrink-0 flex-wrap items-center gap-2 px-4 py-3">
        <Button type="button" :variant="tab === 'chat' ? 'secondary' : 'ghost'" :aria-pressed="tab === 'chat'" @click="tab = 'chat'"><PhChatCircleText aria-hidden="true" />聊天</Button>
        <Button type="button" :variant="tab === 'history' ? 'secondary' : 'ghost'" :aria-pressed="tab === 'history'" @click="tab = 'history'"><PhClockCounterClockwise aria-hidden="true" />历史</Button>
        <Button type="button" variant="outline" class="ml-auto" @click="newSession"><PhPlus aria-hidden="true" />新会话</Button>
      </div>
      <p v-if="warning" role="status" class="mx-4 mb-3 rounded-md border bg-muted p-2 text-[var(--tone-warning)]">{{ warning }}</p>

      <template v-if="tab === 'chat'">
        <section class="mx-4 mb-2 shrink-0 rounded-lg border bg-muted/50 px-3 py-2" aria-label="会话范围">
          <p class="text-xs text-muted-foreground">会话范围</p>
          <p class="mt-1 text-sm font-medium break-words">{{ context.label }}</p>
          <p v-if="context.summary" class="mt-1 max-h-20 overflow-y-auto whitespace-pre-line break-words text-muted-foreground">{{ context.summary }}</p>
        </section>

        <div ref="transcript" role="log" aria-label="聊天消息" class="min-h-24 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
          <p v-if="!active?.messages.length" class="text-sm text-muted-foreground">还没有消息。可以先问问当前范围内有哪些值得关注的情况。</p>
          <div v-for="message in active?.messages" :key="message.id" class="flex flex-col gap-1" :class="message.role === 'user' ? 'items-end' : 'items-start'">
            <p class="text-xs text-muted-foreground">{{ message.role === 'user' ? '你' : 'Claude · 模拟' }} · {{ messageTime.format(message.time) }}</p>
            <p class="max-w-[92%] rounded-lg border px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]" :class="message.role === 'user' ? 'border-primary/25 bg-secondary' : 'bg-card'">{{ message.text }}</p>
          </div>
        </div>

        <form class="shrink-0 space-y-2 border-t bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" @submit.prevent="submit">
          <div v-if="!draft" class="flex flex-wrap gap-2">
            <Button v-for="text in shortcuts" :key="text" type="button" variant="outline" @click="choosePrompt(text)">{{ text }}</Button>
          </div>
          <textarea ref="input" v-model="draft" aria-label="聊天消息输入框" placeholder="输入想问的问题…" rows="2" class="ops-field block max-h-32 w-full resize-y text-base sm:text-sm" @keydown.enter="onEnter" />
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-muted-foreground">Enter 发送，Shift + Enter 换行</span>
            <Button type="submit" :disabled="!draft.trim()"><PhPaperPlaneTilt aria-hidden="true" />发送</Button>
          </div>
        </form>
      </template>

      <section v-else class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-4" aria-label="历史会话">
        <h3 class="text-sm font-medium">最近会话</h3>
        <div v-if="!sessions.length" class="rounded-lg border border-dashed p-5 text-center">
          <p class="text-sm">暂无历史会话</p>
          <p class="mt-1 text-muted-foreground">发送第一条消息后，就可以在这里继续聊天。</p>
        </div>
        <ul v-else class="space-y-2">
          <li v-for="session in sessions" :key="session.id">
            <button type="button" class="block w-full rounded-lg border bg-card p-3 text-left hover:bg-accent" @click="continueSession(session.id)">
              <span class="flex items-start justify-between gap-2"><span class="min-w-0 break-words text-sm font-medium">{{ session.title }}</span><span class="shrink-0 text-primary">继续聊天</span></span>
              <span class="mt-1 block break-words text-muted-foreground">{{ session.scope.label }} · {{ historyTime.format(session.updatedAt) }}</span>
            </button>
          </li>
        </ul>
      </section>
    </SheetContent>
  </Sheet>
</template>
