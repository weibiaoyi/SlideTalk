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
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  icon?: boolean
  disabled?: boolean
  loading?: boolean
  title?: string
}>(), {
  variant: 'default',
  size: 'md',
  icon: false,
  disabled: false,
  loading: false
})

const emit = defineEmits<{ click: [e: MouseEvent] }>()

const classes = computed(() => [
  'base-btn',
  `base-btn--${props.variant}`,
  `base-btn--${props.size}`,
  { 'base-btn--icon': props.icon, 'is-disabled': props.disabled, 'is-loading': props.loading }
])

function onClick(e: MouseEvent) {
  if (props.disabled || props.loading) return
  emit('click', e)
}
</script>

<template>
  <button :class="classes" :title="title" :disabled="disabled" @click="onClick">
    <span v-if="loading" class="base-btn__spinner" />
    <slot />
  </button>
</template>

<style scoped>
.base-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 400;
  border: 1px solid var(--border);
  background: var(--bg-3);
  color: var(--text-1);
  transition: var(--transition);
  white-space: nowrap;
  user-select: none;
}
.base-btn:hover:not(.is-disabled) {
  background: var(--bg-4);
  border-color: var(--border-2);
}
.base-btn:active:not(.is-disabled) {
  transform: translateY(1px);
}
.base-btn--sm { padding: 5px 10px; font-size: 12px; }
.base-btn--md { padding: 8px 14px; }
.base-btn--lg { padding: 11px 20px; font-size: 14px; }
.base-btn--xl { padding: 14px 28px; font-size: 15px; }

.base-btn--primary {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
  font-weight: 500;
}
.base-btn--primary:hover:not(.is-disabled) {
  background: var(--primary-2);
  border-color: var(--primary-2);
}
.base-btn--ghost {
  background: transparent;
  border-color: transparent;
}
.base-btn--ghost:hover:not(.is-disabled) {
  background: var(--bg-4);
}
.base-btn--danger {
  color: var(--danger);
  background: transparent;
  border-color: transparent;
}
.base-btn--danger:hover:not(.is-disabled) {
  background: rgba(239, 68, 68, 0.1);
}
.base-btn--icon {
  padding: 8px;
}
.base-btn--icon.base-btn--sm { padding: 5px; }

.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.is-loading {
  cursor: wait;
}
.base-btn__spinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
</style>
