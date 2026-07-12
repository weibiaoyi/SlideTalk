import type { Project, TtsResult, VoiceConfig, ExportOptions, ExportProgress, ExportResult, LlmMode, Music } from '@/types'

// 渲染层 Service：封装 window.api 调用，提供类型安全接口
// main 进程 IPC handler 转发到真实后端

export const projectService = {
  list: (): Promise<Project[]> => window.api.project.list() as Promise<Project[]>,
  save: (p: Project): Promise<boolean> => window.api.project.save(p),
  delete: (id: string): Promise<boolean> => window.api.project.delete(id),
  openFolder: (): Promise<boolean> => window.api.project.openFolder()
}

export const pptService = {
  parse: (filePath: string): Promise<Project> => window.api.ppt.parse(filePath) as Promise<Project>
}

export const ttsService = {
  generate: (text: string, voice: VoiceConfig, refAudioPath?: string, refText?: string): Promise<TtsResult> =>
    window.api.tts.generate(text, voice, refAudioPath, refText) as Promise<TtsResult>
}

export const llmService = {
  rewrite: (text: string, mode: LlmMode): Promise<string> =>
    window.api.llm.rewrite(text, mode) as Promise<string>
}

export const musicService = {
  import: (filePath: string): Promise<{ url: string; filePath: string; size: number; format: string; name: string }> =>
    window.api.music.import(filePath) as Promise<{ url: string; filePath: string; size: number; format: string; name: string }>
}

export const exportService = {
  start: (projectId: string, opts: ExportOptions): Promise<ExportResult> =>
    window.api.exportVideo.start(projectId, opts) as Promise<ExportResult>,
  cancel: (projectId: string): Promise<boolean> => window.api.exportVideo.cancel(projectId),
  onProgress: (cb: (e: ExportProgress) => void): (() => void) =>
    window.api.exportVideo.onProgress(cb)
}

export const systemService = {
  openExternal: (url: string) => window.api.system.openExternal(url),
  openPath: (p: string) => window.api.system.openPath(p),
  pickFile: (filters?: Electron.FileFilter[]) => window.api.system.pickFile(filters),
  pickDirectory: () => window.api.system.pickDirectory()
}

export const windowService = {
  minimize: () => window.api.window.minimize(),
  maximize: () => window.api.window.maximize(),
  close: () => window.api.window.close(),
  isMaximized: () => window.api.window.isMaximized() as Promise<boolean>
}
