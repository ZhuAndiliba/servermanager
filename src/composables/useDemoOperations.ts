import { readonly, ref, shallowRef } from 'vue'

interface DemoAction {
  hostId: string
  label: string
  target: string
  detail: string
  apply: () => string
}

interface DemoRecord {
  id: string
  hostId: string
  label: string
  target: string
  time: string
  result: string
  ok: boolean
}

const pending = shallowRef<DemoAction | null>(null)
const records = ref<DemoRecord[]>([])
const latest = shallowRef<DemoRecord | null>(null)

export function useDemoOperations() {
  function request(action: DemoAction) {
    if (!pending.value) pending.value = action
  }

  function cancel() {
    pending.value = null
  }

  function confirm(hostId?: string) {
    const action = pending.value
    cancel()
    if (!action || action.hostId !== hostId) return
    let ok = true
    let result = ''
    try {
      result = action.apply()
    } catch (error) {
      ok = false
      result = error instanceof Error ? error.message : '本次模拟操作未完成。'
    }
    const record = {
      id: `OP-${String(records.value.length + 1).padStart(3, '0')}`,
      hostId: action.hostId, label: action.label, target: action.target,
      time: new Date().toISOString().slice(11, 19), result, ok,
    }
    records.value.unshift(record)
    latest.value = record
  }

  function dismissResult() {
    latest.value = null
  }

  return { pending: readonly(pending), records: readonly(records), latest: readonly(latest), request, cancel, confirm, dismissResult }
}
