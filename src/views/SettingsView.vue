<!--
  SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
  Copyright (C) 2026 魏彪毅 (weibiaoyi)

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Affero General Public License as published
  by the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Affero General Public License for more details.

  You should have received a copy of the GNU Affero General Public License
  along with this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  Monitor, Folder, Cpu, Info, Settings as SettingsIcon,
  Moon, Sun, Laptop, FolderOpen, ExternalLink, RotateCcw, Key, Network, RefreshCw, Copy, Check
} from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseSlider from '@/components/common/BaseSlider.vue'
import BaseSwitch from '@/components/common/BaseSwitch.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import CloneConsentModal from '@/components/voice/CloneConsentModal.vue'
import { useSettingsStore } from '@/stores/settings'
import { useVoiceStore, MS_VOICES } from '@/stores/voice'
import { useLicenseStore } from '@/stores/license'
import { useToast } from '@/composables/useToast'
import { systemService } from '@/services'
import type { ThemeMode, AppSettings } from '@/types'

const settings = useSettingsStore()
const voiceStore = useVoiceStore()
const license = useLicenseStore()
const toast = useToast()

/** 高级功能（自定义语音/第三方集成）付费墙：未激活时提示开通并展示联系方式 */
function guardPremium(featureName: string): boolean {
  if (license.isTrial) {
    toast.warning(`${featureName}为高级功能，激活后即可使用；购买激活码联系方式见激活窗口`)
    license.openModal()
    return false
  }
  return true
}

// 微软引擎默认音色下拉（与音色库 MS_VOICES 共用同一份音色名）
const msVoiceOptions = MS_VOICES.map((v) => ({
  label: `${v.name}（${v.language === 'zh' ? '中文' : '英文'} · ${v.gender === 'female' ? '女' : '男'}）`,
  value: v.msVoiceName || ''
}))

// 切换 TTS 引擎：写设置 + 同步音色库（显示/隐藏微软音色）
// OmniVoice 本地引擎（声音克隆）与 Azure 官方（第三方集成）为高级功能，试用版引导激活
async function onSelectTtsEngine(e: string) {
  if (e !== 'edge' && !guardPremium(e === 'omnivoice' ? 'OmniVoice 本地引擎（声音克隆）' : 'Azure 官方语音（第三方集成）')) {
    return
  }
  await settings.updateSetting('ttsEngine', e as 'omnivoice' | 'edge' | 'azure')
  voiceStore.setEngine(e as 'omnivoice' | 'edge' | 'azure')
  const label = e === 'omnivoice' ? 'OmniVoice 本地引擎' : e === 'edge' ? '微软在线（免费）' : 'Azure 官方'
  toast.success(`已切换到 ${label}${e !== 'omnivoice' ? '，重启后不再启动本地语音服务' : ''}`)
}

const activeCategory = ref<'general' | 'storage' | 'compose' | 'about' | 'advanced'>('general')

const categories = [
  { key: 'general', label: '通用', icon: SettingsIcon },
  { key: 'storage', label: '存储', icon: Folder },
  { key: 'compose', label: '合成', icon: Cpu },
  { key: 'about', label: '关于', icon: Info },
  { key: 'advanced', label: '高级', icon: Monitor }
] as const

const themeOptions: Array<{ mode: ThemeMode; label: string; desc: string; icon: typeof Moon }> = [
  { mode: 'dark', label: '深色', desc: '适合夜间使用', icon: Moon },
  { mode: 'light', label: '浅色', desc: '适合白天使用', icon: Sun },
  { mode: 'system', label: '跟随系统', desc: '自动适配系统主题', icon: Laptop }
]

const renderThreadOptions = [
  { label: '自动', value: 'auto' },
  { label: '2 线程', value: '2' },
  { label: '4 线程', value: '4' },
  { label: '8 线程', value: '8' },
  { label: '16 线程', value: '16' }
]

async function onSelectTheme(mode: ThemeMode) {
  await settings.setTheme(mode)
  toast.success(`已切换至${mode === 'dark' ? '深色' : mode === 'light' ? '浅色' : '跟随系统'}主题`)
}

async function onPickDirectory(field: 'defaultExportPath' | 'cachePath') {
  try {
    const dir = await systemService.pickDirectory()
    if (!dir) return
    await settings.updateSetting(field, dir as AppSettings[typeof field])
    toast.success('路径已更新')
  } catch {
    toast.error('选择目录失败')
  }
}

async function onOpenCacheFolder() {
  if (!settings.cachePath) {
    toast.warning('请先设置缓存路径')
    return
  }
  try {
    await systemService.openPath(settings.cachePath)
  } catch {
    toast.error('打开失败')
  }
}

