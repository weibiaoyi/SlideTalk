<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { Copy, HelpCircle, Minus, Square, X } from 'lucide-vue-next'
import { windowService } from '@/services'

const route = useRoute()
const isMaximized = ref(false)

async function refreshMaxState() {
  isMaximized.value = await windowService.isMaximized()
}
function onMaximize() {
  windowService.maximize()
  setTimeout(refreshMaxState, 100)
}
function onMinimize() { windowService.minimize() }
function onClose() { windowService.close() }

let unsubscribe: (() => void) | null = null

onMounted(() => {
  refreshMaxState()
  const onResize = () => refreshMaxState()
  window.addEventListener('resize', onResize)
  unsubscribe = () => window.removeEventListener('resize', onResize)
})
onUnmounted(() => unsubscribe?.())
</script>

<template>
  <header class="titlebar">
    <div class="titlebar-left">
      <div class="app-name">
        <div class="app-logo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
        </div>
        <span>转映</span>
      </div>
    </div>
    <div class="titlebar-center">
      <span v-if="route.name === 'editor'" class="proj-name">编辑器</span>
    </div>
    <div class="titlebar-right">
      <button class="titlebar-btn" title="帮助">
        <HelpCircle :size="14" />
      </button>
      <div class="window-controls">
        <button type="button" class="window-control" title="最小化" aria-label="最小化" @click="onMinimize">
          <Minus :size="15" />
        </button>
        <button type="button" class="window-control" :title="isMaximized ? '还原' : '最大化'" :aria-label="isMaximized ? '还原' : '最大化'" @click="onMaximize">
          <Copy v-if="isMaximized" :size="13" />
          <Square v-else :size="13" />
        </button>
        <button type="button" class="window-control close" title="关闭" aria-label="关闭" @click="onClose">
          <X :size="16" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  height: 44px;
  background: var(--bg-2);
  border-bottom: 1px solid var(--border);
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding-left: 16px;
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}
.titlebar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.app-name {
  font-weight: 600;
  font-size: 13px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 6px;
}
.app-logo {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: linear-gradient(135deg, var(--primary), #0096ff);
  display: flex;
  align-items: center;
  justify-content: center;
}
.titlebar-center {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  color: var(--text-3);
  font-size: 12px;
}
.titlebar-center .proj-name {
  color: var(--text-2);
  font-weight: 500;
}
.titlebar-right {
  display: flex;
  justify-self: end;
  gap: 8px;
  align-items: center;
  -webkit-app-region: no-drag;
}
.titlebar-btn {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  transition: var(--transition);
}
.titlebar-btn:hover {
  background: var(--bg-4);
  color: var(--text-1);
}
.window-controls {
  display: flex;
}
.window-control {
  width: 46px;
  height: 43px;
  display: grid;
  place-items: center;
  color: var(--text-2);
  cursor: pointer;
  transition: var(--transition);
}
.window-control:hover {
  background: var(--bg-4);
  color: var(--text-1);
}
.window-control.close:hover {
  background: #c42b1c;
  color: #fff;
}
.window-control:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
</style>
