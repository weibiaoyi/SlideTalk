<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: string | number
  options: Array<{ label: string; value: string | number; disabled?: boolean }>
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  placeholder?: string
}>(), {
  disabled: false,
  size: 'md',
  placeholder: '请选择'
})

const emit = defineEmits<{ 'update:modelValue': [v: string | number]; change: [v: string | number] }>()

function onChange(e: Event) {
  const v = (e.target as HTMLSelectElement).value
  emit('update:modelValue', v)
  emit('change', v)
}
</script>

<template>
  <select
    :class="['base-select', `base-select--${size}`]"
    :value="modelValue"
    :disabled="disabled"
    @change="onChange"
  >
    <option v-if="!options.length" value="" disabled>{{ placeholder }}</option>
    <option v-for="opt in options" :key="opt.value" :value="opt.value" :disabled="opt.disabled">{{ opt.label }}</option>
  </select>
</template>

<style scoped>
.base-select {
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 28px 8px 12px;
  color: var(--text-1);
  font-size: 13px;
  outline: none;
  cursor: pointer;
  appearance: none;
  background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236E6E78' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  background-size: 14px;
  font-family: inherit;
  transition: border 0.15s;
  width: 100%;
}
.base-select:focus { border-color: var(--primary); }
.base-select:disabled { opacity: 0.5; cursor: not-allowed; }
.base-select--sm { padding: 5px 24px 5px 10px; font-size: 12px; }
.base-select--lg { padding: 11px 32px 11px 16px; font-size: 14px; }
.base-select option { background: var(--bg-2); color: var(--text-1); }
</style>
