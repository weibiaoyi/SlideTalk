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

// 服务统一出口
//
// 主进程通过这里访问 PPT 解析、TTS、LLM、视频导出等业务能力。
// 当前 MVP 阶段直接导出 mock 实现；未来真实实现就绪后，在此处按 env 切换：
//
//   const useReal = process.env.PPTVIDEO_USE_REAL === '1'
//   export const parsePpt = useReal ? realParsePpt : mockParsePpt
//
// 这样 main.ts 不需要感知具体实现，切换成本只在本文件内。

export { mockParsePpt } from './mock/pptParser'
export { mockTtsGenerate } from './mock/ttsService'
export { mockLlmRewrite } from './mock/llmService'
export { mockExportVideo, mockCancelExport } from './mock/videoExporter'
export { generateSeedProjects } from './mock/seedData'
