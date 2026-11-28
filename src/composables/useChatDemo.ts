import { computed, ref } from 'vue'
import { demoAnswer } from '@/mocks/chatContext'
import type { ChatContext } from '@/mocks/chatContext'

export type { ChatContext } from '@/mocks/chatContext'
interface ChatMessage { id: string; role: 'user' | 'assistant'; text: string; time: number }
export interface ChatSession { id: string; title: string; scope: ChatContext; updatedAt: number; messages: ChatMessage[] }

const prefix = 'nexus:demo-chat:v1:'
const open = ref(false)
const tab = ref<'chat' | 'history'>('chat')
const warning = ref('')
const byId = ref<Record<string, ChatSession>>({})
const sessions = computed(() => Object.values(byId.value).sort((a, b) => b.updatedAt - a.updatedAt))
const activeId = ref<string | null>(null)
const active = computed(() => activeId.value ? byId.value[activeId.value] ?? null : null)
const launchScope = ref<ChatContext>({ key: 'servers', label: '服务器总览', summary: '未载入样例快照。' })
const context = computed(() => active.value?.scope ?? launchScope.value)
const unsaved = new Set<string>()
const saveError = '浏览器未能保存全部消息；未保存的会话仅在本次页面打开期间保留。'

function parseSession(text: string, expectedId: string): ChatSession | null {
  try {
    const value = JSON.parse(text)
    if (!value || value.id !== expectedId || typeof value.title !== 'string' || !Number.isFinite(value.updatedAt)
      || !value.scope || !['label', 'key', 'summary'].every((field) => typeof value.scope[field] === 'string')
      || !Array.isArray(value.messages) || !value.messages.every((msg: ChatMessage) => msg && typeof msg.id === 'string' && typeof msg.text === 'string' && Number.isFinite(msg.time) && ['user', 'assistant'].includes(msg.role))) return null
    return value as ChatSession
  } catch { return null }
}

function load() {
  try {
    const store = window.localStorage
    let invalid = false
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (!key?.startsWith(prefix)) continue
      const id = key.slice(prefix.length)
      if (!/^[\w-]+$/.test(id) || unsaved.has(id)) continue
      const item = parseSession(store.getItem(key) ?? '', id)
      if (item) byId.value[id] = item
      else invalid = true
    }
    warning.value = unsaved.size ? saveError : invalid ? '部分本地会话格式异常，已跳过；原始记录未被覆盖。' : ''
  } catch { warning.value = '浏览器存储不可用，历史仅在当前页面保留。' }
}

function launch(scope: ChatContext, history = false) {
  load()
  launchScope.value = { ...scope }
  activeId.value = sessions.value.find((item) => item.scope.key === scope.key)?.id ?? null
  tab.value = history ? 'history' : 'chat'
  open.value = true
}

function startNew() {
  activeId.value = null
  tab.value = 'chat'
}

function resume(id: string) {
  if (!byId.value[id]) return
  activeId.value = id
  tab.value = 'chat'
}

function send(input: string) {
  const text = input.trim()
  if (!text) return
  const now = Date.now()
  let existing = active.value
  // A different tab may have continued the same conversation since the drawer opened.
  if (existing && !unsaved.has(existing.id)) {
    try {
      const raw = window.localStorage.getItem(prefix + existing.id)
      if (raw) existing = parseSession(raw, existing.id) ?? existing
    } catch { /* Save below will surface a storage error if needed. */ }
  }
  const id = existing?.id ?? crypto.randomUUID()
  const scope = existing?.scope ?? { ...launchScope.value }
  const messages = existing?.messages ?? []
  const reply = demoAnswer(scope, text, messages.filter((message) => message.role === 'user').at(-1)?.text)
  const session: ChatSession = {
    id, scope, title: existing?.title ?? Array.from(text.replace(/\s+/g, ' ')).slice(0, 32).join(''), updatedAt: now,
    messages: [...messages, { id: crypto.randomUUID(), role: 'user', text, time: now }, { id: crypto.randomUUID(), role: 'assistant', text: reply, time: now }],
  }
  byId.value[id] = session
  activeId.value = id
  try {
    window.localStorage.setItem(prefix + id, JSON.stringify(session))
    unsaved.delete(id)
    if (!unsaved.size && warning.value === saveError) warning.value = ''
  } catch { unsaved.add(id); warning.value = saveError }
}

export function useChatDemo() {
  return { open, tab, active, sessions, context, warning, launch, startNew, resume, send }
}
