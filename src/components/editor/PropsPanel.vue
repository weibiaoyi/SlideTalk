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
import { ref, computed, onMounted } from 'vue'
import { Play, Pause, Check, Settings2 } from 'lucide-vue-next'
import BaseSlider from '@/components/common/BaseSlider.vue'
import BaseSwitch from '@/components/common/BaseSwitch.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import AudioPlayer from './AudioPlayer.vue'
import { useEditorStore } from '@/stores/editor'
import { useVoiceStore } from '@/stores/voice'
import { useToast } from '@/composables/useToast'

const editorStore = useEditorStore()
const voiceStore = useVoiceStore()
const toast = useToast()

// 进入编辑器时加载自定义音色（避免直接进编辑器时只显示系统音色）
onMounted(() => {
  voiceStore.load()
})

const activeTab = ref<'voice' | 'duration' | 'subtitle'>('voice')
const previewSrc = ref('')
const previewingVoiceId = ref('')

// 音色选项从 voice store 动态加载，首项为"请选择音色"占位
// 微软在线引擎下克隆音色（custom）不可用 → 禁选并标注
const voiceOptions = computed(() => [
  { label: '请选择音色', value: 'default' },
  ...voiceStore.list.map((v) => ({
    label: `${v.name} · ${v.gender === 'female' ? '女声' : '男声'} · ${v.description}`
      + (voiceStore.msEngine && v.type === 'custom' ? '（克隆音色需 OmniVoice 引擎）' : ''),
    value: v.id,
    disabled: voiceStore.msEngine && v.type === 'custom',
  }))
])

const transitionOptions = [
  { label: '无', value: 'none' },
  { label: '淡入淡出', value: 'fade' },
  { label: '左滑', value: 'slide-x' },
  { label: '上滑', value: 'slide-y' }
]

const transitionDurationOptions = [
  { label: '0.3s', value: 0.3 },
  { label: '0.5s', value: 0.5 },
  { label: '1.0s', value: 1 }
]

const slide = computed(() => editorStore.currentSlide)

const voiceId = computed({
  get: () => slide.value?.voiceConfig.voiceId ?? 'default',
  set: (v: string) => editorStore.updateVoiceConfig({ voiceId: v })
})

function updateVoice(patch: Partial<{ speed: number; pitch: number; volume: number }>) {
  editorStore.updateVoiceConfig(patch)
}

function applyToAll() {
  if (!slide.value) return
  editorStore.applyVoiceToAll(slide.value.voiceConfig)
}

async function previewVoice() {
  if (!slide.value) return
  const voiceId = slide.value.voiceConfig.voiceId
  // 正在试听当前音色时再次点击 → 停止
  if (previewingVoiceId.value === voiceId && previewSrc.value) {
    previewingVoiceId.value = ''
    previewSrc.value = ''
    return
  }
  const voice = voiceStore.list.find((v) => v.id === voiceId)
  if (!voice) {
    toast.warning('未找到该音色')
    return
  }
  if (!voice.sampleUrl) {
    toast.warning('该音色暂无试听样本')
    return
  }
  let src = voice.sampleUrl
  // 如果是本地文件绝对路径，转成 data URL（绕过 webSecurity）
  if (src && !src.startsWith('data:') && !src.startsWith('http') && !src.startsWith('./') && !src.startsWith('blob:')) {
    try {
      const result = await window.api.music.import(src)
      src = result.url
    } catch {
      toast.error('无法加载音频文件：' + src)
      return
    }
  }
  previewingVoiceId.value = voiceId
  previewSrc.value = src
}

function updateDuration(patch: Record<string, unknown>) {
  editorStore.updateDurationConfig(patch as never)
}

function onTransitionDurationChange(v: string | number) {
  editorStore.updateDurationConfig({ transitionDuration: Number(v) as 0.3 | 0.5 | 1 })
}

function updateSubtitle(patch: Record<string, unknown>) {
  editorStore.updateSubtitleConfig(patch as never)
}

function openGlobalStyle() {
  toast.info('全局字幕样式请在设置页配置')
}
</script>

