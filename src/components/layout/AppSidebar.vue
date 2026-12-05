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
import { RouterLink } from 'vue-router'
import { Home, Mic, Music, Clapperboard, Settings, KeyRound, BadgeCheck, MessageSquare, Sparkles } from 'lucide-vue-next'
import { useLicenseStore } from '@/stores/license'
import { systemService } from '@/services'

const license = useLicenseStore()

const navItems = [
  { to: '/', label: '首页', icon: Home },
  { to: '/voices', label: '音色库', icon: Mic },
  { to: '/music', label: '音乐库', icon: Music },
  { to: '/works', label: '我的作品', icon: Clapperboard }
]

function onFeedback() {
  systemService.openExternal('https://www.itptg.com/feedback.html')
}

function onRecommendTools() {
  systemService.openExternal('https://www.itptg.com/')
}
</script>

<template>
  <nav class="sidebar">
    <RouterLink
      v-for="item in navItems"
      :key="item.to"
      :to="item.to"
      class="nav-item"
      active-class="active"
      :exact="item.to === '/'"
    >
      <component :is="item.icon" :size="20" />
      <span>{{ item.label }}</span>
    </RouterLink>

    <div class="nav-divider" />
    <div class="nav-section-label">系统</div>

    <RouterLink to="/settings" class="nav-item" active-class="active">
      <Settings :size="20" />
      <span>设置</span>
    </RouterLink>

    <button class="nav-item" @click="onFeedback">
      <MessageSquare :size="20" />
      <span>意见反馈</span>
    </button>

    <button class="nav-item" @click="onRecommendTools">
      <Sparkles :size="20" />
      <span>推荐好用工具</span>
    </button>

    <!-- 授权入口：试用版高亮提示激活；已激活显示状态 -->
    <button
      class="nav-item nav-activate"
      :class="{ 'is-trial': license.isTrial }"
      @click="license.openModal()"
    >
      <component :is="license.isTrial ? KeyRound : BadgeCheck" :size="20" />
      <span>{{ license.isTrial ? '激活软件' : '已激活' }}</span>
    </button>

    <div class="sidebar-footer">
      <div class="avatar">T</div>
      <div>
        <div class="user-name">Teacher Li</div>
        <div class="version">v1.0.0</div>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.sidebar {
  width: 180px;
  background: var(--bg-2);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 12px 10px;
  flex-shrink: 0;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  cursor: pointer;
  transition: var(--transition);
  margin-bottom: 4px;
  font-size: 14px;
  user-select: none;
  text-decoration: none;
}
.nav-item:hover {
  background: var(--bg-4);
  color: var(--text-1);
}
.nav-item.active {
  background: var(--primary-bg);
  color: var(--primary-2);
  font-weight: 500;
}
button.nav-item {
  width: 100%;
  border: none;
  background: transparent;
  font-family: inherit;
  text-align: left;
}
.nav-activate.is-trial {
  background: var(--primary-bg);
  color: var(--primary-2);
}
.nav-divider {
  height: 1px;
  background: var(--border);
  margin: 12px 6px;
}
.nav-section-label {
  font-size: 11px;
  color: var(--text-3);
  padding: 0 14px 8px;
  letter-spacing: 1px;
}
.sidebar-footer {
  margin-top: auto;
  padding: 10px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-3);
  font-size: 12px;
}
.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: linear-gradient(135deg, #F59E0B, #EF4444);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.user-name {
  color: var(--text-2);
  font-size: 12px;
}
.version {
  font-size: 10px;
}
</style>
