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
withDefaults(defineProps<{
  type?: 'default' | 'success' | 'warning' | 'primary' | 'danger'
  size?: 'sm' | 'md'
}>(), {
  type: 'default',
  size: 'sm'
})
</script>

<template>
  <span :class="['base-tag', `base-tag--${type}`, `base-tag--${size}`]">
    <slot />
  </span>
</template>

<style scoped>
.base-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  background: var(--bg-4);
  color: var(--text-2);
  white-space: nowrap;
}
.base-tag--sm { font-size: 10px; padding: 1px 6px; }
.base-tag--success { background: rgba(16, 185, 129, 0.15); color: var(--success); }
.base-tag--warning { background: rgba(245, 158, 11, 0.15); color: var(--warning); }
.base-tag--primary { background: var(--primary-bg); color: var(--primary-2); }
.base-tag--danger { background: rgba(239, 68, 68, 0.15); color: var(--danger); }
</style>
