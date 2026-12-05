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
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { FolderOpen, ChevronDown, ChevronRight } from 'lucide-vue-next'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseSwitch from '@/components/common/BaseSwitch.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSlider from '@/components/common/BaseSlider.vue'
import AudioPlayer from '@/components/editor/AudioPlayer.vue'
import type { ExportOptions } from '@/types'
import { useSettingsStore } from '@/stores/settings'
import { useMusicStore } from '@/stores/music'
import { useLicenseStore } from '@/stores/license'
import { useToast } from '@/composables/useToast'
import { systemService, exportService } from '@/services'

const props = defineProps<{ modelValue: boolean; projectId: string; projectName: string }>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; confirm: [opts: ExportOptions] }>()

const settingsStore = useSettingsStore()
const musicStore = useMusicStore()
const license = useLicenseStore()
const toast = useToast()

const showAdvanced = ref(false)
// BGM 试听
const previewSrc = ref('')
// 动画保真导出环境（本机 PowerPoint + 后端脚本）
const animAvailable = ref(false)

// 进入时加载音乐库（用于 BGM 选择）+ 动画导出环境检测
onMounted(async () => {
  musicStore.load()
  try {
    const r = await exportService.checkPowerPoint()
    animAvailable.value = !!(r.powerPoint && r.script)
    if (!animAvailable.value) form.keepAnimation = false
  } catch {
    animAvailable.value = false
    form.keepAnimation = false
  }
})

const formatOptions = [
  { label: 'MP4（推荐）', value: 'mp4' },
  { label: 'MOV', value: 'mov' },
  { label: 'AVI', value: 'avi' }
]
const resolutionOptions = [
  { label: '720p', value: '720p' },
  { label: '1080p（推荐）', value: '1080p' },
  { label: '2K', value: '2k' },
  { label: '4K', value: '4k' },
  { label: '竖版 720p（抖音/视频号 9:16）', value: 'vertical-720p' },
  { label: '竖版 1080p（抖音/视频号 9:16）', value: 'vertical-1080p' }
]
const fpsOptions = [
  { label: '24 fps', value: 24 },
  { label: '30 fps（推荐）', value: 30 },
  { label: '60 fps', value: 60 }
]
const qualityOptions = [
  { label: '流畅', value: 'flow' },
  { label: '标准', value: 'standard' },
  { label: '高清（推荐）', value: 'high' },
  { label: '无损', value: 'lossless' }
]
const coverModeOptions = [
  { label: '使用首页', value: 'first' },
  { label: '自定义', value: 'custom' }
]
const audioChannelOptions = [
  { label: '单声道', value: 'mono' },
  { label: '立体声（推荐）', value: 'stereo' }
]

// BGM 选项：从音乐库加载用户导入的音乐
const bgmOptions = computed(() => [
  { label: '不使用背景音乐', value: '' },
  ...musicStore.list
    .filter((m) => m.filePath)
    .map((m) => ({ label: `${m.name} (${m.format.toUpperCase()})`, value: m.id }))
])

const form = reactive({
  format: 'mp4' as ExportOptions['format'],
  resolution: '1080p' as ExportOptions['resolution'],
  fps: 30 as ExportOptions['fps'],
  quality: 'high' as ExportOptions['quality'],
  outputPath: settingsStore.defaultExportPath || '',
  fileName: props.projectName + '-export',
  burnSubtitle: true,
  // SRT 字幕包：输出目录额外生成同名 .srt（剪映二次剪辑用）
  exportSrt: true,
  // AI 合成标识：导出画面右下角烧录「AI 合成语音」角标（默认开启，符合生成式 AI 内容标识要求）
  markAiAudio: true,
  // 动画保真导出（PowerPoint COM 渲染，保留 PPT 原生动画）。默认关闭：渲染显著更慢
  keepAnimation: false,
  coverMode: 'first' as ExportOptions['coverMode'],
  audioBitrate: 192,
  audioChannel: 'stereo' as ExportOptions['audioChannel'],
  // BGM 相关
  bgmEnabled: false,
  bgmMusicId: '',
  bgmVolume: 10  // 0-100，对应 ffmpeg volume=0.0-1.0
})

// 弹窗打开时，如果 outputPath 为空，自动尝试用系统选择过目录
const initForm = async () => {
  if (!form.outputPath) {
    // 未设置过输出路径，自动打开目录选择器
    const dir = await systemService.pickDirectory()
    if (dir) {
      form.outputPath = dir
      // 记住用户的选择，下次自动填充
      await settingsStore.updateSetting('defaultExportPath', dir)
    }
  }
}

