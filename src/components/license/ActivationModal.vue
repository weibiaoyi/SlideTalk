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
import { ref, computed } from 'vue'
import { Copy, KeyRound, BadgeCheck, ShieldOff } from 'lucide-vue-next'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import { useLicenseStore } from '@/stores/license'
import { useToast } from '@/composables/useToast'

const license = useLicenseStore()
const toast = useToast()

const code = ref('')
const errorMsg = ref('')

const status = computed(() => license.status)
const isTrial = computed(() => license.isTrial)

function copyMachineCode() {
  navigator.clipboard.writeText(status.value.machineCode).then(() => {
    toast.success('机器码已复制')
  })
}

/** 复制联系方式（微信/邮箱），带 toast 反馈 */
function copyText(text: string, label: string) {
  navigator.clipboard.writeText(text).then(() => {
    toast.success(`已复制${label}`)
  }).catch(() => {
    toast.error('复制失败，请手动选择复制')
  })
}

function openWebsite() {
  window.api.system.openExternal('https://ppt.itptg.com/')
}

async function onActivate() {
  errorMsg.value = ''
  if (!code.value.trim()) {
    errorMsg.value = '请输入激活码'
    return
  }
  try {
    const ok = await license.activate(code.value)
    if (ok) {
      // 庆祝页（CelebrationOverlay）接管成功反馈，关掉激活弹窗避免叠层
      code.value = ''
      license.showModal = false
    } else {
      errorMsg.value = status.value.reason || '激活失败，请检查激活码'
    }
  } catch (e) {
    errorMsg.value = (e as Error).message
  }
}

async function onDeactivate() {
  try {
    await license.deactivate()
    toast.info('已解绑本机，可在新设备上激活')
  } catch (e) {
    toast.error((e as Error).message)
  }
}

