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
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { CheckCircle2, FolderOpen, X, Loader2, Clapperboard, CircleDashed } from 'lucide-vue-next'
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

// ============ 步骤清单 ============
// 动画管线：语音准备 → 时序探测 → 正式渲染 → 音画合成 → 字幕/水印 → 背景音乐
// 静态管线：语音准备 → 逐页合成 → 合并片段 → 背景音乐
interface StepDef { key: string; label: string }
const STEP_LABELS: Record<string, string> = {
  voice: '语音准备',
  probe: '时序探测',
  render: '正式渲染视频',
  mix: '音画合成',
  subtitle: '字幕/水印',
  bgm: '背景音乐',
  output: '导出完成'
}

function buildSteps(): StepDef[] {
  if (!props.options) return []
  const anim = !!props.options.keepAnimation
  const list: StepDef[] = [{ key: 'voice', label: '语音准备' }]
  if (anim) list.push({ key: 'probe', label: '时序探测' })
  list.push({ key: 'render', label: anim ? '正式渲染视频' : '逐页合成视频' })
  list.push({ key: 'mix', label: anim ? '音画合成' : '合并视频片段' })
  if (anim && props.options.burnSubtitle) list.push({ key: 'subtitle', label: '字幕/水印' })
  if (props.options.bgmFilePath) list.push({ key: 'bgm', label: '背景音乐' })
  return list
}

const stepList = ref<StepDef[]>([])
const currentStep = ref('')
const stepIndex = ref(0)   // 本步骤 x/y（可数步骤才有）
const stepTotal = ref(0)
const message = ref('')
const allDone = ref(false)

const status = ref<'running' | 'success' | 'cancelled' | 'error'>('running')
const result = ref<ExportResult | null>(null)
const elapsedSeconds = ref(0)

let unsub: (() => void) | null = null
let timer: ReturnType<typeof setInterval> | null = null
let startTime = 0

function handleProgressEvent(e: ExportProgress) {
  if (e.message) message.value = e.message
  let key = e.step
  if (!key) {
    // 兼容无 step 字段的事件：按 phase 推断
    const m: Record<string, string> = { voice: 'voice', frame: 'render', mix: 'mix', output: 'output' }
    key = m[e.phase] || 'render'
  }
  if (key === 'output') {
    allDone.value = true
    currentStep.value = ''
    return
  }
  // 事件里出现了清单没有的步骤（如试用版水印触发后处理但未开字幕）→ 动态补上
  if (!stepList.value.some((s) => s.key === key)) {
    stepList.value.push({ key, label: STEP_LABELS[key] || key })
  }
  currentStep.value = key
  stepIndex.value = e.index ?? 0
  stepTotal.value = e.total ?? 0
}

async function startExport() {
  window.api?.debug?.log?.('[export] startExport: 入口')
  if (!props.options) {
    window.api?.debug?.log?.('[export] startExport: options 为空, return')
    return
  }
  window.api?.debug?.log?.(`[export] startExport: projectId=${props.projectId}, opts=${JSON.stringify(props.options).substring(0, 200)}`)
  status.value = 'running'
  result.value = null
  stepList.value = buildSteps()
  currentStep.value = stepList.value.length > 0 ? stepList.value[0].key : ''
  stepIndex.value = 0
  stepTotal.value = 0
  message.value = '准备中...'
  allDone.value = false
  startTime = Date.now()
  elapsedSeconds.value = 0
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    elapsedSeconds.value = Math.floor((Date.now() - startTime) / 1000)
  }, 1000)

  unsub = exportService.onProgress((e) => {
    if (e.projectId !== props.projectId) return
    handleProgressEvent(e)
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
      allDone.value = true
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
    if (timer) { clearInterval(timer); timer = null }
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

// ============ 派生状态 ============
const currentPos = computed(() => stepList.value.findIndex((s) => s.key === currentStep.value))
const doneCount = computed(() => (allDone.value ? stepList.value.length : Math.max(0, currentPos.value)))

// 总百分比 = (已完成步骤数 + 当前步骤内进度) / 总步骤数。渲染等不可数步骤进度条停在
// 步骤边界（转圈 + 实时消息体现进行中），不再用失真的全局线性估算
const totalPercent = computed(() => {
  if (allDone.value) return 100
  const n = stepList.value.length || 1
  const frac = (stepTotal.value > 0 && stepIndex.value > 0)
    ? Math.min(1, stepIndex.value / stepTotal.value)
    : 0
  return Math.min(99, Math.round(((doneCount.value + frac) / n) * 100))
})

function isStepDone(i: number): boolean {
  return allDone.value || i < currentPos.value
}

function isStepCurrent(i: number): boolean {
  return !allDone.value && i === currentPos.value
}

watch(() => props.modelValue, (v) => {
  if (v && props.options) startExport()
})

onUnmounted(() => {
  if (unsub) unsub()
  if (timer) clearInterval(timer)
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
      <!-- 进行中：步骤清单 -->
      <template v-if="status === 'running'">
        <div class="steps">
          <div v-for="(s, i) in stepList" :key="s.key" class="step-item" :class="{ done: isStepDone(i), current: isStepCurrent(i) }">
            <div class="step-row">
              <span class="step-icon">
                <CheckCircle2 v-if="isStepDone(i)" :size="16" class="icon-done" />
                <Loader2 v-else-if="isStepCurrent(i)" :size="16" class="icon-current spin" />
                <CircleDashed v-else :size="16" class="icon-pending" />
              </span>
              <span class="step-label">{{ s.label }}</span>
              <span v-if="isStepCurrent(i) && stepTotal > 0" class="step-count">
                {{ Math.min(stepIndex, stepTotal) }}/{{ stepTotal }}
              </span>
            </div>
            <!-- 当前步骤：一行可读的实时消息（正在干什么） -->
            <div v-if="isStepCurrent(i) && message" class="step-msg">{{ message }}</div>
          </div>
        </div>

        <div class="progress-info">
          <div class="bar-row">
            <div class="progress-bar">
              <div class="progress-fill" :style="{ width: totalPercent + '%' }" />
            </div>
            <span class="percent">{{ totalPercent }}%</span>
          </div>
          <div class="foot-row">
            <span>共 {{ stepList.length }} 个步骤，已完成 {{ doneCount }}</span>
            <span>已用 {{ formatTime(elapsedSeconds) }}</span>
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
  gap: 16px;
  padding: 12px 0;
  min-height: 180px;
}

/* ============ 步骤清单 ============ */
.steps {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
}
.step-item {
  padding: 4px 8px;
  border-radius: 6px;
}
.step-item.current {
  background: var(--bg-2);
}
.step-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 26px;
}
.step-icon {
  display: flex;
  align-items: center;
  width: 18px;
}
.icon-done { color: var(--success); }
.icon-current { color: var(--primary); }
.icon-pending { color: var(--text-4); }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.step-label {
  font-size: 13px;
  color: var(--text-4);
  font-weight: 400;
}
.step-item.done .step-label {
  color: var(--text-3);
}
.step-item.current .step-label {
  color: var(--text-1);
  font-weight: 600;
}
.step-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.step-msg {
  margin: 2px 0 4px 28px;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.5;
  word-break: break-all;
}

/* ============ 总进度 ============ */
.progress-info {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bar-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.progress-bar {
  flex: 1;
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
.percent {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  min-width: 40px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.foot-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-3);
}

/* ============ 结果视图 ============ */
.result-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto;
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
.result-msg {
  text-align: center;
  font-size: 14px;
  color: var(--text-2);
}
.result-msg.error { color: var(--danger); }
</style>