const fileNameComputed = computed({
  get: () => form.fileName,
  set: (v: string) => { form.fileName = v }
})

const outputPathComputed = computed({
  get: () => form.outputPath,
  set: (v: string) => { form.outputPath = v }
})

async function pickOutputDir() {
  const dir = await systemService.pickDirectory()
  if (dir) {
    form.outputPath = dir
    // 记住用户的选择，下次自动填充
    await settingsStore.updateSetting('defaultExportPath', dir)
  }
}

function buildOptions(): ExportOptions {
  const opts: ExportOptions = {
    format: form.format,
    resolution: form.resolution,
    fps: form.fps,
    quality: form.quality,
    outputPath: form.outputPath,
    fileName: form.fileName || props.projectName,
    burnSubtitle: form.burnSubtitle,
    markAiAudio: form.markAiAudio,
    exportSrt: form.exportSrt,
    coverMode: form.coverMode,
    audioBitrate: form.audioBitrate,
    audioChannel: form.audioChannel
  }
  // 动画保真导出：环境可用且用户开启时才传
  if (form.keepAnimation && animAvailable.value) {
    opts.keepAnimation = true
  }
  // BGM 混音参数：启用且选择了音乐时才传递
  if (form.bgmEnabled && form.bgmMusicId) {
    const music = musicStore.getById(form.bgmMusicId)
    if (music?.filePath) {
      opts.bgmFilePath = music.filePath
      // 音量 0-100 转换为 0.0-1.0
      opts.bgmVolume = form.bgmVolume / 100
    }
  }
  return opts
}

function onConfirm() {
  if (!form.outputPath.trim()) {
    toast.warning('请先选择输出目录')
    return
  }
  if (!form.fileName.trim()) {
    form.fileName = props.projectName + '-export'
  }
  emit('confirm', buildOptions())
  emit('update:modelValue', false)
}

function onCancel() {
  emit('update:modelValue', false)
}

// 弹窗打开时，如果未设置过输出路径，自动弹出目录选择器
watch(() => props.modelValue, (v) => {
  if (v) {
    initForm()
  } else {
    // 关闭弹窗时停止 BGM 试听
    previewSrc.value = ''
  }
})

// 选中/切换 BGM 音乐 → 自动试听播放
watch(() => form.bgmMusicId, (id) => {
  if (!form.bgmEnabled || !id) {
    previewSrc.value = ''
    return
  }
  const music = musicStore.getById(id)
  previewSrc.value = music?.url || ''
})