function onRenderThreadsChange(v: string | number) {
  const val = v === 'auto' ? 'auto' : Number(v)
  settings.updateSetting('renderThreads', val as 'auto' | number)
}

function onAutoSaveIntervalChange(v: number) {
  settings.updateSetting('autoSaveInterval', v)
}

function onPortChange(v: string) {
  const n = Number(v)
  if (!isNaN(n) && n > 0 && n < 65536) {
    settings.updateSetting('localServicePort', n)
  }
}

function onTestLlm() {
  if (!guardPremium('LLM 智能改写（第三方集成）')) return
  if (!settings.llmApiKey) {
    toast.warning('请先填写 API Key')
    return
  }
  toast.info('正在测试 LLM 连接...')
  // 简单测试：调用后端 llm-rewrite 做一次最小请求
  window.api.llm.rewrite('你好', 'rewrite').then(() => {
    toast.success('LLM 连接正常')
  }).catch((e: Error) => {
    toast.error('LLM 连接失败: ' + e.message)
  })
}

async function onTestTts() {
  // 引擎感知校验：omnivoice 查地址；azure 查 Key；edge 免 Key 直接测
  const engine = settings.ttsEngine
  if (engine === 'omnivoice' && !settings.ttsEndpoint) {
    toast.warning('请先填写 TTS 服务地址')
    return
  }
  if (engine === 'azure' && !settings.azureApiKey) {
    toast.warning('请先填写 Azure API Key')
    return
  }
  toast.info(engine === 'omnivoice' ? '正在测试 TTS 服务...' : '正在测试微软在线语音（需联网）...')
  try {
    const result = await window.api.tts.generate('测试语音合成', { voiceId: 'default', speed: 1, pitch: 0, volume: 1 } as never)
    if (result) {
      toast.success('语音合成服务正常')
    }
  } catch (e) {
    if (engine === 'omnivoice') {
      // OmniVoice 连接失败多为本地服务未启动：弹引导弹窗（领整合包/官网下载），替代原始报错
      showTtsServiceGuide.value = true
    } else {
      toast.error('语音合成失败: ' + (e as Error).message)
    }
  }
}

// OmniVoice 测试连接失败引导弹窗（服务未启动时指引用户领取/下载一键整合包）
const showTtsServiceGuide = ref(false)

// 参考音频（声音克隆）授权确认：选完文件先弹授权确认，同意才写入设置
const showCloneConsent = ref(false)
const pendingRefAudio = ref('')

async function onPickRefAudio() {
  if (!guardPremium('参考音频（声音克隆）')) return
  try {
    const file = await systemService.pickFile([
      { name: '音频文件', extensions: ['wav', 'mp3', 'm4a', 'flac'] }
    ])
    if (!file) return
    pendingRefAudio.value = file
    showCloneConsent.value = true
  } catch {
    toast.error('选择文件失败')
  }
}

async function onCloneConsentConfirm(source: 'self' | 'other') {
  const file = pendingRefAudio.value
  pendingRefAudio.value = ''
  if (!file) return
  await settings.updateSetting('ttsRefAudioPath', file as AppSettings['ttsRefAudioPath'])
  toast.success('参考音频已选择')
  // 克隆操作审计日志（谁、什么时候、克隆哪个音频，本地保存）
  try {
    window.api.voice.logClone({
      action: 'settings-ref',
      voiceName: '设置页参考音频',
      refAudioPath: file,
      refAudioName: file.split(/[\\/]/).pop() || '',
      source
    })
  } catch { /* 日志失败不阻断 */ }
}

function onTestPort() {
  toast.info(`端口 ${settings.localServicePort} 已保存`)
}

async function onResetDefaults() {
  if (!window.confirm('确定恢复所有默认设置吗？此操作不可撤销。')) return
  await settings.setTheme('system')
  await settings.updateSetting('autoSave', true)
  await settings.updateSetting('autoSaveInterval', 5)
  await settings.updateSetting('launchAtLogin', false)
  await settings.updateSetting('rememberWindowState', true)
  await settings.updateSetting('defaultExportPath', '')
  await settings.updateSetting('cachePath', '')
  await settings.updateSetting('renderThreads', 'auto')
  await settings.updateSetting('hardwareAccel', true)
  await settings.updateSetting('keepTempFiles', false)
  await settings.updateSetting('llmApiKey', '')
  await settings.updateSetting('llmApiBase', 'https://api.siliconflow.cn/v1')
  await settings.updateSetting('llmModel', 'deepseek-ai/DeepSeek-V3')
  await settings.updateSetting('ttsEndpoint', 'http://localhost:8002')
  await settings.updateSetting('ttsRefAudioPath', '')
  await settings.updateSetting('ttsRefText', '')
  await settings.updateSetting('ttsLanguage', 'zh')
  await settings.updateSetting('ttsEngine', 'edge')
  await settings.updateSetting('edgeDefaultVoice', 'zh-CN-XiaoxiaoNeural')
  await settings.updateSetting('azureApiKey', '')
  await settings.updateSetting('azureRegion', 'eastasia')
  await settings.updateSetting('localServicePort', 7878)
  voiceStore.setEngine('omnivoice')
  toast.success('已恢复默认设置')
}

