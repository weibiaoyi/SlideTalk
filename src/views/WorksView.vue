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
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { Clapperboard, FolderOpen, Trash2, Play, Film, Plus } from 'lucide-vue-next'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseSwitch from '@/components/common/BaseSwitch.vue'
import BaseTag from '@/components/common/BaseTag.vue'
import type { WorkRecord } from '@/types'
import { worksService } from '@/services'
import { useToast } from '@/composables/useToast'

const router = useRouter()
const toast = useToast()

const loading = ref(true)
const works = ref<WorkRecord[]>([])
// 缩略图加载失败（404/损坏）时回退占位图标
const thumbFailed = ref<Record<string, boolean>>({})

// 播放弹窗
const playTarget = ref<WorkRecord | null>(null)
// 删除弹窗
const deleteTarget = ref<WorkRecord | null>(null)
const deleteFileToo = ref(false)

onMounted(async () => {
  try {
    works.value = await worksService.list()
  } catch (e) {
    toast.error('加载作品列表失败：' + (e instanceof Error ? e.message : String(e)))
  } finally {
    loading.value = false
  }
})

function thumbUrl(w: WorkRecord): string {
  return `works://thumb/${w.id}`
}

function playUrl(w: WorkRecord): string {
  return `works://video/${w.id}`
}

function openPlay(w: WorkRecord) {
  if (!w.exists) {
    toast.warning('视频文件不存在，可能已被移动或删除')
    return
  }
  playTarget.value = w
}

async function reveal(w: WorkRecord) {
  const r = await worksService.reveal(w.id)
  if (!r.success) toast.warning(r.error || '打开失败')
}

function startDelete(w: WorkRecord) {
  deleteTarget.value = w
  deleteFileToo.value = false
}

async function confirmDelete() {
  if (!deleteTarget.value) return
  const r = await worksService.delete(deleteTarget.value.id, deleteFileToo.value)
  if (r.success) {
    works.value = works.value.filter((w) => w.id !== deleteTarget.value!.id)
    toast.success(deleteFileToo.value ? '已删除作品（视频文件已移入回收站）' : '已删除作品记录')
  } else {
    toast.error('删除失败：' + (r.error || '未知错误'))
  }
  deleteTarget.value = null
}

