import { app, BrowserWindow, nativeTheme, ipcMain, dialog, shell, protocol, net } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { generateSeedProjects } from './services/mock/seedData'
import { initDb, projectRepo, voiceRepo, musicRepo, settingRepo, workRepo } from './db'
import { startBackend, stopBackend, getBackendUrl, isBackendRunning, getLastError, getLogPath } from './services/pythonService'
import { startTtsServer, stopTtsServer } from './services/ttsServerService'
import * as backend from './services/real/backendClient'
import { getMachineCode, getLicenseStatus, activateLicense, deactivateLicense, startLicenseScheduler, TRIAL_MAX_SLIDES } from './services/licenseService'
import { startUpdateService, checkForUpdates, getUpdateInfo, installUpdate } from './services/updateService'

// 部分 IDE（Trae/VSCode 等 Electron 应用）会把 ELECTRON_FORCE_IS_PACKAGED 透传给子进程，
// 导致 dev 模式被误判为打包环境（找不到 .venv 后端）。按真实启动方式修正。
if (process.defaultApp === true) {
  delete process.env.ELECTRON_FORCE_IS_PACKAGED
}

// ============ works:// 私有协议（"我的作品"视频/缩略图播放） ============
// 渲染进程通过 works://video/<id> 播放视频、works://thumb/<id> 显示缩略图；
// 协议处理器只允许访问 exports 表中登记过的文件，避免任意本地文件读取。
// stream: true 使视频元素支持 Range 请求（拖动进度条）。
protocol.registerSchemesAsPrivileged([
  { scheme: 'works', privileges: { standard: true, secure: true, stream: true } }
])

// ============ 设置存储（SQLite settings 表，替代原 settings.json） ============
type StoreData = Record<string, unknown>
const SETTINGS_DEFAULTS: StoreData = {
  theme: 'system',
  autoSave: true,
  autoSaveInterval: 5,
  launchAtLogin: false,
  rememberWindowState: true,
  defaultExportPath: '',
  cachePath: '',
  renderThreads: 'auto',
  hardwareAccel: true,
  keepTempFiles: false,
  // LLM 配置
  llmApiKey: '',
  llmApiBase: 'https://api.siliconflow.cn/v1',
  llmModel: 'deepseek-ai/DeepSeek-V3',
  // TTS 配置（OmniVoice 服务地址，由用户在设置页配置）
  ttsEndpoint: 'http://localhost:8002',
  ttsRefAudioPath: '',
  ttsRefText: '',
  ttsLanguage: 'zh',
  localServicePort: 7878,
  windowBounds: { width: 1440, height: 900, x: undefined, y: undefined }
}

const store = {
  get<T = unknown>(key: string): T {
    const v = settingRepo.get(key)
    return (v === undefined ? SETTINGS_DEFAULTS[key] : v) as T
  },
  set(key: string, value: unknown) {
    settingRepo.set(key, value)
  },
  getAll(): StoreData {
    return { ...SETTINGS_DEFAULTS, ...settingRepo.all() }
  }
}

let mainWindow: BrowserWindow | null = null

