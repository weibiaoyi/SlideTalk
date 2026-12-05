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
import { Plus, Play, Pause, Pencil, Trash2, FolderOpen, ChevronDown, ChevronUp, Music as MusicIcon } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseSlider from '@/components/common/BaseSlider.vue'
import BaseSwitch from '@/components/common/BaseSwitch.vue'
import BaseTag from '@/components/common/BaseTag.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import AudioPlayer from '@/components/editor/AudioPlayer.vue'
import { useMusicStore } from '@/stores/music'
import { useToast } from '@/composables/useToast'
import { systemService, musicService } from '@/services'
import type { Music } from '@/types'

const musicStore = useMusicStore()
const toast = useToast()

// 进入音乐库页面时加载已保存的音乐列表
onMounted(() => {
  musicStore.load()
})

const currentPlayId = ref<string>('')
const bgmCollapsed = ref(false)
const showRename = ref(false)
const renameTarget = ref<Music | null>(null)
const renameValue = ref('')

const tabList = [
  { label: '系统音乐', value: 'builtin' as const },
  { label: '我的音乐', value: 'mine' as const }
]

const playModeOptions = [
  { label: '循环播放', value: 'loop' },
  { label: '单曲播放', value: 'once' },
  { label: '裁剪播放', value: 'trim' }
]

const musicSelectOptions = computed(() =>
  musicStore.list.map((m) => ({ label: m.name, value: m.id }))
)

const currentPlayMusic = computed(() =>
  currentPlayId.value ? musicStore.getById(currentPlayId.value) : null
)

