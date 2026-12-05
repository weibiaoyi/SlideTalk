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
import { ref, computed } from 'vue'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'

/**
 * 声音克隆授权确认弹窗（合规强制流程）
 *
 * 克隆前必须确认：
 * - 声音来源（本人 / 他人已授权），他人声音给更强风险提示
 * - 用户承诺拥有合法授权、不用于冒充欺诈
 * 确认结果回传 source，由调用方写入克隆审计日志。
 */
const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [v: boolean]
  /** source: 'self' = 本人声音；'other' = 他人声音（已获授权） */
  confirm: [source: 'self' | 'other']
}>()

const sourceOptions = [
  { label: '我本人的声音', value: 'self' },
  { label: '他人的声音（我已获得授权）', value: 'other' }
]

const source = ref<'self' | 'other'>('self')
const agreed = ref(false)

const isOther = computed(() => source.value === 'other')
const canConfirm = computed(() => agreed.value)

function close() {
  emit('update:modelValue', false)
}

function onConfirm() {
  if (!canConfirm.value) return
  emit('confirm', source.value)
  // 关闭并复位，下次克隆重新确认
  agreed.value = false
  source.value = 'self'
  emit('update:modelValue', false)
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    title="声音克隆授权确认"
    :width="480"
    :close-on-overlay="false"
    @update:model-value="(v: boolean) => emit('update:modelValue', v)"
  >
    <div class="consent-body">
      <p class="consent-lead">
        即将使用参考音频克隆声音。根据生成式 AI 相关规定，请先完成以下确认：
      </p>

      <div class="consent-row">
        <label class="row-label">声音来源</label>
        <BaseSelect
          :model-value="source"
          :options="sourceOptions"
          size="sm"
          @update:model-value="(v: string | number) => source = v as 'self' | 'other'"
        />
      </div>

      <div v-if="isOther" class="risk-notice">
        ⚠️ 你选择的是<b>他人声音</b>：请确认已取得该声音权利人的<b>明确书面授权</b>。
        未获授权克隆他人声音、或用于冒充、欺诈、造谣等用途，可能承担法律责任。
        请勿直接拿短视频、新闻等第三方音频进行克隆。
      </div>

      <label class="consent-check">
        <input v-model="agreed" type="checkbox" />
        <span>
          我承诺：已获得该声音权利人的合法授权，本次克隆仅用于合法用途，
          不用于冒充、欺诈、造谣等违规行为，并愿意承担相应法律责任。
        </span>
      </label>

      <p class="consent-foot">
        本次克隆操作（操作人、时间、音色、来源）将记录在本地审计日志中，仅在本地保存。
      </p>
    </div>

    <template #footer>
      <BaseButton variant="ghost" size="md" @click="close">取消</BaseButton>
      <BaseButton variant="primary" size="md" :disabled="!canConfirm" @click="onConfirm">
        确认并克隆
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.consent-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13px;
  color: var(--text-1);
}
.consent-lead {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}
.consent-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row-label {
  font-size: 12px;
  color: var(--text-2);
  font-weight: 500;
}
.risk-notice {
  background: var(--warning-bg, rgba(230, 162, 60, 0.1));
  border: 1px solid var(--warning, #e6a23c);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.6;
}
.consent-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.6;
}
.consent-check input {
  margin-top: 2px;
  accent-color: var(--primary);
  cursor: pointer;
}
.consent-foot {
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.5;
}
</style>
