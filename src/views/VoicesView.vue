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
import { Search, Heart, Play, Pause, Check, Star, Plus, Edit3, Trash2, Upload, FolderOpen } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTag from '@/components/common/BaseTag.vue'
import AudioPlayer from '@/components/editor/AudioPlayer.vue'
import CloneConsentModal from '@/components/voice/CloneConsentModal.vue'
import { useVoiceStore } from '@/stores/voice'
import { useLicenseStore } from '@/stores/license'
import { useToast } from '@/composables/useToast'
import type { Voice } from '@/types'

const voiceStore = useVoiceStore()
const license = useLicenseStore()
const toast = useToast()

/** 自定义音色（声音克隆）为付费功能：未激活时提示开通并展示联系方式 */
function guardCustomVoice(): boolean {
  if (license.isTrial) {
    toast.warning('自定义音色（声音克隆）为高级功能，激活后即可使用；联系方式见激活窗口')
    license.openModal()
    return false
  }
  return true
}

const previewSrc = ref('')
const previewVoiceName = ref('')
const previewVoiceId = ref('')

function stopPreview() {
  previewSrc.value = ''
  previewVoiceName.value = ''
  previewVoiceId.value = ''
}

// 编辑/添加模态框
const showModal = ref(false)
// 声音克隆授权确认弹窗（保存音色前强制弹出）
const showConsent = ref(false)
const editingId = ref<string | null>(null)
const form = ref({
  name: '',
  gender: 'female' as 'male' | 'female',
  language: 'zh' as 'zh' | 'en' | 'ja' | 'ko',
  scene: 'general' as 'news' | 'emotion' | 'service' | 'lecture' | 'general',
  description: '',
  refText: '',
  refAudioPath: '',
  refAudioName: ''
})
const importing = ref(false)

const typeTabs = [
  { label: '全部', value: 'all' },
  { label: '系统', value: 'system' },
  { label: '自定义', value: 'custom' }
] as const

const genderOptions = [
  { label: '全部性别', value: 'all' },
  { label: '男声', value: 'male' },
  { label: '女声', value: 'female' }
]
const languageOptions = [
  { label: '全部语言', value: 'all' },
  { label: '中文', value: 'zh' },
  { label: '英文', value: 'en' },
  { label: '日文', value: 'ja' }
]
const sceneOptions = [
  { label: '全部场景', value: 'all' },
  { label: '新闻', value: 'news' },
  { label: '情感', value: 'emotion' },
  { label: '服务', value: 'service' },
  { label: '讲解', value: 'lecture' },
  { label: '通用', value: 'general' }
]

const genderFormOptions = [
  { label: '女声', value: 'female' },
  { label: '男声', value: 'male' }
]
const languageFormOptions = [
  { label: '中文', value: 'zh' },
  { label: '英文', value: 'en' },
  { label: '日文', value: 'ja' },
  { label: '韩文', value: 'ko' }
]
const sceneFormOptions = [
  { label: '新闻', value: 'news' },
  { label: '情感', value: 'emotion' },
  { label: '服务', value: 'service' },
  { label: '讲解', value: 'lecture' },
  { label: '通用', value: 'general' }
]

const genderText = { male: '男声', female: '女声' }
const languageText = { zh: '中文', en: '英文', ja: '日文', ko: '韩文' }
const sceneText = { news: '新闻', emotion: '情感', service: '服务', lecture: '讲解', general: '通用' }
const typeText = { system: '系统', online: '在线', custom: '自定义' }

const keywordComputed = computed({
  get: () => voiceStore.filter.keyword,
  set: (v: string) => voiceStore.setFilter({ keyword: v })
})

const isEditing = computed(() => editingId.value !== null)

function onTypeTab(v: 'all' | 'system' | 'online' | 'custom') {
  voiceStore.setFilter({ type: v })
}

