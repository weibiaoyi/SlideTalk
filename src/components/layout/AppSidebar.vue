<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Home, Mic, Music, Settings } from 'lucide-vue-next'

const navItems = [
  { to: '/', label: '首页', icon: Home },
  { to: '/voices', label: '音色库', icon: Mic },
  { to: '/music', label: '音乐库', icon: Music }
]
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
