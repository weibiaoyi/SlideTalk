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
const props = withDefaults(defineProps<{
  modelValue: string | number
  type?: 'text' | 'number' | 'password' | 'textarea'
  placeholder?: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  min?: number
  max?: number
  step?: number
}>(), {
  type: 'text',
  size: 'md',
  disabled: false
})

const emit = defineEmits<{
  'update:modelValue': [v: string]
  blur: [e: FocusEvent]
  enter: [e: KeyboardEvent]
}>()

function onInput(e: Event) {
  const t = e.target as HTMLInputElement | HTMLTextAreaElement
  emit('update:modelValue', t.value)
}
function onBlur(e: FocusEvent) { emit('blur', e) }
function onEnter(e: KeyboardEvent) {
  if (e.key === 'Enter') emit('enter', e)
}
</script>

<template>
  <textarea
    v-if="type === 'textarea'"
    :class="['base-input', `base-input--${size}`]"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    @input="onInput"
    @blur="onBlur"
  />
  <input
    v-else
    :class="['base-input', `base-input--${size}`]"
    :type="type"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    :min="min"
    :max="max"
    :step="step"
    @input="onInput"
    @blur="onBlur"
    @keydown="onEnter"
  />
</template>

<style scoped>
.base-input {
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
  color: var(--text-1);
  font-size: 13px;
  outline: none;
  transition: border 0.15s;
  width: 100%;
  font-family: inherit;
}
.base-input:focus { border-color: var(--primary); }
.base-input:disabled { opacity: 0.5; cursor: not-allowed; }
.base-input::placeholder { color: var(--text-3); }
.base-input--sm { padding: 5px 10px; font-size: 12px; }
.base-input--lg { padding: 11px 16px; font-size: 14px; }
textarea.base-input { resize: vertical; min-height: 80px; line-height: 1.6; }
</style>
