<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { CheckCircle2, FolderOpen, X, Loader2, Clapperboard } from 'lucide-vue-next'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import type { ExportOptions, ExportProgress, ExportResult } from '@/types'
import { exportService, systemService } from '@/services'
import { useToast } from '@/composables/useToast'

const props = defineProps<{
  modelValue: boolean
  projectId: string
  options: ExportOptions | null
}>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; close: [] }>()

const toast = useToast()
const router = useRouter()

const phaseWeights: Record<ExportProgress['phase'], number> = {
  voice: 0.3,
  frame: 0.3,
  mix: 0.2,
  output: 0.2
}
const phaseStarts: Record<ExportProgress['phase'], number> = {
  voice: 0,
  frame: 0.3,
  mix: 0.6,
  output: 0.8
}

const progress = ref<ExportProgress | null>(null)
const totalPercent = ref(0)
const remainingSeconds = ref(0)
const status = ref<'running' | 'success' | 'cancelled' | 'error'>('running')
const result = ref<ExportResult | null>(null)

let unsub: (() => void) | null = null
let startTime = 0

async function startExport() {
  window.api?.debug?.log?.('[export] startExport: 入口')
  if (!props.options) {
    window.api?.debug?.log?.('[export] startExport: options 为空, return')
    return
  }
  window.api?.debug?.log?.(`[export] startExport: projectId=${props.projectId}, opts=${JSON.stringify(props.options).substring(0, 200)}`)
  status.value = 'running'
  progress.value = null
  totalPercent.value = 0
  result.value = null
  startTime = Date.now()

  unsub = exportService.onProgress((e) => {
    if (e.projectId !== props.projectId) return
    progress.value = e
    const start = phaseStarts[e.phase]
    const weight = phaseWeights[e.phase]
    totalPercent.value = Math.min(100, Math.round((start + e.progress * weight) * 100))

    const elapsed = (Date.now() - startTime) / 1000
    if (totalPercent.value > 0 && totalPercent.value < 100) {
      remainingSeconds.value = Math.max(0, Math.round(elapsed * (100 - totalPercent.value) / totalPercent.value))
    }
  })

  try {
    // props.options 是 Vue reactive Proxy，IPC structured clone 无法克隆，必须转为纯 JSON
    const plainOpts = JSON.parse(JSON.stringify(props.options))
    window.api?.debug?.log?.('[export] startExport: 调用 exportService.start')
    const r = await exportService.start(props.projectId, plainOpts)
    window.api?.debug?.log?.(`[export] startExport: exportService.start 返回, success=${r.success}`)
    result.value = r
    if (r.success) {
      status.value = 'success'
      totalPercent.value = 100
      toast.success('导出成功')
    } else {
      status.value = r.error === '用户取消导出' ? 'cancelled' : 'error'
      if (status.value === 'error') toast.error(r.error || '导出失败')
    }
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : '未知错误'
    const errStack = e instanceof Error ? e.stack : String(e)
    window.api?.debug?.log?.(`[export] startExport: catch 异常, msg=${errMsg}`)
    window.api?.debug?.log?.(`[export] startExport: stack=${errStack}`)
    status.value = 'error'
    result.value = { success: false, error: errMsg }
    toast.error('导出失败')
  } finally {
    if (unsub) { unsub(); unsub = null }
  }
}

function onCancel() {
  exportService.cancel(props.projectId)
}

function onClose() {
  emit('update:modelValue', false)
  emit('close')
}

async function openFolder() {
  if (result.value?.filePath) {
    await systemService.openPath(result.value.filePath)
  }
}