<template>
  <div class="props-panel">
    <div class="tab-header">
      <button
        v-for="tab in (['voice', 'duration', 'subtitle'] as const)"
        :key="tab"
        :class="['tab-btn', { active: activeTab === tab }]"
        @click="activeTab = tab"
      >
        {{ tab === 'voice' ? '语音' : tab === 'duration' ? '时长' : '字幕' }}
      </button>
    </div>

    <div class="tab-body">
      <!-- 语音设置 -->
      <div v-if="activeTab === 'voice'" class="tab-content">
        <div class="form-row">
          <label class="form-label">音色</label>
          <BaseSelect v-model="voiceId" :options="voiceOptions" size="sm" />
        </div>
        <p v-if="voiceStore.msEngine" class="engine-hint">
          当前为微软在线语音引擎（{{ voiceStore.engine === 'azure' ? 'Azure 官方' : '免费在线' }}），克隆音色不可用
        </p>
        <div class="form-row">
          <label class="form-label">试听</label>
          <div class="preview-row">
            <BaseButton variant="ghost" size="sm" @click="previewVoice">
              <Play v-if="!previewSrc" :size="14" />
              <Pause v-else :size="14" />
              {{ previewSrc ? '停止试听' : '试听音色' }}
            </BaseButton>
            <AudioPlayer v-if="previewSrc" :src="previewSrc" auto-play />
          </div>
        </div>
        <div class="form-row">
          <label class="form-label">语速 <span class="hint">（0.5-2.0）</span></label>
          <BaseSlider
            :model-value="slide?.voiceConfig.speed ?? 1"
            :min="0.5"
            :max="2"
            :step="0.1"
            unit="x"
            @update:model-value="(v: number) => updateVoice({ speed: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">语调 <span class="hint">（-10 ~ +10）</span></label>
          <BaseSlider
            :model-value="slide?.voiceConfig.pitch ?? 0"
            :min="-10"
            :max="10"
            :step="1"
            @update:model-value="(v: number) => updateVoice({ pitch: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">音量</label>
          <BaseSlider
            :model-value="slide?.voiceConfig.volume ?? 80"
            :min="0"
            :max="100"
            :step="1"
            unit="%"
            @update:model-value="(v: number) => updateVoice({ volume: v })"
          />
        </div>
        <div class="form-action">
          <BaseButton variant="ghost" size="sm" @click="applyToAll">
            <Check :size="14" />
            应用到全部页面
          </BaseButton>
        </div>
      </div>

      <!-- 时长设置 -->
      <div v-else-if="activeTab === 'duration'" class="tab-content">
        <div class="form-row">
          <label class="form-label">时长模式</label>
          <div class="mode-switch">
            <button
              :class="['mode-btn', { active: slide?.durationConfig.mode === 'auto' }]"
              @click="updateDuration({ mode: 'auto' })"
            >自动</button>
            <button
              :class="['mode-btn', { active: slide?.durationConfig.mode === 'manual' }]"
              @click="updateDuration({ mode: 'manual' })"
            >手动</button>
          </div>
        </div>
        <div v-if="slide?.durationConfig.mode === 'manual'" class="form-row">
          <label class="form-label">手动秒数</label>
          <input
            type="number"
            class="num-input"
            :value="slide?.durationConfig.manualSeconds ?? 10"
            min="1"
            max="600"
            @input="(e) => updateDuration({ manualSeconds: Number((e.target as HTMLInputElement).value) })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">片头留白</label>
          <BaseSlider
            :model-value="slide?.durationConfig.leadIn ?? 0"
            :min="0"
            :max="3"
            :step="0.1"
            unit="s"
            @update:model-value="(v: number) => updateDuration({ leadIn: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">片尾留白</label>
          <BaseSlider
            :model-value="slide?.durationConfig.leadOut ?? 0"
            :min="0"
            :max="3"
            :step="0.1"
            unit="s"
            @update:model-value="(v: number) => updateDuration({ leadOut: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">转场效果</label>
          <BaseSelect
            :model-value="slide?.durationConfig.transition ?? 'none'"
            :options="transitionOptions"
            size="sm"
            @update:model-value="(v: string | number) => updateDuration({ transition: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">转场时长</label>
          <BaseSelect
            :model-value="slide?.durationConfig.transitionDuration ?? 0.5"
            :options="transitionDurationOptions"
            size="sm"
            @update:model-value="onTransitionDurationChange"
          />
        </div>
      </div>

      <!-- 字幕设置 -->
      <div v-else class="tab-content">
        <div class="form-row">
          <label class="form-label">启用字幕</label>
          <BaseSwitch
            :model-value="slide?.subtitleConfig.enabled ?? false"
            @update:model-value="(v: boolean) => updateSubtitle({ enabled: v })"
          />
        </div>
        <div class="form-row">
          <label class="form-label">字幕内容</label>
          <textarea
            class="subtitle-textarea"
            :value="slide?.subtitleConfig.content ?? ''"
            placeholder="默认同步讲解文案"
            @input="(e) => updateSubtitle({ content: (e.target as HTMLTextAreaElement).value })"
          />
        </div>
        <div class="form-action">
          <BaseButton variant="ghost" size="sm" @click="openGlobalStyle">
            <Settings2 :size="14" />
            全局字幕样式
          </BaseButton>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.props-panel {
  width: 320px;
  background: var(--bg-2);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.tab-header {
  display: flex;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
.tab-btn {
  flex: 1;
  padding: 12px 0;
  font-size: 13px;
  color: var(--text-3);
  border-bottom: 2px solid transparent;
  transition: var(--transition);
}
.tab-btn:hover { color: var(--text-2); }
.tab-btn.active {
  color: var(--primary-2);
  border-bottom-color: var(--primary);
}
.tab-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
}
.tab-content {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.form-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.form-label {
  font-size: 12px;
  color: var(--text-2);
  font-weight: 500;
}
.form-label .hint {
  color: var(--text-3);
  font-weight: 400;
  font-size: 11px;
}
.engine-hint {
  margin: -2px 0 4px;
  font-size: 11px;
  color: var(--text-3);
}
.preview-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.form-action {
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.mode-switch {
  display: flex;
  gap: 6px;
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
}
.mode-btn {
  flex: 1;
  padding: 6px 0;
  font-size: 12px;
  color: var(--text-3);
  border-radius: 4px;
  transition: var(--transition);
}
.mode-btn.active {
  background: var(--primary);
  color: #fff;
}
.num-input {
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  color: var(--text-1);
  font-size: 13px;
  outline: none;
  font-family: inherit;
}
.num-input:focus { border-color: var(--primary); }
.subtitle-textarea {
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
  color: var(--text-1);
  font-size: 13px;
  outline: none;
  font-family: inherit;
  min-height: 80px;
  resize: vertical;
  line-height: 1.5;
  width: 100%;
}
.subtitle-textarea:focus { border-color: var(--primary); }
.subtitle-textarea::placeholder { color: var(--text-3); }
</style>
