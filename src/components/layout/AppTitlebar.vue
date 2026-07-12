<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { HelpCircle } from 'lucide-vue-next'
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
      <div class="traffic-lights">
        <span class="light close" @click="onClose" title="关闭" />
        <span class="light min" @click="onMinimize" title="最小化" />
        <span class="light max" @click="onMaximize" :title="isMaximized ? '还原' : '最大化'" />
      </div>
      <div class="app-name">
        <div class="app-logo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
        </div>
        <span>PPT视频助手</span>
      </div>
    </div>
    <div class="titlebar-center">
      <span v-if="route.name === 'editor'" class="proj-name">编辑器</span>
    </div>
    <div class="titlebar-right">
      <button class="titlebar-btn" title="帮助">
        <HelpCircle :size="14" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  height: 44px;
  background: var(--bg-2);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 0 16px;
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}
.titlebar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.traffic-lights {
  display: flex;
  gap: 8px;
  -webkit-app-region: no-drag;
}
.light {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  cursor: pointer;
  transition: opacity 0.15s;
}
.light:hover { opacity: 0.8; }
.light.close { background: #FF5F57; }
.light.min { background: #FEBC2E; }
.light.max { background: #28C840; }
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
  flex: 1;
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
</style>
