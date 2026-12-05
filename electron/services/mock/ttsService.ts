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

import type { TtsResult, VoiceConfig } from '../../../src/types'

export function mockTtsGenerate(text: string, _voice: VoiceConfig): Promise<TtsResult> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const duration = Math.max(1.5, Math.round(text.length / 4 * 10) / 10)
      resolve({
        audioUrl: `mock://tts/${Date.now()}`,
        duration,
        text
      })
    }, 800 + Math.random() * 1200)
  })
}
