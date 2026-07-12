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