function formatDuration(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function formatSize(bytes?: number): string {
  if (!bytes) return '-'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

function onTabChange(v: 'builtin' | 'mine') {
  musicStore.activeTab = v
}

async function onAddMusic() {
  try {
    const filePath = await systemService.pickFile([
      { name: '音频文件', extensions: ['mp3', 'wav', 'm4a', 'flac'] }
    ])
    if (!filePath) return
    toast.info('正在导入音频...')
    const result = await musicService.import(filePath)
    // 通过 audio 元素读取时长
    const duration = await new Promise<number>((resolve) => {
      const audio = new Audio()
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => {
        resolve(isFinite(audio.duration) ? Math.floor(audio.duration) : 0)
      }
      audio.onerror = () => resolve(0)
      audio.src = result.url
    })
    const newMusic: Music = {
      id: 'm' + Date.now(),
      name: result.name,
      duration,
      format: result.format as Music['format'],
      type: 'mine',
      url: result.url,
      filePath: result.filePath,
      size: result.size
    }
    musicStore.add(newMusic)
    musicStore.activeTab = 'mine'
    toast.success(`已导入：${result.name}`)
  } catch (e) {
    toast.error('导入失败：' + (e instanceof Error ? e.message : '未知错误'))
  }
}

function onPlay(m: Music) {
  currentPlayId.value = currentPlayId.value === m.id ? '' : m.id
}

function onRename(m: Music) {
  renameTarget.value = m
  renameValue.value = m.name
  showRename.value = true
}

function confirmRename() {
  if (!renameTarget.value) return
  const name = renameValue.value.trim()
  if (!name) {
    toast.warning('名称不能为空')
    return
  }
  musicStore.rename(renameTarget.value.id, name)
  toast.success('重命名成功')
  showRename.value = false
  renameTarget.value = null
}

function onDelete(m: Music) {
  if (!window.confirm(`确定删除「${m.name}」吗？`)) return
  if (currentPlayId.value === m.id) currentPlayId.value = ''
  musicStore.remove(m.id)
  toast.success('删除成功')
}

async function onOpenLocation(m: Music) {
  if (m.filePath) {
    // 提取目录路径（兼容 Windows 反斜杠和正斜杠）
    const dir = m.filePath.replace(/[\\/][^\\/]+$/, '')
    await window.api.system.openPath(dir)
  } else {
    toast.info('该音乐为内置资源，无法定位文件')
  }
}

function updateBgm<K extends keyof typeof musicStore.bgmConfig>(key: K, value: (typeof musicStore.bgmConfig)[K]) {
  musicStore.updateBgmConfig({ [key]: value } as Partial<typeof musicStore.bgmConfig>)
}
</script>

<template>
  <div class="music-view">
    <div class="page-header">
      <div>
        <h1>音乐库</h1>
        <p>管理背景音乐素材，配置全局 BGM</p>
      </div>
      <BaseButton variant="primary" size="md" @click="onAddMusic">
        <Plus :size="14" />
        添加音乐
      </BaseButton>
    </div>

    <div class="tab-bar">
      <button
        v-for="t in tabList"
        :key="t.value"
        :class="['tab-item', { active: musicStore.activeTab === t.value }]"
        @click="onTabChange(t.value)"
      >{{ t.label }}</button>
    </div>

    <div class="music-grid">
      <div v-for="m in musicStore.filteredList" :key="m.id" class="music-card">
        <div class="card-top">
          <div class="music-icon" :class="{ playing: currentPlayId === m.id }">
            <MusicIcon :size="18" />
          </div>
          <div class="music-meta">
            <div class="music-name" @click="onPlay(m)">{{ m.name }}</div>
            <div class="music-info">
              <BaseTag size="sm">{{ m.format.toUpperCase() }}</BaseTag>
              <span class="info-text">{{ formatDuration(m.duration) }}</span>
              <span class="info-text">{{ formatSize(m.size) }}</span>
            </div>
          </div>
        </div>
        <div class="card-actions">
          <BaseButton
            :variant="currentPlayId === m.id ? 'primary' : 'ghost'"
            size="sm"
            @click="onPlay(m)"
          >
            <Play v-if="currentPlayId !== m.id" :size="13" />
            <Pause v-else :size="13" />
            {{ currentPlayId === m.id ? '停止' : '播放' }}
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="onRename(m)">
            <Pencil :size="13" />
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="onOpenLocation(m)">
            <FolderOpen :size="13" />
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="onDelete(m)">
            <Trash2 :size="13" />
          </BaseButton>
        </div>
      </div>
    </div>

    <div v-if="musicStore.filteredList.length === 0" class="empty">
      <MusicIcon :size="40" />
      <p>暂无音乐，点击右上角添加</p>
    </div>

    <div class="bgm-panel" :class="{ collapsed: bgmCollapsed }">
      <div class="bgm-header" @click="bgmCollapsed = !bgmCollapsed">
        <span class="bgm-title">全局 BGM 配置</span>
        <ChevronUp v-if="!bgmCollapsed" :size="16" />
        <ChevronDown v-else :size="16" />
      </div>
      <div v-show="!bgmCollapsed" class="bgm-body">
        <div class="bgm-row">
          <label class="bgm-label">启用 BGM</label>
          <BaseSwitch
            :model-value="musicStore.bgmConfig.enabled"
            @update:model-value="(v: boolean) => updateBgm('enabled', v)"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">音乐选择</label>
          <BaseSelect
            :model-value="musicStore.bgmConfig.musicId"
            :options="musicSelectOptions"
            size="sm"
            @update:model-value="(v: string | number) => updateBgm('musicId', String(v))"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">音量</label>
          <BaseSlider
            :model-value="musicStore.bgmConfig.volume"
            :min="0"
            :max="100"
            :step="1"
            unit="%"
            @update:model-value="(v: number) => updateBgm('volume', v)"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">淡入时长</label>
          <BaseSlider
            :model-value="musicStore.bgmConfig.fadeIn"
            :min="0"
            :max="5"
            :step="0.5"
            unit="s"
            @update:model-value="(v: number) => updateBgm('fadeIn', v)"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">淡出时长</label>
          <BaseSlider
            :model-value="musicStore.bgmConfig.fadeOut"
            :min="0"
            :max="5"
            :step="0.5"
            unit="s"
            @update:model-value="(v: number) => updateBgm('fadeOut', v)"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">播放模式</label>
          <BaseSelect
            :model-value="musicStore.bgmConfig.playMode"
            :options="playModeOptions"
            size="sm"
            @update:model-value="(v: string | number) => updateBgm('playMode', String(v) as 'loop' | 'once' | 'trim')"
          />
        </div>
        <div class="bgm-row">
          <label class="bgm-label">人声降噪</label>
          <BaseSwitch
            :model-value="musicStore.bgmConfig.ducking"
            @update:model-value="(v: boolean) => updateBgm('ducking', v)"
          />
        </div>
        <div class="bgm-row" :class="{ disabled: !musicStore.bgmConfig.ducking }">
          <label class="bgm-label">降配音量</label>
          <BaseSlider
            :model-value="musicStore.bgmConfig.duckingVolume"
            :min="0"
            :max="100"
            :step="1"
            unit="%"
            :disabled="!musicStore.bgmConfig.ducking"
            @update:model-value="(v: number) => updateBgm('duckingVolume', v)"
          />
        </div>
      </div>
    </div>

    <div v-if="currentPlayMusic" class="preview-bar">
      <span class="preview-label">试听：{{ currentPlayMusic.name }}</span>
      <AudioPlayer :src="currentPlayMusic.url" auto-play />
      <BaseButton variant="ghost" size="sm" @click="currentPlayId = ''">关闭</BaseButton>
    </div>

    <BaseModal v-model="showRename" title="重命名音乐" :width="420">
      <div class="rename-form">
        <label>音乐名称</label>
        <BaseInput v-model="renameValue" placeholder="请输入音乐名称" />
      </div>
      <template #footer>
        <BaseButton variant="ghost" size="md" @click="showRename = false">取消</BaseButton>
        <BaseButton variant="primary" size="md" @click="confirmRename">确认</BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.music-view {
  padding: 24px 32px 24px;
  max-width: 1400px;
  margin: 0 auto;
  height: 100%;
  overflow-y: auto;
  padding-bottom: 220px;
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
.tab-bar {
  display: inline-flex;
  gap: 4px;
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  margin-bottom: 20px;
}
.tab-item {
  padding: 6px 16px;
  font-size: 12px;
  color: var(--text-3);
  border-radius: 4px;
  transition: var(--transition);
}
.tab-item:hover { color: var(--text-1); }
.tab-item.active {
  background: var(--primary);
  color: #fff;
}
.music-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
  margin-bottom: 24px;
}
.music-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: var(--transition);
}
.music-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.card-top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.music-icon {
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
  background: var(--primary-bg);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: var(--transition);
}
.music-icon.playing {
  background: var(--primary);
  color: #fff;
  animation: pulse 1.5s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.08); }
}
.music-meta { flex: 1; min-width: 0; }
.music-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 6px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music-name:hover { color: var(--primary); }
.music-info {
  display: flex;
  align-items: center;
  gap: 8px;
}
.info-text {
  font-size: 11px;
  color: var(--text-3);
}
.card-actions {
  display: flex;
  gap: 6px;
}
.card-actions :deep(.base-btn) {
  flex: 1;
}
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
.bgm-panel {
  position: fixed;
  bottom: 0;
  left: 180px;
  right: 0;
  background: var(--bg-2);
  border-top: 1px solid var(--border);
  z-index: 50;
}
.bgm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 32px;
  cursor: pointer;
  user-select: none;
  border-bottom: 1px solid var(--border);
}
.bgm-header:hover { background: var(--bg-3); }
.bgm-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}
.bgm-body {
  padding: 16px 32px 20px;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 14px 32px;
  max-width: 1100px;
}
.bgm-row {
  display: flex;
  align-items: center;
  gap: 16px;
}
.bgm-row.disabled { opacity: 0.5; }
.bgm-label {
  font-size: 12px;
  color: var(--text-2);
  width: 80px;
  flex-shrink: 0;
}
.bgm-row :deep(.base-slider),
.bgm-row :deep(.base-select) { flex: 1; }
.preview-bar {
  position: fixed;
  bottom: 140px;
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
.rename-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rename-form label {
  font-size: 12px;
  color: var(--text-2);
}
</style>