function fmtDate(s?: string | null): string {
  if (!s) return '-'
  const d = new Date(s)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <BaseModal v-model="license.showModal" :title="isTrial ? '激活软件' : '授权信息'" :width="460">
    <!-- 试用版：输入激活码 -->
    <div v-if="isTrial" class="activate-form">
      <div class="trial-tip">
        <p><strong>免费版开箱即用</strong>：无限创建项目、生成讲解语音（含免费微软在线语音）。</p>
        <p>激活后解锁：无水印导出、声音克隆与第三方集成等高级功能。</p>
      </div>

      <div class="field">
        <label>激活码</label>
        <BaseInput
          v-model="code"
          placeholder="ST-XXXXX-XXXXX-XXXXX"
          @enter="onActivate"
        />
      </div>

      <div v-if="errorMsg" class="error">{{ errorMsg }}</div>

      <BaseButton variant="primary" class="btn-activate" :loading="license.activating" @click="onActivate">
        <KeyRound :size="14" />
        激活
      </BaseButton>

      <div class="machine-row">
        <span class="label">本机机器码</span>
        <code>{{ status.machineCode }}</code>
        <button class="copy-btn" title="复制" @click="copyMachineCode"><Copy :size="13" /></button>
      </div>

      <!-- 购买激活码联系方式（醒目展示，与设置-关于一致） -->
      <div class="contact-card">
        <div class="contact-title">购买激活码，请联系</div>
        <div class="contact-item">
          <span class="ci-label">微信</span>
          <code class="ci-value">m743106215</code>
          <button class="copy-btn" title="复制微信" @click="copyText('m743106215', '微信号')"><Copy :size="13" /></button>
        </div>
        <div class="contact-item">
          <span class="ci-label">邮箱</span>
          <code class="ci-value">18210493942@163.com</code>
          <button class="copy-btn" title="复制邮箱" @click="copyText('18210493942@163.com', '邮箱')"><Copy :size="13" /></button>
        </div>
        <div class="contact-item">
          <span class="ci-label">官网</span>
          <span class="ci-link" @click="openWebsite">ppt.itptg.com</span>
        </div>
      </div>
      <p class="hint">换机时可自助解绑或凭机器码联系客服处理。</p>
    </div>

    <!-- 已激活：展示授权信息 -->
    <div v-else class="activated">
      <div class="ok-row">
        <BadgeCheck :size="40" class="ok-icon" />
        <div>
          <div class="ok-title">{{ status.licenseType === 'buyout' ? '永久授权' : '年费授权' }}</div>
          <div class="ok-sub">{{ license.expiryText }}</div>
        </div>
      </div>

      <div class="info-grid">
        <div class="info-item">
          <span class="label">激活码</span>
          <code>{{ status.code }}</code>
        </div>
        <div class="info-item">
          <span class="label">授权类型</span>
          <span>{{ status.licenseType === 'buyout' ? '买断版' : '年费版' }}</span>
        </div>
        <div class="info-item">
          <span class="label">到期时间</span>
          <span>{{ status.expiresAt ? fmtDate(status.expiresAt) : '永久有效' }}</span>
        </div>
        <div class="info-item">
          <span class="label">更新支持</span>
          <span>{{ status.supportExpiresAt ? fmtDate(status.supportExpiresAt) : '-' }}</span>
        </div>
        <div class="info-item">
          <span class="label">设备数</span>
          <span>{{ status.maxDevices ?? '-' }} 台</span>
        </div>
        <div class="info-item">
          <span class="label">本机机器码</span>
          <code>{{ status.machineCode }}</code>
        </div>
      </div>

      <div class="footer-actions">
        <BaseButton variant="danger" size="sm" @click="onDeactivate">
          <ShieldOff :size="14" />
          解绑本机（换机用）
        </BaseButton>
      </div>
      <p class="hint">解绑后本机恢复试用版，激活码可在新设备上重新激活。</p>
    </div>
  </BaseModal>
</template>

<style scoped>
.trial-tip {
  background: var(--primary-bg);
  border-radius: var(--radius-sm);
  padding: 10px 14px;
  font-size: 12px;
  line-height: 1.8;
  color: var(--text-2);
  margin-bottom: 16px;
}
.trial-tip strong { color: var(--primary-2); }
.field { margin-bottom: 12px; }
.field label {
  display: block;
  font-size: 12px;
  color: var(--text-3);
  margin-bottom: 6px;
}
.error {
  color: var(--danger);
  font-size: 12px;
  margin-bottom: 12px;
}
.btn-activate {
  width: 100%;
  margin-bottom: 16px;
}
.machine-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
}
.machine-row code {
  background: var(--bg-3);
  padding: 3px 8px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-size: 12px;
  letter-spacing: 1px;
}
.copy-btn {
  display: flex;
  align-items: center;
  color: var(--text-3);
  cursor: pointer;
  padding: 3px;
  border-radius: var(--radius-sm);
  transition: var(--transition);
}
.copy-btn:hover { color: var(--text-1); background: var(--bg-4); }
/* 购买激活码联系方式卡片（醒目） */
.contact-card {
  background: var(--bg-3);
  border: 1px solid var(--primary-2);
  border-radius: var(--radius-sm);
  padding: 10px 14px;
  margin-top: 14px;
}
.contact-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--primary-2);
  margin-bottom: 8px;
}
.contact-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 3px 0;
}
.ci-label {
  width: 34px;
  color: var(--text-3);
  flex-shrink: 0;
}
.ci-value {
  background: var(--bg-4);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  color: var(--text-1);
  font-size: 12px;
  letter-spacing: 0.5px;
}
.ci-link {
  color: var(--primary-2);
  cursor: pointer;
  font-size: 12px;
  text-decoration: underline;
}
.ci-link:hover { color: var(--primary); }
.hint {
  margin-top: 10px;
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.6;
}

.activated .ok-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 18px;
}
.ok-icon { color: #22c55e; }
.ok-title { font-size: 16px; font-weight: 600; color: var(--text-1); }
.ok-sub { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 16px;
  margin-bottom: 16px;
}
.info-item { display: flex; flex-direction: column; gap: 3px; }
.info-item .label { font-size: 11px; color: var(--text-3); }
.info-item code {
  font-size: 12px;
  color: var(--text-2);
  word-break: break-all;
}
.info-item span { font-size: 12px; color: var(--text-2); }
.footer-actions { display: flex; justify-content: flex-end; }
</style>
