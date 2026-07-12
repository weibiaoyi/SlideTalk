// 跨进程共享类型契约
//
// 主进程（electron/）和渲染端（src/）共用的 IPC 通道名、payload 类型集中放这里。
// 当前 preload.ts 末尾导出的 ElectronAPI 类型是前端调用的契约源，
// 复杂的 IPC payload 结构（如导出进度事件、TTS 参数等）后续应抽到这里，
// 让两端引用同一份定义，避免类型漂移。

export interface ExportProgressEvent {
  projectId: string
  phase: string
  progress: number
  message: string
}

export interface ThemeChangedEvent {
  shouldUseDarkColors: boolean
}
