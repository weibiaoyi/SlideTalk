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

/**
 * 授权与激活（主进程）
 *
 * 职责：
 *   1. 机器码采集（MachineGuid + CPU Identifier，均来自注册表，稳定可靠）
 *   2. 激活 / 心跳 / 解绑（调用 License 服务）
 *   3. 本地 license 验签（Ed25519，公钥内嵌），防本地篡改和假服务器欺骗
 *   4. 心跳调度：每 7 天向服务端换发新签名 license，14 天离线宽限
 *
 * 存储复用 SQLite settings 表（key-value），license 篡改由签名校验兜底。
 * 服务端地址通过设置项 licenseServerUrl 可改（上线后默认改为生产地址）。
 */
import { app } from 'electron'
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import os from 'node:os'
import { settingRepo } from '../db'

// ============ 常量 ============

/** License 服务默认地址（开发环境本地；上线后改为生产地址） */
const DEFAULT_SERVER = 'https://www.itptg.com'

/**
 * Ed25519 验签公钥（raw 32 字节 base64），与 license-server 密钥对配套。
 * 服务端换密钥时必须同步更新此处并重新发版，否则所有客户端验签失败。
 */
const LICENSE_PUBLIC_KEY_B64 = 'FBFNw+fhoY49iVmFhvL9ArhZfru5jb4QPqngXjLgUiE='

const PRODUCT = 'slidetalk'

/** 心跳周期：7 天 */
const HEARTBEAT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000
/** 调度器检查间隔：1 小时 */
const SCHEDULER_TICK_MS = 60 * 60 * 1000

// settings 表存储键
const KEY_PAYLOAD = 'license_payload'
const KEY_LAST_HEARTBEAT = 'license_lastHeartbeat'
const KEY_SERVER_URL = 'licenseServerUrl'

// ============ 类型 ============

export interface LicensePayload {
  product: string
  code: string
  license_type: 'buyout' | 'yearly'
  machine_code: string
  max_devices: number
  activated_at: string | null
  expires_at: string | null
  support_expires_at: string | null
  issued_at: string
  valid_until: string
}

interface StoredLicense {
  license: LicensePayload
  signature: string
}

export interface LicenseStatus {
  /** 是否已激活且验签通过 */
  activated: boolean
  /** 试用版 = 未激活 */
  trial: boolean
  /** 未激活/验签失败原因（展示给用户） */
  reason?: string
  licenseType?: 'buyout' | 'yearly'
  code?: string
  expiresAt?: string | null
  supportExpiresAt?: string | null
  validUntil?: string
  maxDevices?: number
  machineCode: string
}

// ============ 机器码 ============

let machineCodeCache: string | null = null

/** reg query 读取注册表字符串值（同步超时 5s，失败返回 null） */
function regQuery(key: string, value: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('reg', ['query', key, '/v', value], { timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(null)
      const m = stdout.match(/REG_SZ\s+(.+)/i)
      resolve(m ? m[1].trim() : null)
    })
  })
}

/**
 * 机器码 = SHA256(MachineGuid + CPU Identifier) 前 16 位 hex
 * 两个来源均读注册表（reg.exe 系统必有，不依赖 wmic/PowerShell，避免新系统兼容问题）。
 * 变化时机：重装 Windows（MachineGuid 重生成）/ 更换 CPU。
 */
export async function getMachineCode(): Promise<string> {
  if (machineCodeCache) return machineCodeCache
  const guid = await regQuery('HKLM\\SOFTWARE\\Microsoft\\Cryptography', 'MachineGuid')
  const cpu = await regQuery('HKLM\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', 'Identifier')
  // MachineGuid 极端情况下读不到时用 hostname 兜底，避免所有机器算出同一个码
  const raw = `${guid || os.hostname()}|${cpu || ''}`
  const hash = crypto.createHash('sha256').update(raw, 'utf-8').digest('hex').toUpperCase()
  const code = `${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}`
  machineCodeCache = code
  return code
}

// ============ Ed25519 验签 ============

/** raw 32 字节 Ed25519 公钥 → SPKI DER 包装 → KeyObject */
const _pubKeyObj = (() => {
  const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')
  const der = Buffer.concat([spkiPrefix, Buffer.from(LICENSE_PUBLIC_KEY_B64, 'base64')])
  return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' })
})()

/**
 * 规范化 JSON：递归键排序 + 紧凑分隔符，与 license-server 的
 * json.dumps(sort_keys=True, separators=(",", ":")) 输出完全一致
 */
function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']'
  const obj = v as Record<string, unknown>
  return '{' + Object.keys(obj).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}'
}

/** 验签本地存储的 license。返回 null 表示有效，否则返回失败原因 */
function verifyStored(stored: StoredLicense, machineCode: string): string | null {
  const p = stored.license
  try {
    const sig = Buffer.from(stored.signature, 'base64')
    const ok = crypto.verify(null, Buffer.from(canonicalJson(p), 'utf-8'), _pubKeyObj, sig)
    if (!ok) return '授权信息校验失败，请重新激活'
  } catch {
    return '授权信息校验失败，请重新激活'
  }
  if (p.product !== PRODUCT) return '授权信息与当前产品不匹配'
  if (p.machine_code !== machineCode) return '授权与当前设备不匹配，请在本机重新激活'
  if (p.expires_at && Date.now() > Date.parse(p.expires_at)) return '授权已过期，请续费'
  // valid_until = 签发时间 + 心跳周期 + 宽限期。超过后需要联网心跳换发新签名
  if (Date.now() > Date.parse(p.valid_until)) return '授权需要联网验证，请检查网络后重启软件'
  return null
}

