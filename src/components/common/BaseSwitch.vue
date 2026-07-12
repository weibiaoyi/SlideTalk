<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: boolean
  disabled?: boolean
  size?: 'sm' | 'md'
}>(), {
  disabled: false,
  size: 'md'
})

const emit = defineEmits<{ 'update:modelValue': [v: boolean] }>()

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <button
    :class="['base-switch', `base-switch--${size}`, { 'is-on': modelValue, 'is-disabled': disabled }]"
    role="switch"
    :aria-checked="modelValue"
    @click="toggle"
  >
    <span class="base-switch__thumb" />
  </button>
</template>

<style scoped>
.base-switch {
  position: relative;
  border-radius: 999px;
  background: var(--bg-4);
  border: none;
  cursor: pointer;
  transition: background 0.2s;
  flex-shrink: 0;
}
.base-switch--md { width: 38px; height: 22px; }
.base-switch--sm { width: 30px; height: 18px; }
.base-switch__thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  background: #fff;
  border-radius: 50%;
  transition: transform 0.2s;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}
.base-switch--md .base-switch__thumb { width: 18px; height: 18px; }
.base-switch--sm .base-switch__thumb { width: 14px; height: 14px; }
.base-switch.is-on { background: var(--primary); }
.base-switch--md.is-on .base-switch__thumb { transform: translateX(16px); }
.base-switch--sm.is-on .base-switch__thumb { transform: translateX(12px); }
.base-switch.is-disabled { opacity: 0.5; cursor: not-allowed; }
</style>
