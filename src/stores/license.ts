/**
 * SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
 * Copyright (C) 2026 魏彪毅 (weibiaoyi)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

/** 与主进程 licenseService.LicenseStatus 对应 */
export interface LicenseStatus {
  activated: boolean
  trial: boolean
  reason?: string
  licenseType?: 'buyout' | 'yearly'
  code?: string
  expiresAt?: string | null
  supportExpiresAt?: string | null
  validUntil?: string
  maxDevices?: number
  machineCode: string
}

export const useLicenseStore = defineStore('license', () => {
  const status = ref<LicenseStatus>({ activated: false, trial: true, machineCode: '' })
  const loaded = ref(false)
  const showModal = ref(false)
  const activating = ref(false)
  /** 激活成功后的庆祝页开关（由 CelebrationOverlay 消费） */
  const celebrating = ref(false)
  let watching = false

  /** 是否试用版（未激活） */
  const isTrial = computed(() => !status.value.activated)

  /** 授权到期说明文字 */
  const expiryText = computed(() => {
    const s = status.value
    if (!s.activated) return ''
    if (s.licenseType === 'buyout') return '永久授权'
    if (s.expiresAt) {
      const days = Math.ceil((Date.parse(s.expiresAt) - Date.now()) / 86400000)
      return days > 0 ? `剩余 ${days} 天` : '已过期'
    }
    return ''
  })

  async function refresh() {
    try {
      status.value = (await window.api.license.status()) as LicenseStatus
    } catch (e) {
      window.api.debug.log(`[license] 状态查询失败: ${(e as Error).message}`)
    }
    loaded.value = true
  }

  /** 激活，成功返回 true；失败抛错由调用方 toast */
  async function activate(code: string): Promise<boolean> {
    activating.value = true
    try {
      status.value = (await window.api.license.activate(code)) as LicenseStatus
      if (status.value.activated) celebrating.value = true
      return status.value.activated
    } finally {
      activating.value = false
    }
  }

  /** 解绑本机（换机场景） */
  async function deactivate(): Promise<void> {
    status.value = (await window.api.license.deactivate()) as LicenseStatus
  }

  /** 监听主进程心跳导致的状态变化（吊销/过期/恢复） */
  function watchChanges() {
    if (watching) return
    watching = true
    window.api.license.onChanged((s) => {
      status.value = s as LicenseStatus
      window.api.debug.log(`[license] 状态变更: activated=${(s as LicenseStatus).activated}`)
    })
  }

  function openModal() { showModal.value = true }

  return {
    status, loaded, showModal, activating, celebrating,
    isTrial, expiryText,
    refresh, activate, deactivate, watchChanges, openModal
  }
})
