import type { Project } from '../../../src/types'
import { mockParsePpt } from './pptParser'

const SEED_FILE_NAMES = [
  '市场营销策略培训.pptx',
  '产品发布会介绍.pptx',
  '新员工入职培训.pptx',
  'Q3季度财报汇报.pptx',
  'Python入门第5课.pptx',
  '团队OKR对齐会.pptx'
]

const SEED_STATUSES: Array<Project['status']> = [
  'exported', 'editing', 'exported', 'synthesizing', 'editing', 'editing'
]

const TIME_OFFSETS = [
  2 * 3600 * 1000,        // 2 小时前
  24 * 3600 * 1000,       // 1 天前
  3 * 24 * 3600 * 1000,   // 3 天前
  7 * 24 * 3600 * 1000,   // 1 周前
  14 * 24 * 3600 * 1000,  // 2 周前
  21 * 24 * 3600 * 1000   // 3 周前
]

export function generateSeedProjects(): Project[] {
  const now = Date.now()
  return SEED_FILE_NAMES.map((fileName, i) => {
    const project = mockParsePpt(`D:\\Documents\\${fileName}`)
    project.id = `seed-${i + 1}`
    project.status = SEED_STATUSES[i]
    project.createdAt = now - TIME_OFFSETS[i]
    project.updatedAt = now - TIME_OFFSETS[i]
    if (project.status === 'exported') {
      project.lastExportedAt = now - TIME_OFFSETS[i]
    }
    return project
  })
}