// 跳到"我的作品"列表回看刚导出的视频
function goWorks() {
  emit('update:modelValue', false)
  emit('close')
  router.push('/works')
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

function formatTime(s: number): string {
  if (s < 60) return s + 's'
  return Math.floor(s / 60) + 'm ' + (s % 60) + 's'
}

const statusText = computed(() => {
  if (status.value === 'running') return progress.value?.message || '准备中...'
  if (status.value === 'success') return '导出完成'
  if (status.value === 'cancelled') return '已取消'
  return '导出失败'
})

watch(() => props.modelValue, (v) => {
  if (v && props.options) startExport()
})

onUnmounted(() => {
  if (unsub) unsub()
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :title="status === 'success' ? '导出成功' : '正在导出'"
    :width="480"
    :closable="false"
    :close-on-overlay="false"
    @update:model-value="(v: boolean) => emit('update:modelValue', v)"
  >
    <div class="progress-content">
      <!-- 进行中 -->
      <template v-if="status === 'running'">
        <div class="progress-circle">
          <Loader2 :size="32" class="spin" />
          <span class="percent">{{ totalPercent }}%</span>
        </div>
        <div class="progress-info">
          <div class="info-row">
            <span class="label">当前步骤</span>
            <span class="value">{{ statusText }}</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" :style="{ width: totalPercent + '%' }" />
          </div>
          <div class="info-row">
            <span class="label">预计剩余</span>
            <span class="value">{{ remainingSeconds > 0 ? '~' + formatTime(remainingSeconds) : '计算中...' }}</span>
          </div>
        </div>
      </template>

      <!-- 成功 -->
      <template v-else-if="status === 'success' && result">
        <div class="result-icon success">
          <CheckCircle2 :size="48" />
        </div>
        <div class="result-info">
          <div class="info-row">
            <span class="label">文件路径</span>
            <span class="value file-path" :title="result.filePath">{{ result.filePath }}</span>
          </div>
          <div class="info-row">
            <span class="label">文件大小</span>
            <span class="value">{{ result.fileSize ? formatSize(result.fileSize) : '-' }}</span>
          </div>
          <div class="info-row">
            <span class="label">视频时长</span>
            <span class="value">{{ result.duration ? formatTime(result.duration) : '-' }}</span>
          </div>
        </div>
      </template>

      <!-- 取消 -->
      <template v-else-if="status === 'cancelled'">
        <div class="result-icon cancelled">
          <X :size="48" />
        </div>
        <div class="result-info">
          <p class="result-msg">导出已取消</p>
        </div>
      </template>

      <!-- 失败 -->
      <template v-else>
        <div class="result-icon error">
          <X :size="48" />
        </div>
        <div class="result-info">
          <p class="result-msg error">{{ result?.error || '导出失败' }}</p>
        </div>
      </template>
    </div>

    <template #footer>
      <BaseButton v-if="status === 'running'" variant="danger" size="md" @click="onCancel">
        取消导出
      </BaseButton>
      <template v-else>
        <BaseButton
          v-if="status === 'success' && result?.filePath"
          variant="ghost"
          size="md"
          @click="openFolder"
        >
          <FolderOpen :size="14" />
          打开文件位置
        </BaseButton>
        <BaseButton
          v-if="status === 'success'"
          variant="ghost"
          size="md"
          @click="goWorks"
        >
          <Clapperboard :size="14" />
          查看作品
        </BaseButton>
        <BaseButton variant="primary" size="md" @click="onClose">关闭</BaseButton>
      </template>
    </template>
  </BaseModal>
</template>

<style scoped>
.progress-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 12px 0;
  min-height: 180px;
}
.progress-circle {
  position: relative;
  width: 80px;
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--primary);
}
.progress-circle .spin {
  animation: spin 1s linear infinite;
}
.progress-circle .percent {
  position: absolute;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
@keyframes spin { to { transform: rotate(360deg); } }

.progress-info {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}
.info-row .label { color: var(--text-3); }
.info-row .value { color: var(--text-1); font-weight: 500; }
.info-row .value.file-path {
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
  font-size: 11px;
}
.progress-bar {
  width: 100%;
  height: 6px;
  background: var(--bg-4);
  border-radius: 3px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: linear-gradient(to right, var(--primary), var(--primary-2));
  transition: width 0.3s;
}

.result-icon {
  width: 80px;
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}
.result-icon.success { color: var(--success); background: rgba(16, 185, 129, 0.1); }
.result-icon.cancelled { color: var(--text-3); background: var(--bg-4); }
.result-icon.error { color: var(--danger); background: rgba(239, 68, 68, 0.1); }

.result-info {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.result-msg {
  text-align: center;
  font-size: 14px;
  color: var(--text-2);
}
.result-msg.error { color: var(--danger); }
</style>
