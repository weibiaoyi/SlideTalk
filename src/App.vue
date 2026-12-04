<script setup lang="ts">
import { onMounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import AppTitlebar from '@/components/layout/AppTitlebar.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import ToastContainer from '@/components/common/ToastContainer.vue'
import ActivationModal from '@/components/license/ActivationModal.vue'
import { useSettingsStore } from '@/stores/settings'
import { useLicenseStore } from '@/stores/license'

const route = useRoute()
const settings = useSettingsStore()
const license = useLicenseStore()
const showSidebar = computed(() => route.meta.showSidebar !== false)

onMounted(async () => {
  // 启动探针：页面加载就立即写日志，验证 window.api.debug 是否生效
  try {
    window.api.debug.log('[app] onMounted: 页面已加载, window.api.debug 可用')
  } catch (e) {
    // 如果 window.api.debug 不存在，写一个明显的错误标记
    try {
      window.api.debug.log(`[app] onMounted: ERROR - ${(e as Error).message}`)
    } catch {
      // window.api 整个都没有，说明 preload 没加载
    }
  }
  await settings.load()
  settings.applyTheme(settings.theme)
  settings.setupSystemThemeListener()

  // 授权状态：启动即加载 + 监听主进程心跳状态变化
  await license.refresh()
  license.watchChanges()
  // 首次运行未激活时自动弹一次激活窗（只提示一次，不打扰试用）
  if (!license.status.activated && !localStorage.getItem('licensePromptShown')) {
    localStorage.setItem('licensePromptShown', '1')
    license.openModal()
  }
})
</script>

<template>
  <div class="app">
    <AppTitlebar />
    <div class="main">
      <AppSidebar v-if="showSidebar" />
      <main class="content">
        <RouterView v-slot="{ Component }">
          <Transition name="fade" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </main>
    </div>
    <ActivationModal />
    <ToastContainer />
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}
.main {
  flex: 1;
  display: flex;
  overflow: hidden;
}
.content {
  flex: 1;
  overflow: hidden;
  position: relative;
  background: var(--bg-1);
}
.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