function onOpenGithub() {
  systemService.openExternal('https://github.com/weibiaoyi/SlideTalk')
}

function onOpenWebsite() {
  systemService.openExternal('https://ppt.itptg.com/')
}

// ============ 关于页信息复制 ============
const aboutItems = [
  { label: '作者', value: '魏彪毅' },
  { label: '邮箱', value: '18210493942@163.com' },
  { label: '微信', value: 'm743106215' },
  { label: '官网', value: 'https://ppt.itptg.com/' },
  { label: '技术栈', value: 'Vue 3 · Electron · Vite · TypeScript · Pinia' },
  { label: '许可', value: 'MIT' }
]

const copiedKey = ref('')
let copyTimer: ReturnType<typeof setTimeout> | null = null

function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text)
  }
  return new Promise((resolve, reject) => {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    ok ? resolve() : reject(new Error('copy failed'))
  })
}

async function onCopyItem(label: string, value: string) {
  try {
    await copyText(value)
    copiedKey.value = label
    toast.success(`已复制${label}`)
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copiedKey.value = '' }, 1500)
  } catch {
    toast.error('复制失败，请手动选择复制')
  }
}

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})

// ============ 后端服务状态 ============
const backendStatus = ref<{ running: boolean; url: string; error: string }>({ running: false, url: '', error: '' })
const backendLogPath = ref('')

async function refreshBackendStatus() {
  try {
    backendStatus.value = await window.api.backend.status()
    backendLogPath.value = await window.api.backend.logPath()
  } catch (e) {
    backendStatus.value = { running: false, url: '', error: '获取状态失败: ' + (e as Error).message }
  }
}

async function onOpenBackendLog() {
  try {
    await window.api.backend.openLog()
  } catch {
    toast.error('打开日志失败')
  }
}

async function onRestartBackend() {
  toast.info('正在重启后端服务...')
  try {
    const r = await window.api.backend.restart()
    if (r.success) {
      toast.success('后端服务已重启')
    } else {
      toast.error('重启失败: ' + (r.error || '未知错误'))
    }
    await refreshBackendStatus()
  } catch (e) {
    toast.error('重启失败: ' + (e as Error).message)
  }
}

// ============ 自动更新 ============
interface UpdateInfo {
  mode: 'dev' | 'portable' | 'installed'
  currentVersion: string
  downloadedVersion: string | null
  feedUrl: string
  downloadPageUrl: string
}
const updateInfo = ref<UpdateInfo | null>(null)
const updateChecking = ref(false)
const updateProgress = ref<null | { percent: number; transferred: number; total: number; bytesPerSecond: number }>(null)
const updateDownloadedVersion = ref<string | null>(null)
let unsubUpdate: (() => void) | null = null

const modeLabel = computed(() => {
  switch (updateInfo.value?.mode) {
    case 'dev': return '开发模式（更新已停用）'
    case 'portable': return '便携版 · 手动更新'
    default: return '自动更新'
  }
})

