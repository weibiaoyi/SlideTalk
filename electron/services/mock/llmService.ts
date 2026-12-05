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

import type { LlmMode } from '../../../src/types'

const TEMPLATES: Record<LlmMode, (text: string) => string> = {
  rewrite: (t) => `【改写】${t}\n\n（已优化表达，使语言更流畅自然，逻辑更清晰。）`,
  expand: (t) => `${t}\n\n补充说明：本页要点还可以从以下几个维度展开：\n1. 行业背景与发展趋势\n2. 核心痛点与解决方案\n3. 实施路径与预期效果\n4. 风险评估与应对策略`,
  condense: (t) => t.split(/[，。；,;.]/).filter(Boolean).slice(0, 3).join('，') + '。'
}

export function mockLlmRewrite(text: string, mode: LlmMode): Promise<string> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(TEMPLATES[mode](text))
    }, 600 + Math.random() * 800)
  })
}
