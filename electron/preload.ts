import { contextBridge, ipcRenderer } from 'electron'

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
    pickDirectory: () => ipcRenderer.invoke('system:pickDirectory')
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
    openFolder: () => ipcRenderer.invoke('voice:open-folder')
  },
  exportVideo: {
    start: (projectId: string, opts: unknown) => ipcRenderer.invoke('export:video', projectId, opts),
    cancel: (projectId: string) => ipcRenderer.invoke('export:cancel', projectId),
    onProgress: (cb: (e: { projectId: string; phase: string; progress: number; message: string }) => void) => {
      const handler = (_e: unknown, data: { projectId: string; phase: string; progress: number; message: string }) => cb(data)
      ipcRenderer.on('export:progress', handler)
      return () => ipcRenderer.removeListener('export:progress', handler)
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
