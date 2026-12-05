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
