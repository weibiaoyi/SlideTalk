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
