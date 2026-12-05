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
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, FolderOpen, Search, Grid2x2, List, FileText, Pencil, Trash2, AlertTriangle, ExternalLink } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import ProjectCard from '@/components/home/ProjectCard.vue'
import NewProjectModal from '@/components/home/NewProjectModal.vue'
import { useProjectStore } from '@/stores/project'
import { useToast } from '@/composables/useToast'

const router = useRouter()
const projectStore = useProjectStore()
const toast = useToast()

const showNewProject = ref(false)
const newProjModal = ref<InstanceType<typeof NewProjectModal> | null>(null)
const renameTarget = ref<{ id: string; name: string } | null>(null)
const renameValue = ref('')
const deleteTarget = ref<{ id: string; name: string } | null>(null)

// ---- 拖拽 PPT 导入 ----
const SUPPORTED_EXTS = ['.ppt', '.pptx', '.pdf']
const dragDepth = ref(0)

function isFileDrag(e: DragEvent): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
}

function onDragEnter(e: DragEvent) {
  if (!isFileDrag(e)) return
  e.preventDefault()
  dragDepth.value++
}

function onDragOver(e: DragEvent) {
  if (!isFileDrag(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}

function onDragLeave() {
  if (dragDepth.value > 0) dragDepth.value--
}

function onDrop(e: DragEvent) {
  if (!isFileDrag(e)) return
  e.preventDefault()
  dragDepth.value = 0
  const file = e.dataTransfer?.files?.[0]
  if (!file) return
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!SUPPORTED_EXTS.includes(ext)) {
    toast.error('仅支持拖入 .ppt / .pptx / .pdf 文件')
    return
  }
  const path = window.api.system.getPathForFile(file)
  window.api.debug.log(`[home] 拖拽导入文件: ${path}`)
  newProjModal.value?.startWithFile(path)
}

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const sortOptions = [
  { label: '修改时间', value: 'updatedAt' },
  { label: '创建时间', value: 'createdAt' },
  { label: '名称', value: 'name' }
]

// 判断 cover 是否为图片（data URL / http / file 路径）
function isImageCover(cover: string | undefined): boolean {
  if (!cover) return false
  return cover.startsWith('data:') || cover.startsWith('http') || cover.startsWith('file://') || cover.startsWith('/')
}

// ---- Office / WPS / LibreOffice 环境检测提示 ----
const pptEngineMissing = ref(false)

async function checkPptEngines() {
  try {
    const r = await window.api.system.checkPptEngines()
    pptEngineMissing.value = !r.powerpoint && !r.wps && !r.libreoffice
    if (pptEngineMissing.value) {
      window.api.debug.log('[home] 未检测到 Office/WPS/LibreOffice，导入 PPT 前需先安装')
    }
  } catch { /* 检测失败不阻塞首页 */ }
}

function onOpenInstallGuide() {
  window.api.system.openExternal('https://ppt.itptg.com/')
}

onMounted(async () => {
  await projectStore.load()
  checkPptEngines()
})

function openProject(id: string) {
  router.push(`/editor/${id}`)
}

function startRename(id: string, name: string) {
  renameTarget.value = { id, name }
  renameValue.value = name
}

async function confirmRename() {
  if (!renameTarget.value) return
  const name = renameValue.value.trim()
  if (!name) {
    toast.warning('项目名称不能为空')
    return
  }
  await projectStore.rename(renameTarget.value.id, name)
  toast.success('重命名成功')
  renameTarget.value = null
}

async function confirmDelete() {
  if (!deleteTarget.value) return
  await projectStore.remove(deleteTarget.value.id)
  toast.success('已删除项目')
  deleteTarget.value = null
}

async function openProjectFolder() {
  await import('@/services').then(m => m.projectService.openFolder())
  toast.info('已打开工程文件夹')
}
</script>

<template>
  <div
    class="home-wrap"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- 拖拽导入覆盖层 -->
    <div v-if="dragDepth > 0" class="drop-overlay">
      <div class="drop-card">
        <FileText :size="36" color="var(--primary-2)" />
        <div class="drop-title">松开鼠标，导入 PPT</div>
        <div class="drop-hint">支持 .ppt / .pptx / .pdf 格式</div>
      </div>
    </div>
    <div class="home-header">
      <div class="home-greeting">
        <h1>{{ greeting }}，Teacher Li 👋</h1>
        <p>把 PPT 一键变成带 AI 语音讲解的视频</p>
      </div>
      <div class="home-actions">
        <BaseButton variant="default" @click="openProjectFolder">
          <FolderOpen :size="14" />
          打开工程
        </BaseButton>
        <BaseButton variant="primary" size="lg" @click="showNewProject = true">
          <Plus :size="16" />
          新建项目
        </BaseButton>
      </div>
    </div>

    <!-- Office / WPS / LibreOffice 缺失提示：导入 PPT 依赖三者其一 -->
    <div v-if="pptEngineMissing" class="office-warning">
      <AlertTriangle :size="18" class="ow-icon" />
      <div class="ow-text">
        <div class="ow-title">未检测到 Office / WPS / LibreOffice</div>
        <div class="ow-desc">导入 PPT 需要其中之一。请先安装 Microsoft Office（推荐）或 WPS（免费），也可在 PPT 软件中「另存为 PDF」后直接导入 PDF 文件。</div>
      </div>
      <BaseButton variant="default" size="md" @click="onOpenInstallGuide">
        <ExternalLink :size="14" />
        安装指引
      </BaseButton>
    </div>

    <!-- 最近访问 -->
    <div v-if="projectStore.recentList.length" class="section-title">
      <h2>最近访问</h2>
    </div>
    <div v-if="projectStore.recentList.length" class="recent-list">
      <div
        v-for="p in projectStore.recentList"
        :key="p.id"
        class="recent-card"
        @click="openProject(p.id)"
      >
        <div class="rc-cover" :style="isImageCover(p.cover) ? {} : { background: `linear-gradient(135deg, ${p.cover || '#3B3B45'}, ${p.cover || '#3B3B45'}88)` }">
          <img v-if="isImageCover(p.cover)" :src="p.cover" class="rc-cover-img" alt="封面" />
          <FileText v-else :size="22" color="rgba(255,255,255,0.5)" />
        </div>
        <div class="rc-name" :title="p.name">{{ p.name }}</div>
        <div class="rc-meta">{{ p.slideCount }} 页 · {{ new Date(p.updatedAt).toLocaleDateString('zh-CN') }}</div>
      </div>
    </div>

    <!-- 全部项目 -->
    <div class="section-title">
      <h2>全部项目</h2>
      <div class="section-tools">
        <div class="search-box">
          <Search :size="14" />
          <input
            v-model="projectStore.searchKeyword"
            placeholder="搜索项目名称"
          />
        </div>
        <select v-model="projectStore.sortBy" class="sort-select">
          <option v-for="o in sortOptions" :key="o.value" :value="o.value">{{ o.label }} ▼</option>
        </select>
        <div class="view-toggle">
          <button :class="{ active: projectStore.viewMode === 'grid' }" @click="projectStore.viewMode = 'grid'">
            <Grid2x2 :size="14" />
          </button>
          <button :class="{ active: projectStore.viewMode === 'list' }" @click="projectStore.viewMode = 'list'">
            <List :size="14" />
          </button>
        </div>
      </div>
    </div>

    <!-- 项目网格 -->
    <div v-if="projectStore.filteredList.length === 0 && !projectStore.loading" class="empty-state">
      <FileText :size="64" color="var(--border-2)" />
      <h3>暂无项目</h3>
      <p>点击右上角「新建项目」开始你的第一个 PPT 视频创作</p>
      <BaseButton variant="primary" size="lg" @click="showNewProject = true">
        <Plus :size="16" />
        新建项目
      </BaseButton>
    </div>

    <div v-else class="proj-grid">
      <ProjectCard
        v-for="p in projectStore.filteredList"
        :key="p.id"
        :project="p"
        @open="openProject(p.id)"
        @rename="startRename(p.id, p.name)"
        @remove="deleteTarget = { id: p.id, name: p.name }"
        @open-folder="openProjectFolder"
      />
    </div>

    <!-- 新建项目弹窗 -->
    <NewProjectModal ref="newProjModal" v-model="showNewProject" />

    <!-- 重命名弹窗 -->
    <BaseModal
      :model-value="!!renameTarget"
      title="重命名项目"
      :width="420"
      @update:model-value="(v) => !v && (renameTarget = null)"
    >
      <div class="rename-content">
        <BaseInput
          v-model="renameValue"
          placeholder="请输入项目名称"
          @enter="confirmRename"
        />
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="renameTarget = null">取消</BaseButton>
        <BaseButton variant="primary" @click="confirmRename">确定</BaseButton>
      </template>
    </BaseModal>

    <!-- 删除确认弹窗 -->
    <BaseModal
      :model-value="!!deleteTarget"
      title="确认删除"
      :width="420"
      @update:model-value="(v) => !v && (deleteTarget = null)"
    >
      <div class="delete-content">
        <p>确定要删除项目「<strong>{{ deleteTarget?.name }}</strong>」吗？</p>
        <p class="delete-warning">删除后无法恢复，工程文件将被永久移除。</p>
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
.home-wrap {
  padding: 24px 32px;
  max-width: 1400px;
  margin: 0 auto;
  height: 100%;
  overflow-y: auto;
}
/* 拖拽导入覆盖层：pointer-events none 让 drag 事件继续落在底层容器上 */
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 300;
  pointer-events: none;
  background: color-mix(in srgb, var(--bg-2) 75%, transparent);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 40px 56px;
  border: 2px dashed var(--primary);
  border-radius: var(--radius);
  background: var(--bg-1);
}
.drop-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
}
.drop-hint {
  font-size: 12px;
  color: var(--text-3);
}
.home-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
}
.home-greeting h1 {
  font-size: 24px;
  font-weight: 600;
  margin-bottom: 6px;
  color: var(--text-1);
}
.home-greeting p {
  color: var(--text-3);
  font-size: 13px;
}
.home-actions {
  display: flex;
  gap: 10px;
  align-items: center;
}
/* Office/WPS 缺失警告条 */
.office-warning {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  margin-bottom: 20px;
  border: 1px solid rgba(245, 158, 11, 0.55);
  border-radius: var(--radius);
  background: rgba(245, 158, 11, 0.09);
}
.ow-icon {
  color: #f59e0b;
  flex-shrink: 0;
}
.ow-text { flex: 1; }
.ow-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 3px;
}
.ow-desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
}
.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 28px 0 14px;
}
.section-title h2 {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}
.section-tools {
  display: flex;
  gap: 10px;
  align-items: center;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 0 10px;
  color: var(--text-3);
}
.search-box input {
  background: none;
  border: none;
  outline: none;
  padding: 8px 0;
  color: var(--text-1);
  font-size: 13px;
  width: 160px;
  font-family: inherit;
}
.sort-select {
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 7px 10px;
  color: var(--text-1);
  font-size: 12px;
  outline: none;
  cursor: pointer;
  font-family: inherit;
}
.view-toggle {
  display: flex;
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}
.view-toggle button {
  padding: 7px 10px;
  color: var(--text-3);
  display: flex;
  align-items: center;
  border: none;
  background: none;
  cursor: pointer;
  transition: var(--transition);
}
.view-toggle button.active {
  background: var(--primary-bg);
  color: var(--primary-2);
}

.recent-list {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.recent-card {
  flex: 0 0 200px;
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  cursor: pointer;
  transition: var(--transition);
}
.recent-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
}
.rc-cover {
  width: 100%;
  height: 90px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
  overflow: hidden;
  background: var(--bg-2);
}
.rc-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
}
.rc-name {
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
}
.rc-meta {
  font-size: 11px;
  color: var(--text-3);
}

.proj-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
  padding-bottom: 24px;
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

.rename-content { padding: 4px 0; }
.delete-content p { margin-bottom: 8px; color: var(--text-1); font-size: 13px; }
.delete-content strong { color: var(--primary-2); }
.delete-warning { color: var(--text-3); font-size: 12px; }
</style>