function formatSize(bytes: number): string {
  if (!bytes) return '-'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

function formatDuration(s: number): string {
  if (!s) return '-'
  const m = Math.floor(s / 60)
  const sec = Math.round(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <div class="works-wrap">
    <div class="works-header">
      <div>
        <h1>我的作品</h1>
        <p>导出的视频会自动保存在这里，随时回看播放</p>
      </div>
      <BaseButton variant="primary" @click="router.push('/')">
        <Plus :size="14" />
        去创作
      </BaseButton>
    </div>

    <!-- 空状态 -->
    <div v-if="!loading && works.length === 0" class="empty-state">
      <Clapperboard :size="64" color="var(--border-2)" />
      <h3>还没有作品</h3>
      <p>在编辑器中导出视频后，会自动出现在这里</p>
      <BaseButton variant="primary" size="lg" @click="router.push('/')">
        <Plus :size="16" />
        新建项目
      </BaseButton>
    </div>

    <!-- 作品网格 -->
    <div v-else class="works-grid">
      <div
        v-for="w in works"
        :key="w.id"
        class="work-card"
        :class="{ missing: !w.exists }"
        @click="openPlay(w)"
      >
        <div class="work-cover">
          <img
            v-if="w.thumbPath && !thumbFailed[w.id]"
            :src="thumbUrl(w)"
            class="cover-img"
            :alt="w.fileName"
            @error="thumbFailed[w.id] = true"
          />
          <Film v-if="!w.thumbPath || thumbFailed[w.id]" :size="32" color="rgba(255,255,255,0.4)" class="cover-placeholder" />
          <!-- 时长徽标 -->
          <span v-if="w.duration" class="duration-badge">{{ formatDuration(w.duration) }}</span>
          <!-- 文件丢失标记 -->
          <BaseTag v-if="!w.exists" type="danger" size="sm" class="missing-tag">文件已不存在</BaseTag>
          <!-- 播放按钮 -->
          <div v-if="w.exists" class="play-overlay">
            <div class="play-btn">
              <Play :size="22" fill="currentColor" />
            </div>
          </div>
          <!-- 悬停操作 -->
          <div class="work-card-actions" @click.stop>
            <button class="action-btn" title="打开所在文件夹" @click="reveal(w)">
              <FolderOpen :size="13" />
            </button>
            <button class="action-btn danger" title="删除" @click="startDelete(w)">
              <Trash2 :size="13" />
            </button>
          </div>
        </div>
        <div class="work-info">
          <div class="work-name" :title="w.fileName">{{ w.fileName }}</div>
          <div class="work-meta">
            <span class="meta-project" :title="w.projectName">{{ w.projectName || '未知项目' }}</span>
            <span>{{ w.resolution }} · {{ formatSize(w.fileSize) }}</span>
          </div>
          <div class="work-meta time">{{ formatDate(w.exportedAt) }}</div>
        </div>
      </div>
    </div>

    <!-- 播放弹窗 -->
    <BaseModal
      :model-value="!!playTarget"
      :title="playTarget?.fileName || '播放'"
      :width="860"
      @update:model-value="(v: boolean) => !v && (playTarget = null)"
    >
      <video
        v-if="playTarget"
        :key="playTarget.id"
        class="work-video"
        :src="playUrl(playTarget)"
        controls
        autoplay
      ></video>
      <template #footer>
        <BaseButton variant="ghost" @click="playTarget && reveal(playTarget)">
          <FolderOpen :size="14" />
          打开所在文件夹
        </BaseButton>
        <BaseButton variant="primary" @click="playTarget = null">关闭</BaseButton>
      </template>
    </BaseModal>

    <!-- 删除确认弹窗 -->
    <BaseModal
      :model-value="!!deleteTarget"
      title="确认删除"
      :width="420"
      @update:model-value="(v: boolean) => !v && (deleteTarget = null)"
    >
      <div class="delete-content">
        <p>确定要删除作品「<strong>{{ deleteTarget?.fileName }}</strong>」吗？</p>
        <div class="delete-file-toggle">
          <BaseSwitch :model-value="deleteFileToo" @update:model-value="(v: boolean) => (deleteFileToo = v)" />
          <span>同时删除视频文件（移入回收站）</span>
        </div>
        <p class="delete-warning">
          {{ deleteFileToo ? '视频文件将移入系统回收站，可在回收站恢复。' : '仅删除列表记录，视频文件保留在原目录。' }}
        </p>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="deleteTarget = null">取消</BaseButton>
        <BaseButton variant="danger" @click="confirmDelete">
          <Trash2 :size="14" />
          删除
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.works-wrap {
  padding: 24px 32px;
  max-width: 1400px;
  margin: 0 auto;
  height: 100%;
  overflow-y: auto;
}
.works-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
}
.works-header h1 {
  font-size: 24px;
  font-weight: 600;
  margin-bottom: 6px;
  color: var(--text-1);
}
.works-header p {
  color: var(--text-3);
  font-size: 13px;
}

.works-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
  padding-bottom: 24px;
}

.work-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  cursor: pointer;
  transition: var(--transition);
}
.work-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.work-card.missing {
  cursor: default;
  opacity: 0.75;
}
.work-card.missing:hover {
  border-color: var(--border);
  transform: none;
  box-shadow: none;
}

.work-cover {
  width: 100%;
  aspect-ratio: 16/9;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  background: var(--bg-2);
}
.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cover-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.duration-badge {
  position: absolute;
  bottom: 8px;
  right: 8px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
}
.missing-tag {
  position: absolute;
  top: 8px;
  right: 8px;
}
.play-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.25);
  opacity: 0;
  transition: opacity 0.2s;
}
.work-card:hover .play-overlay { opacity: 1; }
.play-btn {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  color: var(--primary, #3B82F6);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.35);
}
.work-card-actions {
  position: absolute;
  top: 8px;
  left: 8px;
  display: none;
  gap: 4px;
}
.work-card:hover .work-card-actions { display: flex; }
.action-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  color: #fff;
  border: none;
  cursor: pointer;
  transition: background 0.15s;
}
.action-btn:hover { background: rgba(0, 0, 0, 0.8); }
.action-btn.danger:hover { background: var(--danger); }

.work-info { padding: 12px 14px; }
.work-name {
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
}
.work-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-3);
  font-size: 11px;
  margin-bottom: 2px;
}
.work-meta.time { justify-content: flex-start; }
.meta-project {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.work-video {
  width: 100%;
  max-height: 62vh;
  background: #000;
  border-radius: var(--radius-sm);
  display: block;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: var(--text-3);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.empty-state h3 {
  color: var(--text-2);
  font-size: 16px;
}
.empty-state p {
  font-size: 13px;
  margin-bottom: 8px;
}

.delete-content p { margin-bottom: 8px; color: var(--text-1); font-size: 13px; }
.delete-content strong { color: var(--primary-2); }
.delete-file-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text-2);
  margin-bottom: 8px;
}
.delete-warning { color: var(--text-3); font-size: 12px; }
</style>