// 关闭 BGM → 停止试听
watch(() => form.bgmEnabled, (v) => {
  if (!v) previewSrc.value = ''
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    title="导出视频"
    :width="560"
    :close-on-overlay="false"
    @update:model-value="(v: boolean) => emit('update:modelValue', v)"
  >
    <div class="export-form">
      <!-- 试用版提示：导出带水印 -->
      <div v-if="license.isTrial" class="trial-notice">
        试用版：导出视频将带水印。
        <button class="trial-link" @click="license.openModal()">立即激活 →</button>
      </div>
      <div class="form-section">
        <div class="section-title">基础参数</div>
        <div class="form-grid">
          <div class="form-item">
            <label>格式</label>
            <BaseSelect v-model="form.format" :options="formatOptions" size="sm" />
          </div>
          <div class="form-item">
            <label>分辨率</label>
            <BaseSelect v-model="form.resolution" :options="resolutionOptions" size="sm" />
          </div>
          <div class="form-item">
            <label>帧率</label>
            <BaseSelect
              :model-value="form.fps"
              :options="fpsOptions"
              size="sm"
              @update:model-value="(v: string | number) => form.fps = Number(v) as 24 | 30 | 60"
            />
          </div>
          <div class="form-item">
            <label>画质</label>
            <BaseSelect v-model="form.quality" :options="qualityOptions" size="sm" />
          </div>
        </div>
        <div class="form-item full">
          <label>输出路径</label>
          <div class="path-row">
            <BaseInput v-model="outputPathComputed" size="sm" placeholder="选择输出目录" />
            <BaseButton variant="default" size="sm" icon @click="pickOutputDir">
              <FolderOpen :size="14" />
            </BaseButton>
          </div>
        </div>
        <div class="form-item full">
          <label>文件名</label>
          <BaseInput v-model="fileNameComputed" size="sm" placeholder="输入文件名（不含扩展名）" />
        </div>
      </div>

      <div class="form-section">
        <button class="adv-toggle" @click="showAdvanced = !showAdvanced">
          <component :is="showAdvanced ? ChevronDown : ChevronRight" :size="14" />
          高级参数
        </button>
        <div v-if="showAdvanced" class="form-grid">
          <div class="form-item">
            <label>字幕烧录</label>
            <BaseSwitch v-model="form.burnSubtitle" />
          </div>
          <div class="form-item">
            <label>
              导出 SRT 字幕包
              <span class="hint">（输出目录额外生成同名 .srt，可用于剪映二次剪辑）</span>
            </label>
            <BaseSwitch v-model="form.exportSrt" />
          </div>
          <div class="form-item full">
            <label>
              AI 合成标识
              <span class="hint">（导出画面右下角标注「AI 合成语音」，符合生成式 AI 内容标识要求）</span>
            </label>
            <BaseSwitch v-model="form.markAiAudio" />
          </div>
          <div class="form-item">
            <label>封面</label>
            <BaseSelect v-model="form.coverMode" :options="coverModeOptions" size="sm" />
          </div>
          <div class="form-item">
            <label>音频码率（kbps）</label>
            <BaseInput
              :model-value="form.audioBitrate"
              type="number"
              size="sm"
              :min="64"
              :max="512"
              @update:model-value="(v: string) => form.audioBitrate = Number(v) || 0"
            />
          </div>
          <div class="form-item">
            <label>音频声道</label>
            <BaseSelect v-model="form.audioChannel" :options="audioChannelOptions" size="sm" />
          </div>
          <div class="form-item full">
            <label>保留 PPT 动画 <span class="hint">（需本机 PowerPoint，渲染耗时较长）</span></label>
            <BaseSwitch v-model="form.keepAnimation" :disabled="!animAvailable" />
            <span v-if="!animAvailable" class="hint">未检测到本机 PowerPoint 或导出组件缺失，将使用静态页面导出</span>
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="section-title">背景音乐</div>
        <div class="form-grid">
          <div class="form-item">
            <label>启用 BGM</label>
            <BaseSwitch v-model="form.bgmEnabled" />
          </div>
          <div class="form-item" :class="{ disabled: !form.bgmEnabled }">
            <label>音乐选择</label>
            <BaseSelect
              v-model="form.bgmMusicId"
              :options="bgmOptions"
              size="sm"
              :disabled="!form.bgmEnabled"
            />
          </div>
          <div class="form-item full" :class="{ disabled: !form.bgmEnabled }">
            <label>BGM 音量 <span class="hint">（人声固定 ×1.5）</span></label>
            <BaseSlider
              :model-value="form.bgmVolume"
              :min="0"
              :max="100"
              :step="5"
              unit="%"
              :disabled="!form.bgmEnabled"
              @update:model-value="(v: number) => form.bgmVolume = v"
            />
          </div>
          <div v-if="previewSrc" class="form-item full">
            <label>试听预览 <span class="hint">（音量随上方滑块实时变化）</span></label>
            <AudioPlayer :src="previewSrc" auto-play :volume="form.bgmVolume / 100" />
          </div>
        </div>
        <div v-if="form.bgmEnabled && musicStore.list.filter(m => m.filePath).length === 0" class="bgm-empty-hint">
          音乐库为空，请先到「音乐库」页面上传音乐
        </div>
      </div>
    </div>

    <template #footer>
      <BaseButton variant="ghost" size="md" @click="onCancel">取消</BaseButton>
      <BaseButton variant="primary" size="md" @click="onConfirm">开始导出</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.export-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.trial-notice {
  background: var(--primary-bg);
  border: 1px solid var(--primary);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 8px;
}
.trial-link {
  background: none;
  border: none;
  color: var(--primary-2);
  font-size: 12px;
  cursor: pointer;
  padding: 0;
  font-family: inherit;
}
.trial-link:hover { text-decoration: underline; }
.form-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.form-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-item.full { grid-column: 1 / -1; }
.form-item label {
  font-size: 12px;
  color: var(--text-2);
}
.path-row {
  display: flex;
  gap: 8px;
}
.adv-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--text-2);
  font-weight: 500;
  padding: 4px 0;
}
.adv-toggle:hover { color: var(--primary-2); }
.form-item.disabled {
  opacity: 0.5;
  pointer-events: none;
}
.hint {
  color: var(--text-3);
  font-weight: 400;
  font-size: 11px;
}
.bgm-empty-hint {
  font-size: 12px;
  color: var(--warning, #e6a23c);
  padding: 8px 12px;
  background: var(--warning-bg, rgba(230, 162, 60, 0.1));
  border-radius: var(--radius-sm);
}
</style>
