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
