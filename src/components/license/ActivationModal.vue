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

async function onActivate() {
  errorMsg.value = ''
  if (!code.value.trim()) {
    errorMsg.value = '请输入激活码'
    return
  }
  try {
    const ok = await license.activate(code.value)
    if (ok) {
      toast.success('激活成功，已解锁完整版')
      code.value = ''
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
        <p>当前为<strong>试用版</strong>：导出视频带水印，且最多导出前 5 页。</p>
        <p>激活后解锁：无限页数导出、无水印、全部音色与后续版本更新。</p>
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
      <p class="hint">购买激活码请联系客服；换机时可自助解绑或凭机器码联系客服处理。</p>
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
