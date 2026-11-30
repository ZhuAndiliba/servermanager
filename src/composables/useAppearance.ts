import { computed, readonly, ref } from 'vue'

type Appearance = 'system' | 'light' | 'dark'
const key = 'nexus:appearance'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(media.matches)
const preference = ref<Appearance>('system')
const dark = computed(() => preference.value === 'dark' || (preference.value === 'system' && systemDark.value))

function normalize(value: string | null): Appearance {
  return value === 'light' || value === 'dark' ? value : 'system'
}

function apply() {
  const root = document.documentElement
  root.classList.toggle('dark', dark.value)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--background').trim())
}

export function initAppearance() {
  try { preference.value = normalize(localStorage.getItem(key)) } catch { /* Keep the system preference when storage is unavailable. */ }
  apply()
  const systemChange = (event: MediaQueryListEvent) => { systemDark.value = event.matches; apply() }
  const storageChange = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return
    preference.value = normalize(event.newValue)
    apply()
  }
  media.addEventListener('change', systemChange)
  window.addEventListener('storage', storageChange)
  import.meta.hot?.dispose(() => {
    media.removeEventListener('change', systemChange)
    window.removeEventListener('storage', storageChange)
  })
}

function select(value: string) {
  preference.value = normalize(value)
  try { localStorage.setItem(key, preference.value) } catch { /* The selected theme still applies to this tab. */ }
  apply()
}

export function useAppearance() { return { preference: readonly(preference), dark, select } }
