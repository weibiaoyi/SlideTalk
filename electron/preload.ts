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

import { contextBridge, ipcRenderer, webUtils } from 'electron'

const api = {
  // 窗口控制
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized')
  },
  // 设置
  settings: {
    get: (key: string) => ipcRenderer.invoke('settings:get', key),
    set: (key: string, value: unknown) => ipcRenderer.invoke('settings:set', key, value),
    getAll: () => ipcRenderer.invoke('settings:getAll')
  },
  // 系统
  system: {
    openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
    openPath: (p: string) => ipcRenderer.invoke('system:openPath', p),
    pickFile: (filters?: Electron.FileFilter[]) => ipcRenderer.invoke('system:pickFile', filters),
    pickDirectory: () => ipcRenderer.invoke('system:pickDirectory'),
    // PPT 引擎检测（Office / WPS / LibreOffice 是否安装，导入 PPT 前提示用户）
    checkPptEngines: (): Promise<{ powerpoint: boolean; wps: boolean; libreoffice: boolean }> =>
      ipcRenderer.invoke('system:checkPptEngines'),
    // 拖拽导入：Electron 32+ 已移除 File.path，取本地文件路径必须走 webUtils
    getPathForFile: (file: File) => webUtils.getPathForFile(file)
  },
  // Python 后端
  backend: {
    url: () => ipcRenderer.invoke('backend:url') as Promise<string>,
    status: () => ipcRenderer.invoke('backend:status') as Promise<{ running: boolean; url: string; error: string }>,
    restart: () => ipcRenderer.invoke('backend:restart') as Promise<{ success: boolean; error?: string }>,
    logPath: () => ipcRenderer.invoke('backend:logPath') as Promise<string>,
    openLog: () => ipcRenderer.invoke('backend:openLog') as Promise<void>,
  },
  // 工程
  project: {
    list: () => ipcRenderer.invoke('project:list'),
    get: (id: string) => ipcRenderer.invoke('project:get', id),
    save: (p: unknown) => ipcRenderer.invoke('project:save', p),
    delete: (id: string) => ipcRenderer.invoke('project:delete', id),
    openFolder: () => ipcRenderer.invoke('project:openFolder')
  },
  // 业务接口（main 转发到后端）
  ppt: {
    parse: (filePath: string) => ipcRenderer.invoke('ppt:parse', filePath)
  },
  tts: {
    generate: (text: string, voice: unknown, refAudioPath?: string, refText?: string) =>
      ipcRenderer.invoke('tts:generate', text, voice, refAudioPath, refText)
  },
  llm: {
    rewrite: (text: string, mode: string) => ipcRenderer.invoke('llm:rewrite', text, mode)
  },
  music: {
    import: (filePath: string) => ipcRenderer.invoke('music:import', filePath),
    load: () => ipcRenderer.invoke('music:load'),
    save: (musicList: unknown[]) => ipcRenderer.invoke('music:save', musicList),
    deleteAudio: (filePath: string) => ipcRenderer.invoke('music:delete-audio', filePath),
  },
  voice: {
    load: () => ipcRenderer.invoke('voice:load'),
    save: (voices: unknown[]) => ipcRenderer.invoke('voice:save', voices),
    importAudio: () => ipcRenderer.invoke('voice:import-audio'),
    deleteAudio: (filePath: string) => ipcRenderer.invoke('voice:delete-audio', filePath),
    openFolder: () => ipcRenderer.invoke('voice:open-folder'),
    // 声音克隆审计日志（合规：谁、什么时候、克隆哪个音色）
    logClone: (info: unknown) => ipcRenderer.invoke('voice:log-clone', info)
  },
  exportVideo: {
    start: (projectId: string, opts: unknown) => ipcRenderer.invoke('export:video', projectId, opts),
    cancel: (projectId: string) => ipcRenderer.invoke('export:cancel', projectId),
    checkPowerPoint: (): Promise<{ powerPoint: boolean; script: boolean }> =>
      ipcRenderer.invoke('export:checkPowerPoint'),
    onProgress: (cb: (e: { projectId: string; phase: string; progress: number; message: string; step?: string; index?: number; total?: number }) => void) => {
      const handler = (_e: unknown, data: { projectId: string; phase: string; progress: number; message: string; step?: string; index?: number; total?: number }) => cb(data)
      ipcRenderer.on('export:progress', handler)
      return () => ipcRenderer.removeListener('export:progress', handler)
    }
  },
  // 我的作品（导出记录）
  works: {
    list: () => ipcRenderer.invoke('works:list'),
    delete: (id: string, deleteFile: boolean) => ipcRenderer.invoke('works:delete', id, deleteFile),
    reveal: (id: string) => ipcRenderer.invoke('works:reveal', id)
  },
  // 授权与激活
  license: {
    status: () => ipcRenderer.invoke('license:status'),
    machineCode: () => ipcRenderer.invoke('license:machineCode'),
    activate: (code: string) => ipcRenderer.invoke('license:activate', code),
    deactivate: () => ipcRenderer.invoke('license:deactivate'),
    onChanged: (cb: (s: unknown) => void) => {
      const handler = (_e: unknown, s: unknown) => cb(s)
      ipcRenderer.on('license:changed', handler)
      return () => ipcRenderer.removeListener('license:changed', handler)
    }
  },
  // 自动更新
  updater: {
    info: () => ipcRenderer.invoke('update:info'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onEvent: (cb: (e: {
      type: 'checking' | 'available' | 'not-available' | 'progress' | 'downloaded' | 'error' | 'portable-available'
      version?: string
      percent?: number
      transferred?: number
      total?: number
      bytesPerSecond?: number
      message?: string
      downloadUrl?: string
    }) => void) => {
      const handler = (_e: unknown, d: unknown) => cb(d as Parameters<typeof cb>[0])
      ipcRenderer.on('update:event', handler)
      return () => ipcRenderer.removeListener('update:event', handler)
    }
  },
  // 主题变化通知
  theme: {
    onChanged: (cb: (e: { shouldUseDarkColors: boolean }) => void) => {
      const handler = (_e: unknown, data: { shouldUseDarkColors: boolean }) => cb(data)
      ipcRenderer.on('theme:changed', handler)
      return () => ipcRenderer.removeListener('theme:changed', handler)
    }
  },
  // 前端调试日志（写入 python-backend.log，绕过 DevTools）
  debug: {
    log: (msg: string) => ipcRenderer.send('debug:log', msg)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type ElectronAPI = typeof api