function onGenderChange(v: string | number) {
  voiceStore.setFilter({ gender: v as never })
}
function onLanguageChange(v: string | number) {
  voiceStore.setFilter({ language: v as never })
}
function onSceneChange(v: string | number) {
  voiceStore.setFilter({ scene: v as never })
}

async function preview(voice: Voice) {
  // 正在试听该音色时再次点击 → 停止
  if (previewVoiceId.value === voice.id) {
    stopPreview()
    return
  }
  let src = voice.sampleUrl || ''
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
  previewVoiceId.value = voice.id
  previewSrc.value = src
  previewVoiceName.value = voice.name
}

function onUse(id: string, name: string) {
  voiceStore.setDefault(id)
  toast.success(`已将「${name}」设为默认音色`)
}

function openAddModal() {
  if (!guardCustomVoice()) return
  editingId.value = null
  form.value = {
    name: '',
    gender: 'female',
    language: 'zh',
    scene: 'general',
    description: '',
    refText: '',
    refAudioPath: '',
    refAudioName: ''
  }
  showModal.value = true
}

function openEditModal(voice: Voice) {
  if (!guardCustomVoice()) return
  editingId.value = voice.id
  form.value = {
    name: voice.name,
    gender: voice.gender,
    language: voice.language,
    scene: voice.scene,
    description: voice.description,
    refText: voice.refText || '',
    refAudioPath: voice.refAudioPath || '',
    refAudioName: voice.refAudioPath ? voice.refAudioPath.split(/[\\/]/).pop() || '' : ''
  }
  showModal.value = true
}

function closeModal() {
  showModal.value = false
  editingId.value = null
}

async function onImportAudio() {
  importing.value = true
  try {
    const result = await window.api.voice.importAudio() as {
      filePath: string
      fileName: string
      size: number
      trimmed?: boolean
      originalDuration?: number
      finalDuration?: number
    } | null
    if (!result) {
      importing.value = false
      return
    }
    form.value.refAudioPath = result.filePath
    form.value.refAudioName = result.fileName
    if (result.trimmed) {
      toast.success(`已导入音频：${result.fileName}（原 ${result.originalDuration?.toFixed(1)}s 过长，已自动裁剪到 ${result.finalDuration?.toFixed(1)}s）`)
    } else if (result.finalDuration) {
      toast.success(`已导入音频：${result.fileName}（${result.finalDuration.toFixed(1)}s）`)
    } else {
      toast.success(`已导入音频：${result.fileName}`)
    }
  } catch (e) {
    toast.error('导入音频失败：' + (e instanceof Error ? e.message : '未知错误'))
  } finally {
    importing.value = false
  }
}

async function onSaveVoice() {
  if (!form.value.name.trim()) {
    toast.warning('请输入音色名称')
    return
  }
  if (!form.value.refAudioPath) {
    toast.warning('请上传参考音频')
    return
  }
  if (!form.value.refText.trim()) {
    toast.warning('请输入参考文本（该文本对应参考音频的内容）')
    return
  }
  // 克隆前强制授权确认（合规要求）：同意后才执行保存 + 写审计日志
  showConsent.value = true
}

async function onConsentConfirm(source: 'self' | 'other') {
  try {
    if (isEditing.value && editingId.value) {
      await voiceStore.update(editingId.value, {
        name: form.value.name,
        gender: form.value.gender,
        language: form.value.language,
        scene: form.value.scene,
        description: form.value.description,
        refText: form.value.refText,
        refAudioPath: form.value.refAudioPath,
        sampleUrl: form.value.refAudioPath  // 自定义音色的 sampleUrl 就是文件路径
      })
      toast.success('音色已更新')
      logClone('update', source)
    } else {
      const voice: Voice = {
        id: `v-${Date.now()}`,
        name: form.value.name,
        gender: form.value.gender,
        language: form.value.language,
        scene: form.value.scene,
        type: 'custom',
        description: form.value.description,
        refText: form.value.refText,
        refAudioPath: form.value.refAudioPath,
        sampleUrl: form.value.refAudioPath,
        favorite: false
      }
      await voiceStore.add(voice)
      toast.success('音色已添加')
      logClone('add', source)
    }
    closeModal()
  } catch (e) {
    toast.error('保存失败：' + (e instanceof Error ? e.message : '未知错误'))
  }
}

