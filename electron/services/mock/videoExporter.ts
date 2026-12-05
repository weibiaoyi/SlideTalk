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

import { BrowserWindow } from 'electron'
import type { ExportProgress, ExportResult } from '../../../src/types'

const PHASES: Array<{ phase: ExportProgress['phase']; label: string; weight: number }> = [
  { phase: 'voice', label: '正在生成语音', weight: 0.3 },
  { phase: 'frame', label: '正在合成画面', weight: 0.3 },
  { phase: 'mix', label: '正在混音', weight: 0.2 },
  { phase: 'output', label: '正在输出文件', weight: 0.2 }
]

const runningTasks = new Map<string, boolean>()

export async function mockExportVideo(
  win: BrowserWindow,
  projectId: string,
  _opts: unknown
): Promise<ExportResult> {
  runningTasks.set(projectId, true)

  for (const { phase, label, weight } of PHASES) {
    if (!runningTasks.get(projectId)) {
      return { success: false, error: '用户取消导出' }
    }
    const steps = 10
    for (let i = 1; i <= steps; i++) {
      if (!runningTasks.get(projectId)) {
        return { success: false, error: '用户取消导出' }
      }
      await new Promise((r) => setTimeout(r, 120))
      const progress = Math.round(((i / steps) * weight) * 100) / 100
      const payload: ExportProgress = {
        projectId,
        phase,
        progress,
        message: `${label}（${i}/${steps}）`
      }
      win.webContents.send('export:progress', payload)
    }
  }

  runningTasks.delete(projectId)
  return {
    success: true,
    filePath: `C:\\Users\\Videos\\${projectId}-mock.mp4`,
    fileSize: 52_428_800,
    duration: 245
  }
}

export function mockCancelExport(projectId: string): boolean {
  runningTasks.set(projectId, false)
  return true
}
