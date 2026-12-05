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
import { computed } from 'vue'
import { Pencil, FolderOpen, Trash2, FileText } from 'lucide-vue-next'
import type { Project } from '@/types'
import BaseTag from '@/components/common/BaseTag.vue'

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ open: []; rename: []; remove: []; openFolder: [] }>()

const statusTag = computed(() => {
  switch (props.project.status) {
    case 'exported': return { type: 'success' as const, label: '已导出' }
    case 'synthesizing': return { type: 'primary' as const, label: '合成中' }
    case 'failed': return { type: 'danger' as const, label: '失败' }
    default: return { type: 'warning' as const, label: '未导出' }
  }
})

// 判断 cover 是否为图片（data URL / http / file 路径）
const isImageCover = computed(() => {
  const c = props.project.cover
  if (!c) return false
  return c.startsWith('data:') || c.startsWith('http') || c.startsWith('file://') || c.startsWith('/')
})

// 非图片时用色块占位
const coverColor = computed(() => props.project.cover || '#3B3B45')

const timeText = computed(() => {
  const diff = Date.now() - props.project.updatedAt
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < hour) return `${Math.max(1, Math.floor(diff / minute))} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`
  return new Date(props.project.updatedAt).toLocaleDateString('zh-CN')
})
</script>

<template>
  <div class="proj-card" @click="emit('open')">
    <div class="proj-cover" :style="isImageCover ? {} : { background: `linear-gradient(135deg, ${coverColor}, ${coverColor}99)` }">
      <img v-if="isImageCover" :src="project.cover" class="cover-img" alt="封面" />
      <FileText v-else :size="32" color="rgba(255,255,255,0.4)" />
      <BaseTag :type="statusTag.type" size="sm" class="proj-status">{{ statusTag.label }}</BaseTag>
      <div class="proj-card-actions" @click.stop>
        <button class="action-btn" title="重命名" @click="emit('rename')">
          <Pencil :size="13" />
        </button>
        <button class="action-btn" title="打开位置" @click="emit('openFolder')">
          <FolderOpen :size="13" />
        </button>
        <button class="action-btn danger" title="删除" @click="emit('remove')">
          <Trash2 :size="13" />
        </button>
      </div>
    </div>
    <div class="proj-info">
      <div class="proj-name" :title="project.name">{{ project.name }}</div>
      <div class="proj-meta">
        <span>{{ project.slideCount }} 页</span>
        <span>{{ timeText }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.proj-card {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  cursor: pointer;
  transition: var(--transition);
  position: relative;
}
.proj-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.proj-cover {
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
  object-position: center top;
  display: block;
}
.proj-status {
  position: absolute;
  top: 8px;
  right: 8px;
}
.proj-card-actions {
  position: absolute;
  top: 8px;
  left: 8px;
  display: none;
  gap: 4px;
}
.proj-card:hover .proj-card-actions { display: flex; }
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
.proj-info { padding: 12px 14px; }
.proj-name {
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
}
.proj-meta {
  display: flex;
  justify-content: space-between;
  color: var(--text-3);
  font-size: 11px;
}
</style>
