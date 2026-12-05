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
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { FileText, Loader2, AlertCircle } from 'lucide-vue-next'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { useProjectStore } from '@/stores/project'
import { useToast } from '@/composables/useToast'
import { systemService } from '@/services'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean] }>()

const router = useRouter()
const projectStore = useProjectStore()
const toast = useToast()

const step = ref<'select' | 'parsing'>('select')
const fileName = ref('')
const filePath = ref('')
const parseProgress = ref(0)
const parseMessage = ref('')
const errorMessage = ref('')

let progressTimer: number | null = null

async function pickFile() {
  const picked = await systemService.pickFile([
    { name: 'PPT / PDF 文件', extensions: ['ppt', 'pptx', 'pdf'] }
  ])
  if (!picked) return
  filePath.value = picked
  fileName.value = picked.split(/[\\/]/).pop() || '未命名.pptx'
  await startParse()
}

// 供拖拽导入调用：直接以指定文件路径开始解析
function startWithFile(path: string) {
  if (step.value === 'parsing') return
  filePath.value = path
  fileName.value = path.split(/[\\/]/).pop() || '未命名.pptx'
  emit('update:modelValue', true)
  startParse()
}

defineExpose({ startWithFile })

async function startParse() {
  step.value = 'parsing'
  parseProgress.value = 0
  parseMessage.value = '正在读取文件...'
  errorMessage.value = ''

  window.api.debug.log(`[new-proj] startParse: 入口, filePath=${filePath.value}`)

  progressTimer = window.setInterval(() => {
    if (parseProgress.value < 90) {
      parseProgress.value += Math.random() * 8 + 2
      if (parseProgress.value < 30) parseMessage.value = '正在读取文件...'
      else if (parseProgress.value < 60) parseMessage.value = '正在解析幻灯片...'
      else parseMessage.value = '正在提取文本内容...'
    }
  }, 200)

  try {
    const project = await projectStore.createFromPpt(filePath.value)
    window.api.debug.log(`[new-proj] startParse: createFromPpt 成功, id=${project.id}, slides=${project.slides.length}`)
    if (progressTimer) clearInterval(progressTimer)
    parseProgress.value = 100
    parseMessage.value = '解析完成'
    setTimeout(() => {
      close()
      router.push(`/editor/${project.id}`)
      toast.success(`已创建项目：${project.name}`)
    }, 400)
  } catch (e) {
    window.api.debug.log(`[new-proj] startParse: createFromPpt 抛错: ${(e as Error).message}`)
    if (progressTimer) clearInterval(progressTimer)
    step.value = 'select'
    errorMessage.value = e instanceof Error ? e.message : '解析失败，请重试'
    toast.error('PPT 解析失败')
  }
}

function close() {
  if (progressTimer) clearInterval(progressTimer)
  step.value = 'select'
  fileName.value = ''
  filePath.value = ''
  parseProgress.value = 0
  errorMessage.value = ''
  emit('update:modelValue', false)
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    title="新建项目"
    :width="520"
    :closable="step !== 'parsing'"
    @update:model-value="(v) => !v && close()"
  >
    <div class="new-proj-content">
      <!-- 选文件 -->
      <div v-if="step === 'select'" class="step-select">
        <div v-if="errorMessage" class="error-box">
          <AlertCircle :size="16" />
          <span>{{ errorMessage }}</span>
        </div>
        <button class="file-picker" @click="pickFile">
          <FileText :size="40" color="var(--text-3)" />
          <div class="picker-text">
            <div class="picker-title">选择 PPT / PDF 文件</div>
            <div class="picker-hint">支持 .ppt / .pptx / .pdf 格式</div>
          </div>
        </button>
        <div class="supported-formats">
          <span>支持格式：PPT、PPTX、PDF</span>
          <span>·</span>
          <span>未装 Office/WPS/LibreOffice 时，可另存为 PDF 后导入</span>
        </div>
      </div>

      <!-- 解析中 -->
      <div v-else class="step-parsing">
        <Loader2 :size="40" color="var(--primary-2)" class="spinning" />
        <div class="parse-filename" :title="fileName">{{ fileName }}</div>
        <div class="progress-bar">
          <div class="progress-fill" :style="{ width: parseProgress + '%' }" />
        </div>
        <div class="progress-info">
          <span>{{ parseMessage }}</span>
          <span>{{ Math.round(parseProgress) }}%</span>
        </div>
      </div>
    </div>

    <template #footer>
      <BaseButton v-if="step === 'select'" variant="ghost" @click="close">取消</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.new-proj-content { padding: 8px 0; }
.step-select { display: flex; flex-direction: column; gap: 16px; }
.error-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: var(--radius-sm);
  color: var(--danger);
  font-size: 12px;
}
.file-picker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 36px 20px;
  border: 2px dashed var(--border-2);
  border-radius: var(--radius);
  background: var(--bg-1);
  cursor: pointer;
  transition: var(--transition);
}
.file-picker:hover {
  border-color: var(--primary);
  background: var(--primary-bg);
}
.picker-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  margin-bottom: 4px;
}
.picker-hint {
  font-size: 12px;
  color: var(--text-3);
}
.supported-formats {
  display: flex;
  gap: 8px;
  justify-content: center;
  font-size: 11px;
  color: var(--text-3);
}
.step-parsing {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 24px 0;
}
.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.parse-filename {
  font-size: 13px;
  color: var(--text-2);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.progress-bar {
  width: 100%;
  height: 4px;
  background: var(--bg-4);
  border-radius: 2px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--primary);
  transition: width 0.2s ease;
}
.progress-info {
  width: 100%;
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-3);
}
</style>
