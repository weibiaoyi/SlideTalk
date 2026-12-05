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
import { onMounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import AppTitlebar from '@/components/layout/AppTitlebar.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import ToastContainer from '@/components/common/ToastContainer.vue'
import ActivationModal from '@/components/license/ActivationModal.vue'
import CelebrationOverlay from '@/components/license/CelebrationOverlay.vue'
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
  // 免费权益（无限生成 PPT + 免费微软在线语音）开箱即用，启动不弹激活窗；
  // 仅在用户主动点击「激活软件」或触达付费功能时再提示（见各功能入口的拦截提示）
  await license.refresh()
  license.watchChanges()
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
    <!-- 激活成功后的全屏庆祝：烟花 + 权益逐条点亮 -->
    <CelebrationOverlay v-if="license.celebrating" @done="license.celebrating = false" />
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