function formatBytes(n?: number): string {
  if (!n || n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v.toFixed(1)} ${units[i]}`
}

async function refreshUpdateInfo() {
  try {
    updateInfo.value = await window.api.updater.info()
    if (updateInfo.value?.downloadedVersion) updateDownloadedVersion.value = updateInfo.value.downloadedVersion
  } catch { /* ignore */ }
}

async function onCheckUpdate() {
  if (updateChecking.value) return
  updateChecking.value = true
  updateProgress.value = null
  try {
    const r = await window.api.updater.check() as { available: boolean; version?: string; error?: string }
    if (r.error) {
      toast.error('检查更新失败: ' + r.error)
    } else if (r.available) {
      if (updateInfo.value?.mode === 'portable') {
        toast.info(`发现新版本 v${r.version}，便携版需手动下载覆盖`)
        await window.api.system.openExternal(updateInfo.value.downloadPageUrl)
      } else {
        toast.info(`发现新版本 v${r.version}，已开始后台下载`)
      }
    } else {
      toast.success('当前已是最新版本')
    }
  } catch (e) {
    toast.error('检查更新失败: ' + (e as Error).message)
  } finally {
    updateChecking.value = false
  }
}

async function onInstallUpdate() {
  await window.api.updater.install()
}

onMounted(() => {
  refreshBackendStatus()
  refreshUpdateInfo()
  unsubUpdate = window.api.updater.onEvent((e) => {
    if (e.type === 'progress') {
      updateProgress.value = { percent: e.percent || 0, transferred: e.transferred || 0, total: e.total || 0, bytesPerSecond: e.bytesPerSecond || 0 }
    } else if (e.type === 'downloaded') {
      updateDownloadedVersion.value = e.version || null
      updateProgress.value = null
    } else if (e.type === 'error') {
      toast.error('更新出错: ' + (e.message || '未知错误'))
    }
  })
})

onUnmounted(() => {
  unsubUpdate?.()
})
</script>

<template>
  <div class="settings-view">
    <aside class="settings-nav">
      <h2>设置</h2>
      <ul>
        <li
          v-for="c in categories"
          :key="c.key"
          :class="{ active: activeCategory === c.key }"
          @click="activeCategory = c.key"
        >
          <component :is="c.icon" :size="15" />
          <span>{{ c.label }}</span>
        </li>
      </ul>
    </aside>

    <main class="settings-main">
      <!-- 通用 -->
      <section v-if="activeCategory === 'general'" class="category">
        <h3>通用设置</h3>

        <div class="form-block">
          <label class="block-label">主题</label>
          <div class="theme-cards">
            <div
              v-for="t in themeOptions"
              :key="t.mode"
              :class="['theme-card', { active: settings.theme === t.mode }]"
              @click="onSelectTheme(t.mode)"
            >
              <component :is="t.icon" :size="22" />
              <div class="theme-card__text">
                <div class="theme-card__name">{{ t.label }}</div>
                <div class="theme-card__desc">{{ t.desc }}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="form-row">
          <div class="form-row__label">
            <span>自动保存</span>
            <span class="hint">编辑时自动保存项目草稿</span>
          </div>
          <BaseSwitch
            :model-value="settings.autoSave"
            @update:model-value="(v: boolean) => settings.updateSetting('autoSave', v)"
          />
        </div>

        <div v-if="settings.autoSave" class="form-row">
          <div class="form-row__label">
            <span>自动保存间隔</span>
            <span class="hint">单位：秒（1-30）</span>
          </div>
          <div class="form-row__control">
            <BaseSlider
              :model-value="settings.autoSaveInterval"
              :min="1"
              :max="30"
              :step="1"
              unit="s"
              @update:model-value="onAutoSaveIntervalChange"
            />
          </div>
        </div>

        <div class="form-row">
          <div class="form-row__label">
            <span>开机启动</span>
            <span class="hint">系统登录时自动启动应用</span>
          </div>
          <BaseSwitch
            :model-value="settings.launchAtLogin"
            @update:model-value="(v: boolean) => settings.updateSetting('launchAtLogin', v)"
          />
        </div>

        <div class="form-row">
          <div class="form-row__label">
            <span>记住窗口状态</span>
            <span class="hint">下次启动恢复窗口位置和大小</span>
          </div>
          <BaseSwitch
            :model-value="settings.rememberWindowState"
            @update:model-value="(v: boolean) => settings.updateSetting('rememberWindowState', v)"
          />
        </div>
      </section>

      <!-- 存储 -->
      <section v-else-if="activeCategory === 'storage'" class="category">
        <h3>存储设置</h3>

        <div class="form-block">
          <label class="block-label">默认导出路径</label>
          <div class="path-input">
            <BaseInput :model-value="settings.defaultExportPath" placeholder="未设置" disabled />
            <BaseButton variant="default" size="md" @click="onPickDirectory('defaultExportPath')">
              <FolderOpen :size="14" />
              浏览
            </BaseButton>
          </div>
          <p class="block-hint">视频导出时默认保存到此目录，可在导出弹窗中临时修改</p>
        </div>

        <div class="form-block">
          <label class="block-label">缓存路径</label>
          <div class="path-input">
            <BaseInput :model-value="settings.cachePath" placeholder="未设置" disabled />
            <BaseButton variant="default" size="md" @click="onPickDirectory('cachePath')">
              <FolderOpen :size="14" />
              浏览
            </BaseButton>
            <BaseButton variant="ghost" size="md" @click="onOpenCacheFolder">
              打开
            </BaseButton>
          </div>
          <p class="block-hint">用于存放 PPT 解析临时文件、语音合成中间产物等</p>
        </div>
      </section>

      <!-- 合成 -->
      <section v-else-if="activeCategory === 'compose'" class="category">
        <h3>合成设置</h3>

        <div class="form-row">
          <div class="form-row__label">
            <span>渲染线程</span>
            <span class="hint">视频合成使用的 CPU 线程数</span>
          </div>
          <div class="form-row__control">
            <BaseSelect
              :model-value="String(settings.renderThreads)"
              :options="renderThreadOptions"
              size="md"
              @update:model-value="onRenderThreadsChange"
            />
          </div>
        </div>

        <div class="form-row">
          <div class="form-row__label">
            <span>硬件加速</span>
            <span class="hint">使用 GPU 加速视频合成（推荐）</span>
          </div>
          <BaseSwitch
            :model-value="settings.hardwareAccel"
            @update:model-value="(v: boolean) => settings.updateSetting('hardwareAccel', v)"
          />
        </div>

        <div class="form-row">
          <div class="form-row__label">
            <span>保留临时文件</span>
            <span class="hint">合成完成后保留中间帧和音频文件（调试用）</span>
          </div>
          <BaseSwitch
            :model-value="settings.keepTempFiles"
            @update:model-value="(v: boolean) => settings.updateSetting('keepTempFiles', v)"
          />
        </div>
      </section>

      <!-- 关于 -->
      <section v-else-if="activeCategory === 'about'" class="category">
        <h3>关于</h3>

        <div class="about-card">
          <div class="about-logo">
            <Monitor :size="36" />
          </div>
          <div class="about-info">
            <h4>转映</h4>
            <p class="version">v{{ updateInfo?.currentVersion || '1.0.0' }}</p>
            <p class="desc">将 PPT 自动转换为视频讲解，支持文案编辑、AI 改写、语音合成、字幕、背景音乐</p>
          </div>
        </div>

        <!-- 自动更新 -->
        <div class="form-block">
          <label class="block-label">
            <RefreshCw :size="13" />
            软件更新
          </label>
          <div class="update-card">
            <div class="update-row">
              <span class="update-mode">{{ modeLabel }}</span>
              <BaseButton variant="default" size="md" :disabled="updateChecking" @click="onCheckUpdate">
                <RefreshCw :size="14" :class="{ spinning: updateChecking }" />
                {{ updateChecking ? '检查中...' : '检查更新' }}
              </BaseButton>
            </div>
            <div v-if="updateProgress" class="update-progress">
              <div class="progress-bar">
                <div class="progress-fill" :style="{ width: (updateProgress.percent || 0) + '%' }"></div>
              </div>
              <p class="block-hint">
                {{ (updateProgress.percent || 0).toFixed(1) }}% · {{ formatBytes(updateProgress.transferred) }}/{{ formatBytes(updateProgress.total) }}
                · {{ formatBytes(updateProgress.bytesPerSecond) }}/s
              </p>
            </div>
            <div v-if="updateDownloadedVersion" class="update-ready">
              <span>新版本 v{{ updateDownloadedVersion }} 已就绪</span>
              <BaseButton variant="default" size="md" @click="onInstallUpdate">重启并安装</BaseButton>
            </div>
            <p class="block-hint">安装版支持后台下载、退出时自动安装；便携版需手动下载新版本覆盖</p>
          </div>
        </div>

        <div class="about-list">
          <div v-for="item in aboutItems" :key="item.label" class="about-item">
            <span class="about-label">{{ item.label }}</span>
            <span class="about-value">{{ item.value }}</span>
            <button class="copy-btn" :title="copiedKey === item.label ? '已复制' : '复制'" @click="onCopyItem(item.label, item.value)">
              <Check v-if="copiedKey === item.label" :size="12" />
              <Copy v-else :size="12" />
            </button>
          </div>
        </div>

        <div class="about-actions">
          <BaseButton variant="default" size="md" @click="onOpenWebsite">
            <ExternalLink :size="14" />
            访问官网
          </BaseButton>
          <BaseButton variant="default" size="md" @click="onOpenGithub">
            <ExternalLink :size="14" />
            访问 GitHub 仓库
          </BaseButton>
        </div>
      </section>

      <!-- 高级 -->
      <section v-else-if="activeCategory === 'advanced'" class="category">
        <h3>高级设置</h3>

        <!-- 后端服务状态 -->
        <div class="form-block backend-block">
          <label class="block-label">
            <Cpu :size="13" />
            后端服务（PPT 转视频引擎）
          </label>
          <div class="backend-card">
            <div class="backend-row">
              <span class="backend-dot" :class="{ running: backendStatus.running }"></span>
              <span class="backend-state">{{ backendStatus.running ? '运行中' : '已停止' }}</span>
              <span v-if="backendStatus.url" class="backend-url">{{ backendStatus.url }}</span>
            </div>
            <div v-if="backendStatus.error" class="backend-error">{{ backendStatus.error }}</div>
            <div class="backend-actions">
              <BaseButton variant="ghost" size="sm" @click="refreshBackendStatus">刷新</BaseButton>
              <BaseButton variant="default" size="sm" @click="onRestartBackend">重启服务</BaseButton>
              <BaseButton variant="ghost" size="sm" @click="onOpenBackendLog">打开日志</BaseButton>
            </div>
            <div v-if="backendLogPath" class="backend-logpath">日志位置：{{ backendLogPath }}</div>
          </div>
        </div>

        <!-- TTS 语音引擎切换 -->
        <div class="form-row">
          <div class="form-row__label">
            <span>TTS 语音引擎</span>
            <span class="hint">切换后重启生效（微软在线不再启动本地语音服务）</span>
          </div>
          <div class="form-row__control">
            <BaseSelect
              :model-value="settings.ttsEngine"
              :options="[
                { label: '微软在线语音（免费，无需 Key，需联网，默认）', value: 'edge' },
                { label: 'Azure 官方语音（需 API Key，每月 50 万字符免费）', value: 'azure' },
                { label: 'OmniVoice 本地引擎（支持声音克隆，需另装语音服务）', value: 'omnivoice' }
              ]"
              size="md"
              @update:model-value="onSelectTtsEngine"
            />
          </div>
        </div>

        <!-- OmniVoice 本地引擎配置 -->
        <template v-if="settings.ttsEngine === 'omnivoice'">
          <div class="form-block">
            <label class="block-label">
              <Network :size="13" />
              TTS 语音服务地址
            </label>
            <div class="path-input">
              <BaseInput
                :model-value="settings.ttsEndpoint"
                placeholder="http://localhost:8002"
                @update:model-value="(v: string) => settings.updateSetting('ttsEndpoint', v)"
              />
              <BaseButton variant="default" size="md" @click="onTestTts">测试连接</BaseButton>
            </div>
            <p class="block-hint">OmniVoice 语音合成服务地址，用于 PPT 讲解配音。请确保服务已启动；未安装可联系作者领取 OmniVoice 一键启动服务整合包，或前往官网下载</p>
          </div>

          <div class="form-block">
            <label class="block-label">参考音频（声音克隆，可选）</label>
            <div class="path-input">
              <BaseInput :model-value="settings.ttsRefAudioPath" placeholder="未设置（使用默认音色）" disabled />
              <BaseButton variant="default" size="md" @click="onPickRefAudio">
                <FolderOpen :size="14" />
                选择
              </BaseButton>
            </div>
            <p class="block-hint">上传一段参考音频可克隆声音特征，留空则使用默认音色</p>
          </div>

          <div class="form-block">
            <label class="block-label">参考音频文本（可选）</label>
            <BaseInput
              :model-value="settings.ttsRefText"
              placeholder="参考音频对应的文本内容"
              @update:model-value="(v: string) => settings.updateSetting('ttsRefText', v)"
            />
          </div>

          <div class="form-row">
            <div class="form-row__label">
              <span>语种</span>
              <span class="hint">语音合成的目标语言</span>
            </div>
            <div class="form-row__control">
              <BaseSelect
                :model-value="settings.ttsLanguage"
                :options="[
                  { label: '中文', value: 'zh' },
                  { label: '英文', value: 'en' },
                  { label: '日文', value: 'ja' },
                  { label: '韩文', value: 'ko' }
                ]"
                size="md"
                @update:model-value="(v: string) => settings.updateSetting('ttsLanguage', v)"
              />
            </div>
          </div>
        </template>

        <!-- 微软在线引擎配置（edge / azure） -->
        <template v-else>
          <div class="form-block">
            <label class="block-label">默认微软音色</label>
            <div class="path-input">
              <BaseSelect
                :model-value="settings.edgeDefaultVoice"
                :options="msVoiceOptions"
                size="md"
                @update:model-value="(v: string) => settings.updateSetting('edgeDefaultVoice', v)"
              />
              <BaseButton variant="default" size="md" @click="onTestTts">测试语音</BaseButton>
            </div>
            <p class="block-hint">编辑器音色下拉已同步增加微软在线音色；克隆音色在微软引擎下不可用</p>
          </div>

          <div v-if="settings.ttsEngine === 'azure'" class="form-block">
            <label class="block-label">
              <Key :size="13" />
              Azure API Key
            </label>
            <BaseInput
              :model-value="settings.azureApiKey"
              type="password"
              placeholder="Azure Speech 订阅 Key"
              @update:model-value="(v: string) => settings.updateSetting('azureApiKey', v)"
            />
          </div>

          <div v-if="settings.ttsEngine === 'azure'" class="form-block">
            <label class="block-label">Azure Region</label>
            <BaseInput
              :model-value="settings.azureRegion"
              placeholder="eastasia"
              @update:model-value="(v: string) => settings.updateSetting('azureRegion', v)"
            />
            <p class="block-hint">Azure 语音资源所在区域，如 eastasia / southeastasia / eastus</p>
          </div>
        </template>

        <!-- LLM 配置 -->
        <div class="form-block">
          <label class="block-label">
            <Key :size="13" />
            LLM API Key
          </label>
          <div class="path-input">
            <BaseInput
              :model-value="settings.llmApiKey"
              type="password"
              placeholder="sk-..."
              @update:model-value="(v: string) => settings.updateSetting('llmApiKey', v)"
            />
            <BaseButton variant="default" size="md" @click="onTestLlm">测试连接</BaseButton>
          </div>
          <p class="block-hint">用于 AI 文案改写、扩写、精简（OpenAI 兼容接口）</p>
        </div>

        <div class="form-block">
          <label class="block-label">LLM API Base</label>
          <BaseInput
            :model-value="settings.llmApiBase"
            placeholder="https://api.siliconflow.cn/v1"
            @update:model-value="(v: string) => settings.updateSetting('llmApiBase', v)"
          />
        </div>

        <div class="form-block">
          <label class="block-label">LLM 模型</label>
          <BaseInput
            :model-value="settings.llmModel"
            placeholder="deepseek-ai/DeepSeek-V3"
            @update:model-value="(v: string) => settings.updateSetting('llmModel', v)"
          />
        </div>

        <div class="danger-zone">
          <h4>危险操作</h4>
          <div class="danger-item">
            <div>
              <div class="danger-title">恢复默认设置</div>
              <div class="danger-desc">重置所有设置项为默认值，不会删除项目文件</div>
            </div>
            <BaseButton variant="danger" size="md" @click="onResetDefaults">
              <RotateCcw :size="14" />
              恢复默认
            </BaseButton>
          </div>
        </div>
      </section>
    </main>

    <!-- 声音克隆授权确认（选参考音频时强制弹出） -->
    <CloneConsentModal v-model="showCloneConsent" @confirm="onCloneConsentConfirm" />

    <!-- OmniVoice 测试连接失败引导（服务未启动时指引用户领取/下载一键整合包） -->
    <BaseModal v-model="showTtsServiceGuide" title="OmniVoice 语音服务未连接" :width="440">
      <div class="tts-guide">
        <p class="guide-lead">
          测试连接失败：本地未检测到 OmniVoice 语音服务（服务未启动，或地址与实际端口不一致）。
        </p>

        <div class="guide-section">
          <div class="guide-title">获取 OmniVoice 一键整合包</div>
          <div class="guide-item">
            <span>① 联系作者领取「OmniVoice 本地一键启动服务」整合包</span>
            <span class="guide-contact">
              <span>微信 m743106215</span>
              <button
                class="copy-btn"
                title="复制微信"
                @click="onCopyItem('微信', 'm743106215')"
              >
                <Check v-if="copiedKey === '微信'" :size="12" />
                <Copy v-else :size="12" />
              </button>
            </span>
          </div>
          <div class="guide-item">
            <span>② 或前往官网下载一键整合包：https://ppt.itptg.com/</span>
          </div>
        </div>

        <div class="guide-section">
          <div class="guide-title">启动方法</div>
          <p class="guide-item">
            解压后双击「启动语音服务.cmd」启动服务，等待窗口提示服务就绪后重新测试；
            上方「TTS 语音服务地址」需与启动包端口保持一致（默认 http://127.0.0.1:8080）。
          </p>
        </div>
      </div>
      <template #footer>
        <BaseButton variant="default" size="md" @click="onOpenWebsite">
          <ExternalLink :size="14" />
          前往官网下载
        </BaseButton>
        <BaseButton variant="primary" size="md" @click="showTtsServiceGuide = false">
          知道了
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.settings-view {
  display: flex;
  height: 100%;
  overflow: hidden;
}
.settings-nav {
  width: 180px;
  background: var(--bg-2);
  border-right: 1px solid var(--border);
  padding: 20px 0;
  flex-shrink: 0;
}
.settings-nav h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
  padding: 0 20px 16px;
}
.settings-nav ul { list-style: none; }
.settings-nav li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 20px;
  font-size: 13px;
  color: var(--text-2);
  cursor: pointer;
  transition: var(--transition);
  border-left: 2px solid transparent;
}
.settings-nav li:hover {
  background: var(--bg-3);
  color: var(--text-1);
}
.settings-nav li.active {
  background: var(--primary-bg);
  color: var(--primary);
  border-left-color: var(--primary);
}
.settings-main {
  flex: 1;
  overflow-y: auto;
  padding: 28px 36px 60px;
}
.category h3 {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 24px;
}
.form-block {
  margin-bottom: 24px;
}
.block-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  margin-bottom: 10px;
}
.block-hint {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 6px;
  line-height: 1.5;
}
.theme-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  max-width: 600px;
}
.theme-card {
  background: var(--bg-3);
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  cursor: pointer;
  transition: var(--transition);
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text-2);
}
.theme-card:hover {
  border-color: var(--primary-2);
  color: var(--text-1);
}
.theme-card.active {
  border-color: var(--primary);
  background: var(--primary-bg);
  color: var(--primary);
}
.theme-card__name {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 2px;
}
.theme-card__desc {
  font-size: 11px;
  color: var(--text-3);
}
.theme-card.active .theme-card__desc { color: var(--primary-2); }
.form-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-bottom: 1px solid var(--border);
  gap: 24px;
}
.form-row__label {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.form-row__label > span:first-child {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
}
.hint {
  font-size: 11px;
  color: var(--text-3);
}
.form-row__control {
  width: 240px;
  flex-shrink: 0;
}
.path-input {
  display: flex;
  gap: 8px;
  align-items: center;
}
.path-input :deep(.base-input) { flex: 1; }
.about-card {
  display: flex;
  gap: 16px;
  padding: 20px;
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 20px;
}
.about-logo {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  background: var(--primary-bg);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.about-info h4 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 4px;
}
.about-info .version {
  font-size: 12px;
  color: var(--primary);
  margin-bottom: 8px;
}
.about-info .desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.6;
}
.about-list {
  margin-bottom: 20px;
}
.about-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.about-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
}
.about-label {
  width: 80px;
  color: var(--text-3);
  flex-shrink: 0;
}
.about-value {
  color: var(--text-1);
  user-select: text;
}
.copy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-left: auto;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  flex-shrink: 0;
}
.copy-btn:hover {
  color: var(--text-1);
  background: var(--bg-4);
}
/* OmniVoice 测试连接失败引导弹窗 */
.tts-guide {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13px;
  color: var(--text-1);
}
.guide-lead {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}
.guide-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-3);
}
.guide-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-1);
}
.guide-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.6;
}
.guide-contact {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 18px;
}
.danger-zone {
  margin-top: 36px;
  padding: 16px 20px;
  border: 1px solid var(--danger);
  border-radius: var(--radius);
  background: rgba(239, 68, 68, 0.05);
}
.danger-zone h4 {
  font-size: 13px;
  font-weight: 600;
  color: var(--danger);
  margin-bottom: 12px;
}
.danger-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.danger-title {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
  margin-bottom: 3px;
}
.danger-desc {
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.5;
}
/* 后端服务状态卡片 */
.backend-block { margin-bottom: 28px; }
.backend-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px 16px;
}
.backend-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.backend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
  flex-shrink: 0;
}
.backend-dot.running {
  background: #22c55e;
  box-shadow: 0 0 6px rgba(34, 197, 94, 0.5);
}
.backend-state {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}
.backend-url {
  font-size: 11px;
  color: var(--text-3);
  margin-left: 8px;
}
.backend-error {
  font-size: 12px;
  color: var(--danger);
  background: rgba(239, 68, 68, 0.08);
  border-radius: 4px;
  padding: 6px 10px;
  margin-bottom: 8px;
  line-height: 1.5;
  word-break: break-all;
}
.backend-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.backend-logpath {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 8px;
  word-break: break-all;
  line-height: 1.4;
}
/* 自动更新卡片 */
.update-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px 16px;
}
.update-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.update-mode {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
}
.update-progress {
  margin-top: 12px;
}
.progress-bar {
  height: 6px;
  background: var(--bg-2);
  border-radius: 3px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--primary);
  border-radius: 3px;
  transition: width 0.3s ease;
}
.update-progress .block-hint {
  margin-top: 6px;
}
.update-ready {
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  font-size: 13px;
  color: var(--primary);
  font-weight: 500;
}
.update-card .block-hint {
  margin-top: 12px;
}
.spinning {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
