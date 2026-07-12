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