// 克隆操作审计日志（谁、什么时候、克隆哪个音色，本地保存）
function logClone(action: 'add' | 'update', source: 'self' | 'other') {
  try {
    window.api.voice.logClone({
      action,
      voiceName: form.value.name,
      refAudioPath: form.value.refAudioPath,
      refAudioName: form.value.refAudioName,
      source
    })
  } catch { /* 日志失败不阻断保存 */ }
}

async function onDelete(voice: Voice) {
  if (!confirm(`确认删除音色「${voice.name}」？此操作不可撤销。`)) return
  try {
    await voiceStore.remove(voice.id)
    toast.success('音色已删除')
  } catch (e) {
    toast.error('删除失败：' + (e instanceof Error ? e.message : '未知错误'))
  }
}

function onOpenFolder() {
  window.api.voice.openFolder()
}

onMounted(() => {
  voiceStore.load()
})
</script>

<template>
  <div class="voices-view">
    <div class="page-header">
      <div>
        <h1>音色库</h1>
        <p>管理 TTS 音色，支持上传参考音频进行声音克隆</p>
      </div>
      <div class="header-actions">
        <BaseButton variant="ghost" size="sm" @click="onOpenFolder">
          <FolderOpen :size="14" />
          打开目录
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="openAddModal">
          <Plus :size="14" />
          添加音色
        </BaseButton>
      </div>
    </div>

    <div class="filter-bar">
      <div class="type-tabs">
        <button
          v-for="t in typeTabs"
          :key="t.value"
          :class="['type-tab', { active: voiceStore.filter.type === t.value }]"
          @click="onTypeTab(t.value)"
        >{{ t.label }}</button>
      </div>
      <div class="filter-controls">
        <BaseSelect
          :model-value="voiceStore.filter.gender"
          :options="genderOptions"
          size="sm"
          @update:model-value="onGenderChange"
        />
        <BaseSelect
          :model-value="voiceStore.filter.language"
          :options="languageOptions"
          size="sm"
          @update:model-value="onLanguageChange"
        />
        <BaseSelect
          :model-value="voiceStore.filter.scene"
          :options="sceneOptions"
          size="sm"
          @update:model-value="onSceneChange"
        />
        <div class="search-box">
          <Search :size="14" />
          <BaseInput v-model="keywordComputed" size="sm" placeholder="搜索音色" />
        </div>
      </div>
    </div>

    <div class="voice-grid">
      <div v-for="voice in voiceStore.filtered" :key="voice.id" class="voice-card">
        <div class="card-header">
          <div class="voice-info">
            <span class="voice-name">{{ voice.name }}</span>
            <BaseTag type="primary" size="sm">{{ typeText[voice.type] }}</BaseTag>
          </div>
          <button
            :class="['fav-btn', { active: voice.favorite }]"
            title="收藏"
            @click="voiceStore.toggleFavorite(voice.id)"
          >
            <Heart v-if="!voice.favorite" :size="14" />
            <Star v-else :size="14" />
          </button>
        </div>
        <p class="voice-desc">{{ voice.description || '暂无描述' }}</p>
        <div class="card-tags">
          <BaseTag size="sm">{{ genderText[voice.gender] }}</BaseTag>
          <BaseTag size="sm">{{ languageText[voice.language] }}</BaseTag>
          <BaseTag size="sm">{{ sceneText[voice.scene] }}</BaseTag>
        </div>
        <div v-if="voice.refText" class="ref-text-box">
          <span class="ref-label">参考文本：</span>
          <span class="ref-content">{{ voice.refText }}</span>
        </div>
        <div class="card-actions">
          <BaseButton
            :variant="previewVoiceId === voice.id ? 'primary' : 'ghost'"
            size="sm"
            @click="preview(voice)"
          >
            <Play v-if="previewVoiceId !== voice.id" :size="13" />
            <Pause v-else :size="13" />
            {{ previewVoiceId === voice.id ? '停止' : '试听' }}
          </BaseButton>
          <BaseButton
            :variant="voiceStore.defaultVoiceId === voice.id ? 'primary' : 'default'"
            size="sm"
            @click="onUse(voice.id, voice.name)"
          >
            <Check v-if="voiceStore.defaultVoiceId === voice.id" :size="13" />
            {{ voiceStore.defaultVoiceId === voice.id ? '默认' : '使用' }}
          </BaseButton>
          <template v-if="voice.type === 'custom'">
            <BaseButton variant="ghost" size="sm" title="编辑" @click="openEditModal(voice)">
              <Edit3 :size="13" />
            </BaseButton>
            <BaseButton variant="ghost" size="sm" title="删除" @click="onDelete(voice)">
              <Trash2 :size="13" />
            </BaseButton>
          </template>
        </div>
      </div>
    </div>

    <div v-if="voiceStore.filtered.length === 0" class="empty">
      <p>没有匹配的音色</p>
      <BaseButton variant="primary" size="sm" @click="openAddModal">
        <Plus :size="14" />
        添加第一个音色
      </BaseButton>
    </div>

    <div v-if="previewSrc" class="preview-bar">
      <span class="preview-label">试听：{{ previewVoiceName }}</span>
      <AudioPlayer :src="previewSrc" auto-play />
      <BaseButton variant="ghost" size="sm" @click="stopPreview">关闭</BaseButton>
    </div>

    <!-- 添加/编辑模态框 -->
    <div v-if="showModal" class="modal-overlay" @click.self="closeModal">
      <div class="modal">
        <div class="modal-header">
          <h2>{{ isEditing ? '编辑音色' : '添加音色' }}</h2>
          <button class="close-btn" @click="closeModal">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label class="form-label">音色名称 *</label>
            <BaseInput v-model="form.name" placeholder="如：温柔女声" />
          </div>
          <div class="form-row-inline">
            <div class="form-row">
              <label class="form-label">性别</label>
              <BaseSelect :model-value="form.gender" :options="genderFormOptions" @update:model-value="(v: string | number) => form.gender = v as 'male' | 'female'" />
            </div>
            <div class="form-row">
              <label class="form-label">语言</label>
              <BaseSelect :model-value="form.language" :options="languageFormOptions" @update:model-value="(v: string | number) => form.language = v as never" />
            </div>
          </div>
          <div class="form-row">
            <label class="form-label">场景</label>
            <BaseSelect :model-value="form.scene" :options="sceneFormOptions" @update:model-value="(v: string | number) => form.scene = v as never" />
          </div>
          <div class="form-row">
            <label class="form-label">描述</label>
            <BaseInput v-model="form.description" placeholder="如：温柔女声，适合情感类内容" />
          </div>
          <div class="form-row">
            <label class="form-label">参考文本 *</label>
            <textarea
              v-model="form.refText"
              class="form-textarea"
              placeholder="参考音频对应的文字内容（OmniVoice 会据此克隆音色）"
              rows="3"
            ></textarea>
          </div>
          <div class="form-row">
            <label class="form-label">参考音频 *</label>
            <div class="audio-upload">
              <BaseButton variant="default" size="sm" :disabled="importing" @click="onImportAudio">
                <Upload :size="13" />
                {{ importing ? '导入中...' : '选择音频文件' }}
              </BaseButton>
              <span v-if="form.refAudioName" class="audio-name">{{ form.refAudioName }}</span>
              <span v-else class="audio-hint">支持 mp3 / wav / m4a / flac，超过 20 秒将自动裁剪到 15 秒</span>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <BaseButton variant="ghost" size="sm" @click="closeModal">取消</BaseButton>
          <BaseButton variant="primary" size="sm" @click="onSaveVoice">保存</BaseButton>
        </div>
      </div>
    </div>
    <!-- 声音克隆授权确认（合规强制流程） -->
    <CloneConsentModal v-model="showConsent" @confirm="onConsentConfirm" />
  </div>