// ============ 本地存储 ============

export function getServerUrl(): string {
  const v = settingRepo.get(KEY_SERVER_URL)
  return (typeof v === 'string' && v) ? v : DEFAULT_SERVER
}

function loadStored(): StoredLicense | null {
  const v = settingRepo.get(KEY_PAYLOAD) as StoredLicense | undefined
  if (!v || !v.license || !v.signature) return null
  return v
}

function saveStored(s: StoredLicense): void {
  settingRepo.set(KEY_PAYLOAD, s)
  settingRepo.set(KEY_LAST_HEARTBEAT, Date.now())
}

function clearStored(): void {
  settingRepo.set(KEY_PAYLOAD, null)
  settingRepo.set(KEY_LAST_HEARTBEAT, 0)
}

// ============ 服务端通信 ============

interface ServerError extends Error {
  errorCode?: string
}

async function serverPost(path: string, body: unknown): Promise<Record<string, unknown>> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    const resp = await fetch(getServerUrl() + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null
    if (!resp.ok) {
      const err = new Error(
        (data?.message as string) || (data?.error_code as string) || `服务器错误(${resp.status})`
      ) as ServerError
      err.errorCode = data?.error_code as string | undefined
      throw err
    }
    return data || {}
  } catch (e) {
    if ((e as ServerError).errorCode) throw e
    // 网络类错误统一包装，保留"无法连接"语义（心跳宽限判断用）
    const err = new Error('无法连接激活服务器，请检查网络') as ServerError
    err.errorCode = 'NETWORK_ERROR'
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// ============ 对外接口 ============

/** 当前授权状态（渲染进程与导出闸门都用它） */
export async function getLicenseStatus(): Promise<LicenseStatus> {
  const machineCode = await getMachineCode()
  const stored = loadStored()
  const base: LicenseStatus = { activated: false, trial: true, machineCode }
  if (!stored) return base

  const reason = verifyStored(stored, machineCode)
  if (reason) return { ...base, reason }

  const p = stored.license
  return {
    activated: true,
    trial: false,
    machineCode,
    licenseType: p.license_type,
    code: p.code,
    expiresAt: p.expires_at,
    supportExpiresAt: p.support_expires_at,
    validUntil: p.valid_until,
    maxDevices: p.max_devices,
  }
}

/** 激活：成功后本地保存签名 license */
export async function activateLicense(code: string): Promise<LicenseStatus> {
  const trimmed = code.trim().toUpperCase()
  if (!trimmed) throw new Error('请输入激活码')
  const machineCode = await getMachineCode()
  const resp = await serverPost('/api/license/activate', {
    code: trimmed,
    machine_code: machineCode,
    app_version: app.getVersion(),
    device_name: os.hostname(),
  })
  saveStored({ license: resp['license'] as LicensePayload, signature: resp['signature'] as string })
  return getLicenseStatus()
}

/** 解绑本机（换机场景）：先通知服务端，无论成败都清除本地授权 */
export async function deactivateLicense(): Promise<LicenseStatus> {
  const stored = loadStored()
  if (stored) {
    try {
      await serverPost('/api/license/deactivate', {
        code: stored.license.code,
        machine_code: await getMachineCode(),
      })
    } catch { /* 服务端不可达也照常清除本地；服务端设备仍占位，下次激活幂等恢复 */ }
  }
  clearStored()
  return getLicenseStatus()
}

/** 心跳：换发新签名 license。服务端明确拒绝（吊销/过期/设备不匹配）时清除本地授权 */
async function heartbeatInternal(): Promise<LicenseStatus | null> {
  const stored = loadStored()
  if (!stored) return null
  try {
    const resp = await serverPost('/api/license/heartbeat', {
      code: stored.license.code,
      machine_code: await getMachineCode(),
      app_version: app.getVersion(),
    })
    saveStored({ license: resp['license'] as LicensePayload, signature: resp['signature'] as string })
  } catch (e) {
    const err = e as ServerError
    const fatal = ['CODE_REVOKED', 'LICENSE_EXPIRED', 'INVALID_CODE', 'DEVICE_NOT_FOUND']
    if (fatal.includes(err.errorCode || '')) {
      clearStored()
    }
    // 网络失败：保留本地授权，靠 valid_until 宽限窗口
  }
  return getLicenseStatus()
}

/**
 * 启动心跳调度器（main.ts whenReady 时调用一次）
 * - 启动后 8 秒首次检查
 * - 每小时检查一次：距上次心跳满 7 天，或本地签名已过 valid_until → 心跳
 * - 状态变化通过 notify 回调推给渲染进程（license:changed）
 */
export function startLicenseScheduler(notify: (s: LicenseStatus) => void): void {
  const tick = async () => {
    try {
      const stored = loadStored()
      if (!stored) return
      const last = Number(settingRepo.get(KEY_LAST_HEARTBEAT) || 0)
      const need = Date.now() - last >= HEARTBEAT_INTERVAL_MS
      const stale = Date.now() > Date.parse(stored.license.valid_until)
      if (need || stale) {
        const s = await heartbeatInternal()
        if (s) notify(s)
      }
    } catch { /* 调度器内错误不打断应用 */ }
  }
  setTimeout(() => { tick() }, 8000)
  setInterval(() => { tick() }, SCHEDULER_TICK_MS)
}