function createWindow() {
  const bounds = store.get('windowBounds') as { width: number; height: number; x?: number; y?: number }
  mainWindow = new BrowserWindow({
    width: bounds?.width || 1440,
    height: bounds?.height || 900,
    x: bounds?.x,
    y: bounds?.y,
    minWidth: 1200,
    minHeight: 720,
    show: false,
    backgroundColor: '#16161A',
    titleBarStyle: 'hidden',
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('close', () => {
    if (mainWindow && store.get('rememberWindowState')) {
      const [width, height] = mainWindow.getSize()
      const [x, y] = mainWindow.getPosition()
      store.set('windowBounds', { width, height, x, y })
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else if (!app.isPackaged) {
    // dev 模式但 ELECTRON_RENDERER_URL 未设置（vite-plugin-electron 配置问题）
    // fallback 到 vite dev server 默认地址
    debugLogMain('[createWindow] ELECTRON_RENDERER_URL 未设置, fallback 到 http://localhost:5173')
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // 阻止拖拽文件进窗口时导航到 file://（默认行为会导致页面白屏）
  // 仅放行 vite dev server 自身页面，其余导航一律拦截
  const appUrl = process.env['ELECTRON_RENDERER_URL'] || ''
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!appUrl || !url.startsWith(appUrl)) {
      event.preventDefault()
      debugLogMain(`[createWindow] 已阻止页面导航: ${url}`)
    }
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

app.whenReady().then(async () => {
  // 初始化 SQLite（打开库、建表、旧 JSON 数据自动迁移）
  initDb()
  nativeTheme.themeSource = (store.get('theme') as 'system' | 'light' | 'dark') || 'system'

  // works:// 协议处理器：按作品 id 服务视频/缩略图文件（仅限 exports 表登记的路径）
  protocol.handle('works', (request) => {
    const url = new URL(request.url)
    const kind = url.hostname // 'video' | 'thumb'
    const id = decodeURIComponent(url.pathname.replace(/^\//, ''))
    const rec = workRepo.get(id)
    if (!rec) return new Response(null, { status: 404 })
    const p = kind === 'thumb' ? rec.thumbPath : rec.filePath
    if (!p || !fs.existsSync(p)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(p).toString())
  })

  await seedProjectsIfEmpty()
  createWindow()

  // 异步启动 Python 后端（不阻塞窗口显示）
  startBackend().catch((e) => {
    console.error('[main] Python 后端启动失败:', e)
  })

  // 启动授权心跳调度器（7 天心跳 + 14 天宽限），状态变化推送给渲染进程
  startLicenseScheduler((status) => {
    mainWindow?.webContents.send('license:changed', status)
  })

  // 自动更新：启动 10 秒后静默检查（安装版 electron-updater；便携版比对 latest.yml 提示手动下载）
  startUpdateService((e) => {
    mainWindow?.webContents.send('update:event', e)
  })

  // 异步启动 OmniVoice 便携版 TTS 服务（端口取自 ttsEndpoint 配置，默认 8002）
  // 引擎切到微软在线（edge/azure）时不启动本地服务，省内存、启动更快
  // 端口被占用（用户自起服务）或便携包缺失时静默跳过，不阻塞应用
  const ttsEngine = getTtsEngine()
  if (ttsEngine === 'omnivoice') {
    const ttsEndpoint = (store.get('ttsEndpoint') as string) || 'http://localhost:8002'
    try {
      const ttsPort = Number(new URL(ttsEndpoint).port) || 8002
      startTtsServer(ttsPort).catch((e) => {
        console.error('[main] TTS 服务启动失败:', e)
      })
    } catch {
      console.error('[main] ttsEndpoint 配置无效:', ttsEndpoint)
    }
  } else {
    console.log(`[main] TTS 引擎为 ${ttsEngine}（微软在线），跳过本地 OmniVoice 服务启动`)
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// 退出前关闭 Python 后端（before-quit: 最早退出钩子，确保 taskkill 有时间执行）
app.on('before-quit', () => {
  stopBackend()
  stopTtsServer()
})

// will-quit 兜底：在所有窗口关闭后、应用真正退出前再调一次
// 防止 before-quit 未触发（如 cmd+Q 直接退出、系统关机）导致后端进程残留
app.on('will-quit', () => {
  stopBackend()
  stopTtsServer()
})

// 进程信号兜底：Ctrl+C、IDE 停止按钮、kill 命令等场景
// 不依赖 Electron 事件，直接在 Node 层清理后端
process.on('SIGINT', () => {
  stopBackend()
  stopTtsServer()
  process.exit(0)
})
process.on('SIGTERM', () => {
  stopBackend()
  stopTtsServer()
  process.exit(0)
})
// Electron 主进程未捕获异常时也尝试清理后端，避免孤儿进程
process.on('uncaughtException', (err) => {
  console.error('[main] uncaughtException:', err)
  stopBackend()
  stopTtsServer()
  process.exit(1)
})

nativeTheme.on('updated', () => {
  mainWindow?.webContents.send('theme:changed', {
    shouldUseDarkColors: nativeTheme.shouldUseDarkColors
  })
})

// ============ IPC: 窗口控制 ============
ipcMain.on('window:minimize', () => mainWindow?.minimize())
ipcMain.on('window:maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize()
  else mainWindow?.maximize()
})
ipcMain.on('window:close', () => mainWindow?.close())
ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false)

// ============ IPC: 设置 ============
ipcMain.handle('settings:get', (_e, key: string) => store.get(key))
ipcMain.handle('settings:set', (_e, key: string, value: unknown) => {
  store.set(key, value)
  if (key === 'theme') {
    nativeTheme.themeSource = value as 'system' | 'light' | 'dark'
  }
  return true
})
ipcMain.handle('settings:getAll', () => store.getAll())

// ============ IPC: 授权与激活 ============
ipcMain.handle('license:status', () => getLicenseStatus())
ipcMain.handle('license:machineCode', () => getMachineCode())
ipcMain.handle('license:activate', async (_e, code: string) => {
  const status = await activateLicense(code)
  mainWindow?.webContents.send('license:changed', status)
  return status
})
ipcMain.handle('license:deactivate', async () => {
  const status = await deactivateLicense()
  mainWindow?.webContents.send('license:changed', status)
  return status
})

// ============ IPC: 自动更新 ============
ipcMain.handle('update:info', () => getUpdateInfo())
ipcMain.handle('update:check', () => checkForUpdates())
ipcMain.handle('update:install', () => installUpdate())

// ============ IPC: 系统 ============
ipcMain.handle('system:openExternal', (_e, url: string) => shell.openExternal(url))
ipcMain.handle('system:openPath', (_e, p: string) => shell.openPath(p))
ipcMain.handle('system:pickFile', async (_e, filters?: Electron.FileFilter[]) => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: filters || [
      { name: 'PPT / PDF 文件', extensions: ['ppt', 'pptx', 'pdf'] }
    ]
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})
ipcMain.handle('system:pickDirectory', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

// ============ IPC: Python 后端状态 ============
ipcMain.handle('backend:url', () => getBackendUrl())
ipcMain.handle('backend:status', () => ({
  running: isBackendRunning(),
  url: getBackendUrl(),
  error: getLastError(),
}))
ipcMain.handle('backend:restart', async () => {
  stopBackend()
  try {
    await startBackend()
    return { success: true }
  } catch (e) {
    return { success: false, error: (e as Error).message }
  }
})
ipcMain.handle('backend:logPath', () => getLogPath())
ipcMain.handle('backend:openLog', () => {
  shell.openPath(getLogPath())
})

// ============ IPC: 前端调试日志（写入 python-backend.log） ============
ipcMain.on('debug:log', (_e, msg: string) => {
  try {
    const line = `[${new Date().toISOString()}] [renderer] ${msg}\n`
    fs.appendFileSync(getLogPath(), line, 'utf8')
    // 同时输出到终端，方便排查
    console.log(`[renderer] ${msg}`)
  } catch (e) {
    console.error('[debug:log] 写入失败:', e)
  }
})

// ============ IPC: 音色库存储 ============
const voicesDir = path.join(app.getPath('userData'), 'voices')
if (!fs.existsSync(voicesDir)) {
  fs.mkdirSync(voicesDir, { recursive: true })
}

// ============ IPC: 音乐库存储 ============
const musicDir = path.join(app.getPath('userData'), 'music')
if (!fs.existsSync(musicDir)) {
  fs.mkdirSync(musicDir, { recursive: true })
}

// ============ FFmpeg 辅助：参考音频时长检测与裁剪 ============
// 参考音频超过此时长（秒）将自动裁剪，避免 OmniVoice 处理过长音频时 GPU 卡死
const REF_AUDIO_MAX_DURATION = 20  // 超过 20 秒触发裁剪
const REF_AUDIO_TRIM_DURATION = 15 // 裁剪到 15 秒（OmniVoice 建议 3-10s，留余量）

let _ffmpegPath: string | null = null
let _ffprobePath: string | null = null

/** 从后端 /health 获取 ffmpeg/ffprobe 路径（后端已实现路径解析） */
async function resolveFfPaths(): Promise<{ ffmpeg: string; ffprobe: string }> {
  if (_ffmpegPath && _ffprobePath) return { ffmpeg: _ffmpegPath, ffprobe: _ffprobePath }
  try {
    const resp = await fetch(`${getBackendUrl()}/health`)
    const data = await resp.json() as { ffmpeg?: string }
    if (data.ffmpeg) {
      _ffmpegPath = data.ffmpeg
      // ffprobe 通常与 ffmpeg 同目录
      _ffprobePath = data.ffmpeg.replace(/ffmpeg\./i, 'ffprobe.')
      return { ffmpeg: _ffmpegPath, ffprobe: _ffprobePath }
    }
  } catch { /* 回退到 PATH */ }
  _ffmpegPath = 'ffmpeg'
  _ffprobePath = 'ffprobe'
  return { ffmpeg: _ffmpegPath, ffprobe: _ffprobePath }
}

/** 用 ffprobe 获取音频时长（秒） */
function getAudioDuration(ffprobePath: string, filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    execFile(ffprobePath, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ], { timeout: 10000 }, (err, stdout) => {
      if (err) return reject(new Error('ffprobe 失败: ' + err.message))
      const dur = parseFloat(stdout.trim())
      if (isNaN(dur)) return reject(new Error('无法解析音频时长'))
      resolve(dur)
    })
  })
}

/** 用 ffmpeg 裁剪音频到指定秒数，统一输出 mp3 */
function trimAudio(ffmpegPath: string, srcPath: string, destPath: string, maxSeconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, [
      '-y', '-i', srcPath,
      '-t', String(maxSeconds),
      '-acodec', 'libmp3lame', '-ab', '128k',
      destPath
    ], { timeout: 30000 }, (err) => {
      if (err) return reject(new Error('ffmpeg 裁剪失败: ' + err.message))
      resolve()
    })
  })
}

// 首次启动写入 6 个预置项目
async function seedProjectsIfEmpty() {
  if (projectRepo.count() === 0) {
    const seeds = generateSeedProjects()
    for (const p of seeds) {
      projectRepo.save(p as unknown as Record<string, unknown>)
    }
    debugLogMain(`seedProjectsIfEmpty: 已写入 ${seeds.length} 个预置项目`)
  }
}

ipcMain.handle('project:list', async () => {
  // 按需加载：列表只返回元数据（不含 slides 大字段），编辑器通过 project:get 取全文
  const projects = projectRepo.listMeta()
  debugLogMain(`project:list: 返回 ${projects.length} 个项目（仅元数据）`)
  return projects
})

ipcMain.handle('project:get', async (_e, id: string) => {
  const project = projectRepo.get(id)
  if (!project) throw new Error('项目不存在: ' + id)
  const slides = (project as { slides?: { thumbPath?: string }[] })?.slides
  debugLogMain(`project:get: id=${id} slides=${slides?.length || 0}, slides[0].thumbPath len=${slides?.[0]?.thumbPath?.length || 0}`)
  return project
})

ipcMain.handle('project:save', async (_e, project: unknown) => {
  const p = project as { id: string; slides?: { thumbPath?: string }[] }
  if (!p?.id) throw new Error('Project id required')
  debugLogMain(`project:save: id=${p.id} slides[0].thumbPath=${p.slides?.[0]?.thumbPath?.substring(0, 30) || '(空)'}, len=${p.slides?.[0]?.thumbPath?.length || 0}`)
  projectRepo.save(project as Record<string, unknown>)
  return true
})

ipcMain.handle('project:delete', async (_e, id: string) => {
  projectRepo.delete(id)
  return true
})

ipcMain.handle('project:openFolder', () => {
  // 项目已存入 SQLite 单库文件，直接打开 userData 目录（库文件 ppt-video.db 所在位置）
  shell.openPath(app.getPath('userData'))
  return true
})

// ============ IPC: 我的作品（导出记录，记录型：文件留在用户自选目录） ============
ipcMain.handle('works:list', async () => {
  const list = workRepo.list().map((r) => ({ ...r, exists: fs.existsSync(r.filePath) }))
  debugLogMain(`works:list: 返回 ${list.length} 条作品记录`)
  return list
})

ipcMain.handle('works:delete', async (_e, id: string, deleteFile: boolean) => {
  const rec = workRepo.get(id)
  if (!rec) return { success: true, error: '记录不存在' }
  try {
    // 可选连视频文件一起删（移入系统回收站，可恢复）
    if (deleteFile && fs.existsSync(rec.filePath)) {
      await shell.trashItem(rec.filePath)
    }
    // 缩略图是应用自己生成的，总是清理
    if (rec.thumbPath && fs.existsSync(rec.thumbPath)) {
      try { fs.unlinkSync(rec.thumbPath) } catch { /* 忽略 */ }
    }
    workRepo.delete(id)
    debugLogMain(`works:delete: id=${id}, deleteFile=${deleteFile}`)
    return { success: true }
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
})

ipcMain.handle('works:reveal', (_e, id: string) => {
  const rec = workRepo.get(id)
  if (!rec) return { success: false, error: '记录不存在' }
  if (!fs.existsSync(rec.filePath)) return { success: false, error: '视频文件不存在（可能已被移动或删除）' }
  shell.showItemInFolder(rec.filePath)
  return { success: true }
})

// ============ IPC: 业务接口（调用本地 Python 后端）============
// 配置读取辅助
type TtsEngine = 'omnivoice' | 'edge' | 'azure'

/** 当前 TTS 引擎（设置页可切：本地 OmniVoice / 微软在线 edge / Azure 官方） */
function getTtsEngine(): TtsEngine {
  const e = (store.get('ttsEngine') as string) || 'omnivoice'
  return e === 'edge' || e === 'azure' ? e : 'omnivoice'
}

/** 系统音色 (v1/v2) 在微软引擎下的映射（小晓→晓晓Neural，小宇→云希Neural） */
const SYSTEM_MS_VOICES: Record<string, string> = {
  v1: 'zh-CN-XiaoxiaoNeural',
  v2: 'zh-CN-YunxiNeural',
}

/** 解析微软引擎音色名：音色库 msVoiceName → 系统音色映射 → 全局默认音色 → 兜底 */
function resolveMsVoice(voiceId: string | undefined): string {
  if (voiceId && SYSTEM_MS_VOICES[voiceId]) return SYSTEM_MS_VOICES[voiceId]
  if (voiceId) {
    try {
      const voices = voiceRepo.list() as Array<{ id: string; msVoiceName?: string }>
      const v = voices.find((x) => x.id === voiceId)
      if (v?.msVoiceName) return v.msVoiceName
      if (!SYSTEM_MS_VOICES[voiceId]) {
        // 克隆音色在微软引擎下不支持 → 回退全局默认音色（前端已禁选，此处兜底）
        debugLogMain(`resolveMsVoice: 音色 ${voiceId} 不支持微软引擎，回退默认微软音色`)
      }
    } catch (e) {
      debugLogMain(`resolveMsVoice: 读取音色库失败: ${(e as Error).message}`)
    }
  }
  return (store.get('edgeDefaultVoice') as string) || 'zh-CN-XiaoxiaoNeural'
}

/** 组装 TTS 配置：omnivoice 引擎带克隆/声音设计参数；微软引擎带音色名/Azure 凭据 */
function getTtsConfig(voiceId?: string): backend.TtsConfig {
  const engine = getTtsEngine()
  const base: backend.TtsConfig = {
    ttsEndpoint: (store.get('ttsEndpoint') as string) || 'http://localhost:8002',
    refAudioPath: (store.get('ttsRefAudioPath') as string) || undefined,
    refText: (store.get('ttsRefText') as string) || undefined,
    language: (store.get('ttsLanguage') as string) || 'zh',
    engine,
  }
  if (engine === 'omnivoice') return base
  return {
    ...base,
    // 微软引擎不支持克隆/声音设计，忽略参考音频参数
    refAudioPath: undefined,
    refText: undefined,
    instructions: undefined,
    msVoice: resolveMsVoice(voiceId),
    ...(engine === 'azure' ? {
      azureKey: (store.get('azureApiKey') as string) || '',
      azureRegion: (store.get('azureRegion') as string) || 'eastasia',
    } : {}),
  }
}

// 系统内置音色参考音频（与 src/stores/voice.ts 保持一致）
const SYSTEM_VOICES_REF: Record<string, string> = {
  v1: 'voices/xiaoxiao.mp3',
  v2: 'voices/xiaoyu.mp3',
}

/** 根据 voiceId 查找参考音频绝对路径
 *  - 系统音色 (v1/v2)：从 public/voices 解析相对路径
 *  - 自定义音色：从 voices.json 读取 refAudioPath（voice:import-audio 保存的绝对路径）
 *  - 'default' / 未找到：返回 undefined（不带参考音频，或回退到全局配置）
 */
function resolveVoiceRefAudio(voiceId: string | undefined): string | undefined {
  if (!voiceId || voiceId === 'default') return undefined
  // 1. 系统音色
  if (SYSTEM_VOICES_REF[voiceId]) {
    // 开发环境：public/voices/xxx.mp3
    // 生产环境：Vite 将 public/ 内容复制到 dist/，所以路径是 dist/voices/xxx.mp3
    const publicPath = app.isPackaged
      ? path.join(__dirname, '..', 'dist')
      : path.join(__dirname, '..', 'public')
    const abs = path.join(publicPath, SYSTEM_VOICES_REF[voiceId])
    if (fs.existsSync(abs)) return abs
    debugLogMain(`resolveVoiceRefAudio: 系统音色 ${voiceId} 参考音频不存在: ${abs}`)
    return undefined
  }
  // 2. 自定义音色（从 SQLite voices 表读取）
  try {
    const voices = voiceRepo.list() as Array<{ id: string; refAudioPath?: string }>
    const v = voices.find((x) => x.id === voiceId)
    if (v?.refAudioPath) {
      if (path.isAbsolute(v.refAudioPath) && fs.existsSync(v.refAudioPath)) {
        return v.refAudioPath
      }
      // 兜底：当作相对路径解析
      const abs = path.join(__dirname, '..', 'public', v.refAudioPath)
      if (fs.existsSync(abs)) return abs
    }
  } catch (e) {
    debugLogMain(`resolveVoiceRefAudio: 读取自定义音色失败: ${(e as Error).message}`)
  }
  return undefined
}
// 系统内置音色声音设计关键词（无需参考音频/逐字稿的兜底模式）。
// 原因：便携版 TTS 服务克隆要求逐字稿与参考录音严格一致（一字不差），
// 未验证逐字稿的音色走声音设计，已验证的走克隆。
const SYSTEM_VOICES_INSTRUCTIONS: Record<string, string> = {
  v2: '男',  // xiaoyu.mp3 逐字稿未验证，暂用声音设计
}

/** 系统音色返回声音设计关键词；非系统音色返回 undefined */
function resolveVoiceInstructions(voiceId: string | undefined): string | undefined {
  if (!voiceId) return undefined
  return SYSTEM_VOICES_INSTRUCTIONS[voiceId]
}

function getLlmConfig(): backend.LlmConfig {
  return {
    apiKey: (store.get('llmApiKey') as string) || '',
    apiBase: (store.get('llmApiBase') as string) || 'https://api.siliconflow.cn/v1',
    model: (store.get('llmModel') as string) || 'deepseek-ai/DeepSeek-V3',
  }
}

// 系统内置音色参考逐字稿（与 src/stores/voice.ts 保持一致）
// 便携版 TTS 服务克隆必填 refText（服务端无 ASR 自动转写），须与录音一字不差
const SYSTEM_VOICES_REF_TEXT: Record<string, string> = {
  v1: '本节目由成都市广播电视台与喜马拉雅联合出品，每天十分钟畅享天下事。各位早上好，今天是二零二五年六月二十五号，今天新鲜有价值的新闻来啦。',
  v2: '大家好，今天我们来学习一个重要的知识点。',
}

/** 根据 voiceId 查找参考音频逐字稿
 *  - 系统音色 (v1/v2)：返回内置逐字稿
 *  - 自定义音色：从 SQLite voices 表读取 refText
 *  - 未找到：返回 undefined（后端会回退到默认音色并记录警告）
 */
function resolveVoiceRefText(voiceId: string | undefined): string | undefined {
  if (!voiceId || voiceId === 'default') return undefined
  if (SYSTEM_VOICES_REF_TEXT[voiceId]) return SYSTEM_VOICES_REF_TEXT[voiceId]
  try {
    const voices = voiceRepo.list() as Array<{ id: string; refText?: string }>
    const v = voices.find((x) => x.id === voiceId)
    return v?.refText?.trim() || undefined
  } catch (e) {
    debugLogMain(`resolveVoiceRefText: 读取自定义音色失败: ${(e as Error).message}`)
  }
  return undefined
}

// 分辨率映射
const RESOLUTION_MAP: Record<string, string> = {
  '720p': '1280:720',
  '1080p': '1920:1080',
  '2k': '2560:1440',
  '4k': '3840:2160',
}

// ---------------------------------------------------------------- 动画保真导出（PowerPoint COM）
// 环境能力检测结果缓存（注册表探测，不启动 PowerPoint 进程）
let powerPointAvailable: boolean | null = null
function detectPowerPoint(): boolean {
  if (powerPointAvailable !== null) return powerPointAvailable
  try {
    const r = spawnSync('reg', ['query', 'HKLM\\SOFTWARE\\Classes\\PowerPoint.Application'], { windowsHide: true })
    powerPointAvailable = r.status === 0
  } catch {
    powerPointAvailable = false
  }
  return powerPointAvailable
}

// 动画导出脚本（dev：后端 venv python + anim_export.py；打包形态待后端 exe 分发方案落地后启用）
function resolveAnimExportCommand(): { python: string; script: string; cwd: string } | null {
  if (app.isPackaged) return null
  const backendDir = path.join(app.getAppPath(), 'ppt-video-backend')
  const pythonExe = path.join(backendDir, '.venv', 'Scripts', 'python.exe')
  const script = path.join(backendDir, 'anim_export.py')
  if (fs.existsSync(pythonExe) && fs.existsSync(script)) {
    return { python: pythonExe, script, cwd: backendDir }
  }
  debugLogMain(`[anim] 动画导出依赖缺失: python=${fs.existsSync(pythonExe)}, script=${fs.existsSync(script)}`)
  return null
}

ipcMain.handle('export:checkPowerPoint', () => {
  const cmd = resolveAnimExportCommand()
  return { powerPoint: detectPowerPoint(), script: !!cmd }
})

function debugLogMain(msg: string): void {
  try {
    const line = `[${new Date().toISOString()}] [main] ${msg}\n`
    fs.appendFileSync(getLogPath(), line, 'utf8')
  } catch { /* ignore */ }
}

ipcMain.handle('ppt:parse', async (_e, filePath: string) => {
  const parsed = await backend.parsePpt(filePath)
  debugLogMain(`ppt:parse: parsed.slides[0].thumbPath 前缀=${parsed.slides[0]?.thumbPath?.substring(0, 40) || '(空)'}, 长度=${parsed.slides[0]?.thumbPath?.length || 0}`)
  // 包装成完整 Project 结构
  const now = Date.now()
  const result = {
    id: `proj-${now}-${Math.random().toString(36).slice(2, 8)}`,
    name: parsed.name,
    sourceFile: filePath,
    cover: parsed.slides[0]?.thumbPath || '',
    slideCount: parsed.slideCount,
    status: 'editing',
    createdAt: now,
    updatedAt: now,
    slides: parsed.slides.map((s) => ({
      ...s,
      audioUrl: undefined,
      audioDuration: undefined,
      voiceConfig: { voiceId: 'default', speed: 1, pitch: 0, volume: 1 },
      durationConfig: { mode: 'auto' as const, leadIn: 0, leadOut: 0, transition: 'none' as const, transitionDuration: 0.5 as const },
      subtitleConfig: { enabled: false, content: '' },
    })),
    voiceConfig: { voiceId: 'default', speed: 1, pitch: 0, volume: 1 },
    bgmConfig: { enabled: false, musicId: '', volume: 0.1, fadeIn: 0, fadeOut: 0, playMode: 'loop' as const, ducking: false, duckingVolume: 0.3 },
  }
  debugLogMain(`ppt:parse: 返回 Project.slides[0].thumbPath 前缀=${result.slides[0]?.thumbPath?.substring(0, 40) || '(空)'}, 长度=${result.slides[0]?.thumbPath?.length || 0}`)
  return result
})

ipcMain.handle('tts:generate', async (_e, text: string, _voice: unknown, refAudioPath?: string, refText?: string) => {
  const voiceId = (_voice as { voiceId?: string } | null)?.voiceId
  const engine = getTtsEngine()
  const tStart = Date.now()
  try {
    let config: backend.TtsConfig
    if (engine !== 'omnivoice') {
      // 微软在线引擎：按 voiceId 解析音色名，不支持克隆/声音设计
      config = getTtsConfig(voiceId)
      debugLogMain(`tts:generate: 微软引擎=${engine}, 音色=${config.msVoice}`)
    } else {
      const baseConfig = getTtsConfig()
      // 系统音色（v1/v2）走声音设计关键词，不使用参考音频
      const sysInstructions = resolveVoiceInstructions(voiceId)
      // 前端传的 refAudioPath 覆盖全局配置（相对路径 → 绝对路径）
      let resolvedRefAudio = baseConfig.refAudioPath
      let resolvedRefText: string | undefined = baseConfig.refText
      if (sysInstructions) {
        resolvedRefAudio = undefined
        resolvedRefText = undefined
        debugLogMain(`tts:generate: 系统音色 ${voiceId} 使用声音设计: "${sysInstructions}"`)
      } else if (refAudioPath) {
        const absPath = path.isAbsolute(refAudioPath)
          ? refAudioPath
          : path.join(__dirname, '..', 'public', refAudioPath)
        if (fs.existsSync(absPath)) {
          resolvedRefAudio = absPath
          // refText 由前端从音色库透传（便携版 TTS 服务克隆必填，服务端无 ASR 自动转写）
          resolvedRefText = refText
          debugLogMain(`tts:generate: 使用音色参考音频 ${absPath}, refText=${refText ? '(已传)' : '(空,将使用默认音色)'}`)
        } else {
          debugLogMain(`tts:generate: 参考音频不存在 ${absPath}, fallback 到全局配置`)
        }
      }
      config = {
        ...baseConfig,
        refAudioPath: resolvedRefAudio,
        refText: resolvedRefText,
        instructions: sysInstructions,
      }
    }
    const result = await backend.ttsGenerate(text, config)
    debugLogMain(`tts:generate: 成功, 耗时=${((Date.now() - tStart) / 1000).toFixed(1)}s, duration=${result.duration}s`)
    return result
  } catch (e) {
    debugLogMain(`tts:generate: 失败, 耗时=${((Date.now() - tStart) / 1000).toFixed(1)}s, 错误=${(e as Error).message}`)
    throw e
  }
})

ipcMain.handle('llm:rewrite', async (_e, text: string, mode: string) => {
  const result = await backend.llmRewrite(text, mode, getLlmConfig())
  return result.text
})

ipcMain.handle('music:import', async (_e, filePath: string) => {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('文件不存在: ' + filePath)
  }
  const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'mp3'
  const fileName = `music_${Date.now()}.${ext}`
  const destPath = path.join(musicDir, fileName)
  // 复制文件到 musicDir（持久化存储）
  await fs.promises.copyFile(filePath, destPath)
  const buf = await fs.promises.readFile(destPath)
  const mime = ext === 'wav' ? 'audio/wav' : ext === 'm4a' ? 'audio/mp4' : ext === 'flac' ? 'audio/flac' : 'audio/mpeg'
  const dataUrl = `data:${mime};base64,${buf.toString('base64')}`
  const name = path.basename(filePath)
  const stat = await fs.promises.stat(destPath)
  debugLogMain(`music:import: ${filePath} → ${destPath} (${stat.size} bytes)`)
  return {
    url: dataUrl,
    filePath: destPath,
    size: stat.size,
    format: ext,
    name
  }
})

ipcMain.handle('music:load', async () => {
  try {
    const data = musicRepo.list() as Array<{
      filePath?: string; url?: string; format?: string; name?: string
    }>
    // 从 filePath 重新生成 data URL（避免在库中存储大体积 base64）
    for (const m of data) {
      if (m.filePath && fs.existsSync(m.filePath) && !m.url) {
        try {
          const buf = await fs.promises.readFile(m.filePath)
          const ext = path.extname(m.filePath).toLowerCase().replace('.', '') || 'mp3'
          const mime = ext === 'wav' ? 'audio/wav' : ext === 'm4a' ? 'audio/mp4' : ext === 'flac' ? 'audio/flac' : 'audio/mpeg'
          m.url = `data:${mime};base64,${buf.toString('base64')}`
        } catch { /* 文件丢失时跳过 */ }
      }
    }
    return data
  } catch (e) {
    debugLogMain(`music:load 失败: ${(e as Error).message}`)
    return []
  }
})

ipcMain.handle('music:save', async (_e, musicList: unknown[]) => {
  try {
    // 剥离 data URL，避免库膨胀（加载时从 filePath 重新生成）
    const stripped = (musicList as Array<{ url?: string; filePath?: string }>).map((m) => {
      const { url: _url, ...rest } = m
      return rest as Record<string, unknown>
    })
    musicRepo.saveAll(stripped)
    debugLogMain(`music:save: 保存 ${stripped.length} 条音乐`)
  } catch (e) {
    throw new Error('保存音乐列表失败: ' + (e as Error).message)
  }
})

ipcMain.handle('music:delete-audio', async (_e, filePath: string) => {
  try {
    if (filePath && fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath)
      debugLogMain(`music:delete-audio: 删除 ${filePath}`)
    }
  } catch (e) {
    debugLogMain(`music:delete-audio 失败: ${(e as Error).message}`)
  }
})

// ============ IPC: 音色库管理 ============
ipcMain.handle('voice:load', async () => {
  try {
    return voiceRepo.list()
  } catch (e) {
    debugLogMain(`voice:load 失败: ${(e as Error).message}`)
    return []
  }
})

ipcMain.handle('voice:save', async (_e, voices: unknown[]) => {
  try {
    voiceRepo.saveAll(voices as Record<string, unknown>[])
    debugLogMain(`voice:save 保存 ${voices.length} 条音色`)
  } catch (e) {
    throw new Error('保存音色失败: ' + (e as Error).message)
  }
})

ipcMain.handle('voice:import-audio', async () => {
  // 弹出文件选择框
  const result = await dialog.showOpenDialog({
    title: '选择参考音频',
    properties: ['openFile'],
    filters: [
      { name: '音频文件', extensions: ['mp3', 'wav', 'm4a', 'flac'] }
    ]
  })
  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  const srcPath = result.filePaths[0]
  if (!fs.existsSync(srcPath)) {
    throw new Error('文件不存在: ' + srcPath)
  }
  // 复制到 voicesDir，用时间戳避免重名
  const ext = path.extname(srcPath).toLowerCase()
  const fileName = `voice_${Date.now()}${ext}`
  let destPath = path.join(voicesDir, fileName)
  await fs.promises.copyFile(srcPath, destPath)

  // 检测时长，过长则自动裁剪（避免 OmniVoice 处理过长参考音频时 GPU 卡死）
  let trimmed = false
  let originalDuration = 0
  let finalDuration = 0
  try {
    const { ffprobe, ffmpeg } = await resolveFfPaths()
    originalDuration = await getAudioDuration(ffprobe, destPath)
    finalDuration = originalDuration
    if (originalDuration > REF_AUDIO_MAX_DURATION) {
      const trimmedPath = path.join(voicesDir, `voice_${Date.now()}_trimmed.mp3`)
      await trimAudio(ffmpeg, destPath, trimmedPath, REF_AUDIO_TRIM_DURATION)
      await fs.promises.unlink(destPath)
      destPath = trimmedPath
      finalDuration = REF_AUDIO_TRIM_DURATION
      trimmed = true
      debugLogMain(`voice:import-audio: 音频过长 (${originalDuration.toFixed(1)}s)，已裁剪到 ${REF_AUDIO_TRIM_DURATION}s`)
    }
  } catch (e) {
    debugLogMain(`voice:import-audio: 时长检测/裁剪失败，使用原文件: ${(e as Error).message}`)
  }

  const stat = await fs.promises.stat(destPath)
  debugLogMain(`voice:import-audio: ${srcPath} → ${destPath} (${stat.size} bytes, ${finalDuration.toFixed(1)}s${trimmed ? ' [已裁剪]' : ''})`)
  return {
    filePath: destPath,
    fileName: path.basename(srcPath),
    size: stat.size,
    trimmed,
    originalDuration,
    finalDuration
  }
})

ipcMain.handle('voice:delete-audio', async (_e, filePath: string) => {
  try {
    if (filePath && fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath)
      debugLogMain(`voice:delete-audio: 删除 ${filePath}`)
    }
  } catch (e) {
    debugLogMain(`voice:delete-audio 失败: ${(e as Error).message}`)
  }
})

ipcMain.handle('voice:open-folder', () => {
  shell.openPath(voicesDir)
})

ipcMain.handle('export:video', async (e, projectId: string, opts: unknown) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win) throw new Error('No window')

  debugLogMain(`export:video: 收到调用, projectId=${projectId}, opts=${JSON.stringify(opts).substring(0, 200)}`)

  let tmpDir = ''
  try {
    // 从 SQLite 加载 project
    const project = projectRepo.get(projectId) as {
      sourceFile?: string
      slides: {
        audioUrl?: string
        thumbPath: string
        audioDuration?: number
        script: string
        voiceConfig?: { voiceId: string; speed: number; pitch: number; volume: number }
        subtitleConfig?: { enabled: boolean; content: string }
      }[]
    } | null
    if (!project) throw new Error('项目不存在: ' + projectId)

    const options = opts as {
      resolution: string
      fps?: number
      outputPath: string
      fileName: string
      burnSubtitle?: boolean
      bgmFilePath?: string
      bgmVolume?: number
      keepAnimation?: boolean
    }

    if (!options || !options.outputPath || !options.fileName) {
      throw new Error(`导出参数不完整: outputPath=${options?.outputPath}, fileName=${options?.fileName}`)
    }

    // === 授权闸门：试用版限 5 页 + 导出水印 ===
    const licenseStatus = await getLicenseStatus()
    const isTrial = !licenseStatus.activated
    if (isTrial) {
      if (project.slides.length > TRIAL_MAX_SLIDES) {
        const msg = `试用版最多导出前 ${TRIAL_MAX_SLIDES} 页（当前 ${project.slides.length} 页），请在左侧"激活软件"解锁完整版`
        debugLogMain(`export:video: 试用版页数拦截: ${project.slides.length} 页`)
        return { success: false, error: msg }
      }
      debugLogMain(`export:video: 试用模式，导出将带水印（${project.slides.length} 页）`)
    }

    // 试用版水印字体：微软雅黑 → 黑体 → 找不到则跳过水印（不阻断导出）
    let trialFontFile: string | null = null
    if (isTrial) {
      for (const f of ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/simhei.ttf']) {
        if (fs.existsSync(f)) { trialFontFile = f; break }
      }
    }

    const outputFile = path.join(options.outputPath, `${options.fileName}.mp4`)
    const resolution = RESOLUTION_MAP[options.resolution] || '1920:1080'

    // 确保输出目录存在（用户可能填了不存在的路径，自动创建避免 ffmpeg 报错）
    await fs.promises.mkdir(options.outputPath, { recursive: true })
    debugLogMain(`export:video: 输出目录=${options.outputPath}, 输出文件=${outputFile}`)

    // 确保 ffmpeg 可用
    const { ffmpeg } = await resolveFfPaths()
    if (!ffmpeg) throw new Error('未找到 ffmpeg，无法导出视频')

    // 发送进度到渲染进程（step/index/total 供 UI 步骤清单展示：step=当前步骤，index/total=步骤内 x/y）
    const sendProgress = (phase: string, progress: number, message: string,
                          step?: string, index?: number, total?: number) => {
      win.webContents.send('export:progress', { projectId, phase, progress, message, step, index, total })
    }

    // 工具函数：执行 ffmpeg
    const runFf = (args: string[]): Promise<void> => new Promise((resolve, reject) => {
      execFile(ffmpeg, args, { maxBuffer: 50 * 1024 * 1024 }, (err) => {
        if (err) reject(err)
        else resolve()
      })
    })

    // 创建临时目录
    tmpDir = path.join(app.getPath('temp'), `ppt_export_${Date.now()}`)
    await fs.promises.mkdir(tmpDir, { recursive: true })

    debugLogMain(`export:video: 开始, 共 ${project.slides.length} 页, 分辨率=${resolution}`)

    const slides = project.slides
    const total = slides.length
    const segments: string[] = []

    // === 阶段 1: 语音准备 ===
    // 情况 B：用户未先生成语音 → 先调 TTS 合成，再进入视频合成阶段
    // 情况 A：已有 audioUrl → 跳过 TTS，直接用
    const needTtsIndices: number[] = []
    slides.forEach((s, i) => {
      if (!s.audioUrl && s.script && s.script.trim()) {
        needTtsIndices.push(i)
      }
    })
    if (needTtsIndices.length > 0) {
      debugLogMain(`export:video: ${needTtsIndices.length}/${total} 页未生成语音，开始 TTS 合成`)
      for (let j = 0; j < needTtsIndices.length; j++) {
        const idx = needTtsIndices[j]
        const slide = slides[idx]
        sendProgress('voice', (j + 1) / needTtsIndices.length, `正在合成语音 ${j + 1}/${needTtsIndices.length}（第 ${idx + 1} 页）`,
          'voice', j + 1, needTtsIndices.length)
        try {
          // 根据每页 voiceConfig.voiceId 解析：
          // 微软引擎 → 按 voiceId 映射微软音色名；OmniVoice → 系统音色用声音设计 / 自定义音色用参考音频+逐字稿
          const voiceId = slide.voiceConfig?.voiceId
          const engine = getTtsEngine()
          const sysInstructions = engine === 'omnivoice' ? resolveVoiceInstructions(voiceId) : undefined
          const refAudio = engine === 'omnivoice' && !sysInstructions ? resolveVoiceRefAudio(voiceId) : undefined
          const refText = engine === 'omnivoice' && !sysInstructions ? resolveVoiceRefText(voiceId) : undefined
          const ttsResult = await backend.ttsGenerate(slide.script, {
            ...getTtsConfig(voiceId),
            refAudioPath: refAudio,
            refText,
            instructions: sysInstructions,
          })
          slide.audioUrl = ttsResult.audioUrl
          slide.audioDuration = ttsResult.duration
          debugLogMain(`export:video: 第 ${idx + 1} 页 TTS 成功, duration=${ttsResult.duration}s`)
        } catch (e) {
          debugLogMain(`export:video: 第 ${idx + 1} 页 TTS 失败: ${(e as Error).message}, 将用静音兜底`)
        }
      }
    }

    // === 阶段 2: 视频合成管线分叉（动画保真 / 静态页面二选一） ===
    // 动画模式条件：用户开启 + 本机有 PowerPoint + 导出脚本就绪 + 源 PPTX 仍在磁盘
    const animCmd = resolveAnimExportCommand()
    const sourceFile = project.sourceFile || ''
    const useAnim = !!(options.keepAnimation && animCmd && detectPowerPoint()
      && sourceFile && /\.pptx?$/i.test(sourceFile) && fs.existsSync(sourceFile))
    if (useAnim && animCmd) {
      debugLogMain(`export:video: 走动画保真管线（PowerPoint COM）: ${sourceFile}`)
      sendProgress('frame', 0.05, '动画模式：正在准备逐页音频', 'probe', 0, total)

      // 1. 下载每页音频到临时目录（失败页交由脚本用 durations 生成静音）
      const audioFiles: string[] = []
      for (let i = 0; i < total; i++) {
        const audioPath = path.join(tmpDir, `audio_${i}.wav`)
        const audioUrl = slides[i].audioUrl
        let ok = false
        if (audioUrl) {
          try {
            const resp = await fetch(audioUrl)
            if (resp.ok) {
              await fs.promises.writeFile(audioPath, Buffer.from(await resp.arrayBuffer()))
              ok = true
            }
          } catch { /* 下载失败走静音 */ }
        }
        audioFiles.push(ok ? audioPath : '')
      }

      // 2. manifest：路径含中文也安全（JSON 文件内容，不走命令行参数）
      const { ffprobe } = await resolveFfPaths()
      const resMap: Record<string, number> = { '720p': 720, '1080p': 1080, '2k': 1440, '4k': 2160 }
      const manifestPath = path.join(tmpDir, 'anim_manifest.json')
      await fs.promises.writeFile(manifestPath, JSON.stringify({
        pptx: sourceFile,
        audios: audioFiles,
        durations: slides.map((s) => s.audioDuration || 3),
        output: outputFile,
        ffmpeg,
        ffprobe,
        resolution: resMap[options.resolution] || 1080,
        fps: options.fps || 30,
      }), 'utf8')

      // 3. spawn python 脚本（PowerPoint COM 渲染），进度经 stdout JSON 行回传
      let animSlideDurations: number[] | null = null
      const animError = await new Promise<string | null>((resolve, reject) => {
        const child = spawn(animCmd.python, [animCmd.script, manifestPath], {
          cwd: animCmd.cwd, windowsHide: true,
          // 强制子进程 stdio 用 UTF-8（脚本 emit 已 ensure_ascii，此配置主要让 traceback 等 stderr 不乱码）
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        })
        let pending = ''
        let lastErr: string | null = null
        const onLine = (line: string) => {
          if (!line.trim()) return
          try {
            const evt = JSON.parse(line) as { type?: string; phase?: string; progress?: number; message?: string; slide_durations?: number[]; step?: string; index?: number; total?: number }
            if (evt.type === 'progress') {
              sendProgress(evt.phase || 'frame', evt.progress ?? 0, evt.message || '',
                evt.step, evt.index, evt.total)
            } else if (evt.type === 'done') {
              // 逐页实测屏幕时长（含动画链溢出/补静音），字幕偏移必须用它而非音频时长
              if (Array.isArray(evt.slide_durations) && evt.slide_durations.length === total) {
                animSlideDurations = evt.slide_durations
              }
              debugLogMain(`[anim] done: slide_durations=${JSON.stringify(evt.slide_durations)}`)
              sendProgress('mix', 0.9, '动画视频合成完成', 'mix')
            } else if (evt.type === 'error') {
              lastErr = String(evt.message || '动画导出失败')
            }
          } catch { /* 脚本 traceback 等非 JSON 行，靠退出码兜底 */ }
        }
        child.stdout.on('data', (chunk: Buffer) => {
          pending += chunk.toString('utf8')
          const lines = pending.split('\n')
          pending = lines.pop() || ''
          lines.forEach(onLine)
        })
        child.stderr.on('data', (chunk: Buffer) => {
          debugLogMain(`[anim] stderr: ${chunk.toString('utf8').trim().substring(0, 500)}`)
        })
        child.on('error', (e) => reject(e))
        child.on('close', (code) => resolve(code === 0 ? lastErr : (lastErr || `动画导出进程退出码 ${code}`)))
      })
      if (animError) throw new Error(animError)

      // 4. 后处理：全片字幕烧录（按每页时长累积偏移）+ 试用版水印，一次重编码
      const vfParts: string[] = []
      if (options.burnSubtitle) {
        const fmtSrt = (sec: number) => {
          const h = Math.floor(sec / 3600)
          const mnt = Math.floor((sec % 3600) / 60)
          const s = Math.floor(sec % 60)
          const ms = Math.round((sec % 1) * 1000)
          return `${String(h).padStart(2, '0')}:${String(mnt).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
        }
        const entries: string[] = []
        let acc = 0
        slides.forEach((slide, i) => {
          // 动画管线：用脚本回传的逐页实测屏幕时长做偏移（动画超时页配音后补了静音）
          const dur = (animSlideDurations && animSlideDurations[i] != null)
            ? animSlideDurations[i]
            : (slide.audioDuration || 3)
          const text = (slide.subtitleConfig?.enabled
            ? (slide.subtitleConfig.content?.trim() || slide.script?.trim() || '')
            : '').trim()
          if (text) {
            let body = text
            if (body.length > 84) body = body.substring(0, 42) + '\n' + body.substring(42, 84)
            entries.push(`${entries.length + 1}\n${fmtSrt(acc)} --> ${fmtSrt(acc + dur)}\n${body}\n`)
          }
          acc += dur
        })
        if (entries.length > 0) {
          const srtPath = path.join(tmpDir, 'anim_full.srt')
          await fs.promises.writeFile(srtPath, entries.join('\n'), 'utf8')
          vfParts.push(`subtitles='${srtPath.replace(/\\/g, '/').replace(/:/g, '\\:')}'`)
        }
      }
      if (trialFontFile) {
        const outHeight = resMap[options.resolution] || 1080
        const fontSize = Math.round(outHeight / 22)
        const escapedFont = trialFontFile.replace(/\\/g, '/').replace(/:/g, '\\:')
        vfParts.push(`drawtext=fontfile='${escapedFont}':text='SlideTalk 试用版':fontcolor=white@0.4:fontsize=${fontSize}:x=(w-text_w)/2:y=h*0.92`)
      }
      if (vfParts.length > 0) {
        sendProgress('mix', 0.92, '正在烧录字幕/水印', 'subtitle')
        const postFile = path.join(tmpDir, 'anim_post.mp4')
        await runFf(['-y', '-i', outputFile, '-vf', vfParts.join(','),
          '-c:v', 'libx264', '-crf', '20', '-preset', 'medium',
          '-c:a', 'copy', '-pix_fmt', 'yuv420p', postFile])
        await fs.promises.copyFile(postFile, outputFile)
      }
      debugLogMain(`export:video: 动画管线完成: ${outputFile}`)
    }

    if (!useAnim) {
    // === 阶段 2: 视频片段合成（图片 + 音频 → mp4） ===
    for (let i = 0; i < total; i++) {
      const slide = slides[i]
      sendProgress('frame', (i + 1) / total, `正在合成视频片段 ${i + 1}/${total}`, 'render', i + 1, total)

      // 1. 保存缩略图（data URL → jpg 文件）
      const imgPath = path.join(tmpDir, `frame_${i}.jpg`)
      if (slide.thumbPath && slide.thumbPath.startsWith('data:')) {
        const buf = Buffer.from(slide.thumbPath.split(',')[1], 'base64')
        await fs.promises.writeFile(imgPath, buf)
      } else {
        throw new Error(`第 ${i + 1} 页无缩略图`)
      }

      // 2. 准备音频（从 audioUrl 下载；TTS 失败或无文案则生成静音）
      const audioPath = path.join(tmpDir, `audio_${i}.wav`)
      let audioReady = false
      if (slide.audioUrl) {
        try {
          const resp = await fetch(slide.audioUrl)
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer())
            await fs.promises.writeFile(audioPath, buf)
            audioReady = true
          }
        } catch {
          // 下载失败，下面用静音兜底
        }
      }
      if (!audioReady) {
        const dur = String(slide.audioDuration || 3)
        await runFf(['-y', '-f', 'lavfi', '-i', `anullsrc=r=22050:cl=mono`, '-t', dur, '-q:a', '9', audioPath])
      }

      // 3. ffmpeg：图片 + 音频 → mp4 片段（可选烧录字幕）
      const segPath = path.join(tmpDir, `segment_${i}.mp4`)
      let vfFilter = `scale=${resolution}`
      // 试用版水印：画面下方居中半透明文字
      if (trialFontFile) {
        const outHeight = parseInt(resolution.split(':')[1] || '1080', 10)
        const fontSize = Math.round(outHeight / 22)
        const escapedFont = trialFontFile.replace(/\\/g, '/').replace(/:/g, '\\:')
        vfFilter += `,drawtext=fontfile='${escapedFont}':text='SlideTalk 试用版':fontcolor=white@0.4:fontsize=${fontSize}:x=(w-text_w)/2:y=h*0.92`
      }
      // 字幕烧录：如果开启字幕且该页启用了字幕，生成 .srt 并加 subtitles filter
      // content 为空时自动回退到讲解文案 script（UI 提示"默认同步讲解文案"）
      if (options.burnSubtitle && slide.subtitleConfig?.enabled) {
        const subtitleText = (slide.subtitleConfig.content?.trim() || slide.script?.trim() || '').trim()
        if (subtitleText) {
          const srtPath = path.join(tmpDir, `sub_${i}.srt`)
          const dur = slide.audioDuration || 3
          const secs = Math.floor(dur)
          const ms = Math.floor((dur % 1) * 1000)
          // SRT 内容需处理换行，每行不超过 42 字符（字幕可读性）
          const srtText = subtitleText.length > 84
            ? subtitleText.substring(0, 42) + '\n' + subtitleText.substring(42, 84)
            : subtitleText
          const srtContent = `1\n00:00:00,000 --> 00:00:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}\n${srtText}\n`
          await fs.promises.writeFile(srtPath, srtContent, 'utf8')
          // Windows 路径需要转义：反斜杠→正斜杠，冒号→\:
          const srtEscaped = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:')
          vfFilter += `,subtitles='${srtEscaped}'`
          debugLogMain(`export:video: 第 ${i + 1} 页烧录字幕: ${subtitleText.substring(0, 30)}...`)
        }
      }
      await runFf([
        '-y', '-loop', '1', '-i', imgPath, '-i', audioPath,
        '-vf', vfFilter,
        '-c:v', 'libx264', '-tune', 'stillimage',
        '-c:a', 'aac', '-b:a', '192k', '-pix_fmt', 'yuv420p', '-shortest',
        segPath,
      ])
      segments.push(segPath)
    }

    // === 阶段 3: 合并所有片段 ===
    sendProgress('mix', 0.5, '正在合并视频片段', 'mix')
    const listFile = path.join(tmpDir, 'list.txt')
    const listContent = segments.map((s) => `file '${s.replace(/\\/g, '/')}'`).join('\n')
    await fs.promises.writeFile(listFile, listContent, 'utf8')
    await runFf(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', outputFile])
    } // end 静态管线

    // === 阶段 4: BGM 混音（可选，动画/静态两管线共用） ===
    if (options.bgmFilePath && fs.existsSync(options.bgmFilePath)) {
      sendProgress('mix', 0.8, '正在混入背景音乐', 'bgm')
      const mixedFile = path.join(tmpDir, 'mixed.mp4')
      // 固定参数：人声音量 ×1.5，BGM 音量 ×0.10（或用户指定），normalize=0
      const bgmVol = options.bgmVolume ?? 0.10
      await runFf([
        '-y',
        '-i', outputFile,
        '-stream_loop', '-1', '-i', options.bgmFilePath,
        '-filter_complex',
        `[0:a]volume=1.5[a1];[1:a]volume=${bgmVol}[a2];[a1][a2]amix=inputs=2:duration=first:normalize=0[aout]`,
        '-map', '0:v', '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac', '-b:a', '192k',
        '-shortest',
        mixedFile,
      ])
      // 用混音后的文件替换原输出
      await fs.promises.copyFile(mixedFile, outputFile)
      debugLogMain(`export:video: BGM 混音完成, bgmFilePath=${options.bgmFilePath}, bgmVol=${bgmVol}`)
    }

    sendProgress('output', 1.0, '导出完成', 'output')
    debugLogMain(`export:video: 成功, 文件=${outputFile}`)

    const fileSize = fs.existsSync(outputFile) ? fs.statSync(outputFile).size : 0

    // === 写入"我的作品"记录（任何一步失败都不影响导出结果） ===
    try {
      const projectName = String((project as { name?: string })?.name || '')
      const workId = `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
      // 缩略图：ffmpeg 抽取视频首帧，存 userData/works/<id>.jpg
      let thumbPath: string | null = null
      try {
        const worksDir = path.join(app.getPath('userData'), 'works')
        await fs.promises.mkdir(worksDir, { recursive: true })
        const thumbFile = path.join(worksDir, `${workId}.jpg`)
        const { ffmpeg: ffThumb } = await resolveFfPaths()
        await new Promise<void>((resolve, reject) => {
          execFile(ffThumb, [
            '-y', '-ss', '0', '-i', outputFile, '-frames:v', '1',
            '-vf', 'scale=480:-2', thumbFile
          ], { timeout: 20000 }, (err) => (err ? reject(err) : resolve()))
        })
        thumbPath = fs.existsSync(thumbFile) ? thumbFile : null
      } catch (e) {
        debugLogMain(`export:video: 缩略图生成失败（忽略）: ${(e as Error).message}`)
      }
      // 时长：ffprobe 读容器时长
      let duration = 0
      try {
        const { ffprobe } = await resolveFfPaths()
        duration = await getAudioDuration(ffprobe, outputFile)
      } catch (e) {
        debugLogMain(`export:video: 时长探测失败（忽略）: ${(e as Error).message}`)
      }
      workRepo.insert({
        id: workId,
        projectId,
        projectName,
        filePath: outputFile,
        fileName: options.fileName,
        fileSize,
        duration,
        resolution: options.resolution,
        thumbPath,
        exportedAt: Date.now(),
      })
      debugLogMain(`export:video: 已写入作品记录 id=${workId}, thumb=${thumbPath ? '有' : '无'}, duration=${duration}`)
    } catch (e) {
      debugLogMain(`export:video: 作品记录写入失败（不影响导出）: ${(e as Error).message}`)
    }

    return { success: true, filePath: outputFile, fileSize }
  } catch (err) {
    debugLogMain(`export:video: 失败, 错误=${(err as Error).message}`)
    return { success: false, error: (err as Error).message }
  } finally {
    // 清理临时目录
    try {
      await fs.promises.rm(tmpDir, { recursive: true, force: true })
    } catch { /* 忽略 */ }
  }
})

ipcMain.handle('export:cancel', (_e, _projectId: string) => {
  // TODO: 当前为直接合成，暂不支持中途取消
  return true
})

export {}
