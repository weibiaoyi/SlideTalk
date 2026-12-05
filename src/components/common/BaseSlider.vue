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

const props = withDefaults(defineProps<{
  modelValue: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  showValue?: boolean
  unit?: string
}>(), {
  min: 0,
  max: 100,
  step: 1,
  disabled: false,
  showValue: true,
  unit: ''
})

const emit = defineEmits<{ 'update:modelValue': [v: number] }>()

const percent = computed(() => {
  const v = ((props.modelValue - props.min) / (props.max - props.min)) * 100
  return Math.max(0, Math.min(100, v))
})

const displayValue = computed(() => {
  if (typeof props.step === 'number' && props.step < 1) return props.modelValue.toFixed(1)
  return String(props.modelValue)
})

function onInput(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  emit('update:modelValue', v)
}
</script>

<template>
  <div class="base-slider" :class="{ 'is-disabled': disabled }">
    <input
      type="range"
      class="base-slider__input"
      :value="modelValue"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      :style="{ '--percent': percent + '%' }"
      @input="onInput"
    />
    <span v-if="showValue" class="base-slider__value">{{ displayValue }}{{ unit }}</span>
  </div>
</template>

<style scoped>
.base-slider {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.base-slider__input {
  flex: 1;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--primary) 0%, var(--primary) var(--percent), var(--bg-4) var(--percent), var(--bg-4) 100%);
  outline: none;
  cursor: pointer;
}
.base-slider__input::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--primary-2);
  border: 2px solid #fff;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}
.base-slider__input::-webkit-slider-thumb:hover {
  background: var(--primary);
  transform: scale(1.15);
}
.base-slider__value {
  font-size: 12px;
  color: var(--text-2);
  min-width: 48px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.is-disabled { opacity: 0.5; }
.is-disabled .base-slider__input { cursor: not-allowed; }
</style>