</template>

<style scoped>
.voices-view {
  padding: 24px 32px;
  max-width: 1400px;
  margin: 0 auto;
  height: 100%;
  overflow-y: auto;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}
.page-header h1 {
  font-size: 22px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 6px;
}
.page-header p {
  font-size: 13px;
  color: var(--text-3);
}
.header-actions {
  display: flex;
  gap: 8px;
}
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 12px;
}
.type-tabs {
  display: flex;
  gap: 4px;
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
}
.type-tab {
  padding: 6px 14px;
  font-size: 12px;
  color: var(--text-3);
  border-radius: 4px;
  transition: var(--transition);
}
.type-tab:hover { color: var(--text-1); }
.type-tab.active {
  background: var(--primary);
  color: #fff;
}
.filter-controls {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.filter-controls :deep(.base-select) { width: auto; min-width: 110px; }
.search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 0 10px;
  color: var(--text-3);
}
.search-box :deep(.base-input) {
  background: none;
  border: none;
  padding: 6px 0;
  width: 140px;
}
.voice-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
  margin-bottom: 60px;
}
.voice-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: var(--transition);
}
.voice-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.voice-info {
  display: flex;
  align-items: center;
  gap: 8px;
}
.voice-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}
.fav-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-3);
  transition: var(--transition);
}
.fav-btn:hover { background: var(--bg-4); color: var(--warning); }
.fav-btn.active { color: var(--warning); }
.voice-desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
  min-height: 18px;
}
.card-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ref-text-box {
  background: var(--bg-2);
  border-radius: var(--radius-sm);
  padding: 6px 8px;
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.4;
}
.ref-label { color: var(--text-2); font-weight: 500; }
.card-actions {
  display: flex;
  gap: 6px;
  margin-top: auto;
  padding-top: 6px;
}
.card-actions :deep(.base-btn) { flex: 1; }
.card-actions :deep(.base-btn):last-child { flex: 0 0 auto; }
.empty {
  text-align: center;
  padding: 60px 0;
  color: var(--text-3);
  font-size: 13px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.preview-bar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  box-shadow: var(--shadow-lg);
  z-index: 100;
  min-width: 480px;
}
.preview-label {
  font-size: 12px;
  color: var(--text-2);
  flex-shrink: 0;
}
.preview-bar :deep(.audio-player) { flex: 1; }

/* 模态框 */
.modal-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 200;
}
.modal {
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  width: 520px;
  max-width: 90vw;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
}
.modal-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
}
.close-btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--text-3);
  font-size: 16px;
  transition: var(--transition);
}
.close-btn:hover { background: var(--bg-4); color: var(--text-1); }
.modal-body {
  padding: 20px;
  overflow-y: auto;
  flex: 1;
}
.form-row {
  margin-bottom: 14px;
}
.form-row-inline {
  display: flex;
  gap: 12px;
}
.form-row-inline .form-row { flex: 1; }
.form-label {
  display: block;
  font-size: 12px;
  color: var(--text-2);
  margin-bottom: 6px;
  font-weight: 500;
}
.form-textarea {
  width: 100%;
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  font-size: 13px;
  color: var(--text-1);
  font-family: inherit;
  resize: vertical;
  outline: none;
  transition: var(--transition);
}
.form-textarea:focus { border-color: var(--primary); }
.audio-upload {
  display: flex;
  align-items: center;
  gap: 10px;
}
.audio-name {
  font-size: 12px;
  color: var(--primary);
  font-weight: 500;
}
.audio-hint {
  font-size: 12px;
  color: var(--text-3);
}
.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--border);
}
</style>
