/**
 * SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
 * Copyright (C) 2026 魏彪毅 (weibiaoyi)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import { defineStore } from 'pinia'
import { ref, onMounted } from 'vue'
import type { ThemeMode, AppSettings } from '@/types'

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<ThemeMode>('system')
  const autoSave = ref(true)
  const autoSaveInterval = ref(5)
  const launchAtLogin = ref(false)
  const rememberWindowState = ref(true)
  const defaultExportPath = ref('')
  const cachePath = ref('')
  const renderThreads = ref<'auto' | number>('auto')
  const hardwareAccel = ref(true)
  const keepTempFiles = ref(false)
  const llmApiKey = ref('')
  const llmApiBase = ref('https://api.siliconflow.cn/v1')
  const llmModel = ref('deepseek-ai/DeepSeek-V3')
  const ttsEndpoint = ref('http://localhost:8002')
  const ttsRefAudioPath = ref('')
  const ttsRefText = ref('')
  const ttsLanguage = ref('zh')
  const ttsEngine = ref<'omnivoice' | 'edge' | 'azure'>('edge')
  const edgeDefaultVoice = ref('zh-CN-XiaoxiaoNeural')
  const azureApiKey = ref('')
  const azureRegion = ref('eastasia')
  const localServicePort = ref(7878)

  let loaded = false

  async function load() {
    if (loaded) return
    loaded = true
    const all = (await window.api.settings.getAll()) as Partial<AppSettings>
    theme.value = all.theme ?? 'system'
    autoSave.value = all.autoSave ?? true
    autoSaveInterval.value = all.autoSaveInterval ?? 5
    launchAtLogin.value = all.launchAtLogin ?? false
    rememberWindowState.value = all.rememberWindowState ?? true
    defaultExportPath.value = all.defaultExportPath ?? ''
    cachePath.value = all.cachePath ?? ''
    renderThreads.value = all.renderThreads ?? 'auto'
    hardwareAccel.value = all.hardwareAccel ?? true
    keepTempFiles.value = all.keepTempFiles ?? false
    llmApiKey.value = all.llmApiKey ?? ''
    llmApiBase.value = all.llmApiBase ?? 'https://api.siliconflow.cn/v1'
    llmModel.value = all.llmModel ?? 'deepseek-ai/DeepSeek-V3'
    ttsEndpoint.value = all.ttsEndpoint ?? 'http://localhost:8002'
    ttsRefAudioPath.value = all.ttsRefAudioPath ?? ''
    ttsRefText.value = all.ttsRefText ?? ''
    ttsLanguage.value = all.ttsLanguage ?? 'zh'
    ttsEngine.value = all.ttsEngine ?? 'edge'
    edgeDefaultVoice.value = all.edgeDefaultVoice ?? 'zh-CN-XiaoxiaoNeural'
    azureApiKey.value = all.azureApiKey ?? ''
    azureRegion.value = all.azureRegion ?? 'eastasia'
    localServicePort.value = all.localServicePort ?? 7878
  }

  async function setTheme(mode: ThemeMode) {
    theme.value = mode
    localStorage.setItem('theme', mode)
    await window.api.settings.set('theme', mode)
    applyTheme(mode)
  }

  async function updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    switch (key) {
      case 'autoSave': autoSave.value = value as boolean; break
      case 'autoSaveInterval': autoSaveInterval.value = value as number; break
      case 'launchAtLogin': launchAtLogin.value = value as boolean; break
      case 'rememberWindowState': rememberWindowState.value = value as boolean; break
      case 'defaultExportPath': defaultExportPath.value = value as string; break
      case 'cachePath': cachePath.value = value as string; break
      case 'renderThreads': renderThreads.value = value as 'auto' | number; break
      case 'hardwareAccel': hardwareAccel.value = value as boolean; break
      case 'keepTempFiles': keepTempFiles.value = value as boolean; break
      case 'llmApiKey': llmApiKey.value = value as string; break
      case 'llmApiBase': llmApiBase.value = value as string; break
      case 'llmModel': llmModel.value = value as string; break
      case 'ttsEndpoint': ttsEndpoint.value = value as string; break
      case 'ttsRefAudioPath': ttsRefAudioPath.value = value as string; break
      case 'ttsRefText': ttsRefText.value = value as string; break
      case 'ttsLanguage': ttsLanguage.value = value as string; break
      case 'ttsEngine': ttsEngine.value = value as 'omnivoice' | 'edge' | 'azure'; break
      case 'edgeDefaultVoice': edgeDefaultVoice.value = value as string; break
      case 'azureApiKey': azureApiKey.value = value as string; break
      case 'azureRegion': azureRegion.value = value as string; break
      case 'localServicePort': localServicePort.value = value as number; break
    }
    await window.api.settings.set(key, value)
  }

  function applyTheme(mode: ThemeMode) {
    const resolved = mode === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : mode
    document.documentElement.dataset.theme = resolved
  }

  function setupSystemThemeListener() {
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    mql.addEventListener('change', () => {
      if (theme.value === 'system') applyTheme('system')
    })
    window.api.theme.onChanged(({ shouldUseDarkColors }) => {
      if (theme.value === 'system') {
        document.documentElement.dataset.theme = shouldUseDarkColors ? 'dark' : 'light'
      }
    })
  }

  onMounted(() => {
    setupSystemThemeListener()
  })

  return {
    theme, autoSave, autoSaveInterval, launchAtLogin, rememberWindowState,
    defaultExportPath, cachePath, renderThreads, hardwareAccel, keepTempFiles,
    llmApiKey, llmApiBase, llmModel,
    ttsEndpoint, ttsRefAudioPath, ttsRefText, ttsLanguage,
    ttsEngine, edgeDefaultVoice, azureApiKey, azureRegion,
    localServicePort,
    load, setTheme, updateSetting, applyTheme, setupSystemThemeListener
  }
})
