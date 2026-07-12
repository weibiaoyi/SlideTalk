import { useSettingsStore } from '@/stores/settings'
import type { ThemeMode } from '@/types'

export function useTheme() {
  const settings = useSettingsStore()

  async function setTheme(mode: ThemeMode) {
    await settings.setTheme(mode)
  }

  function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
    if (mode === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return mode
  }

  return {
    theme: settings.theme,
    setTheme,
    resolveTheme
  }
}
