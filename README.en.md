# SlideTalk (转映)

> A desktop client that automatically converts PPT presentations into narrated video explanations

**Repository**: [https://github.com/weibiaoyi/SlideTalk](https://github.com/weibiaoyi/SlideTalk)

**Author**: WeiBiaoYi (魏彪毅) — GitHub: [weibiaoyi](https://github.com/weibiaoyi)

**Email**: [18210493942@163.com](mailto:18210493942@163.com)

![img.png](resources/img.png)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/Version-1.0.0-green.svg)](package.json)
[![Electron](https://img.shields.io/badge/Electron-33-blue.svg)](https://www.electronjs.org/)
[![Vue](https://img.shields.io/badge/Vue-3.5-green.svg)](https://vuejs.org/)
[![Stars](https://img.shields.io/github/stars/weibiaoyi/SlideTalk?style=flat-square&logo=github)](https://github.com/weibiaoyi/SlideTalk/stargazers)
[![Forks](https://img.shields.io/github/forks/weibiaoyi/SlideTalk?style=flat-square&logo=github)](https://github.com/weibiaoyi/SlideTalk/fork)
[![Issues](https://img.shields.io/github/issues/weibiaoyi/SlideTalk?style=flat-square&logo=github)](https://github.com/weibiaoyi/SlideTalk/issues)

🌐 **Language**: [中文](README.md)

## 🌟 Project Introduction

SlideTalk is a powerful desktop application that can automatically convert PowerPoint presentations into narrated video explanations. By integrating AI speech synthesis and video editing capabilities, bring your presentations to life!

## ✨ Core Features

| Feature Module | Description |
|---------|------|
| **PPT Import & Parsing** | Supports .ppt/.pptx/.pdf files, automatically extracts content and notes for each slide, generates high-resolution thumbnails |
| **Script Editing** | Independent script editing for each slide, supports AI intelligent rewriting, expanding, and condensing |
| **Speech Synthesis** | Multiple voice options, adjustable speech rate/pitch/volume, supports voice cloning (reference audio) |
| **Subtitle Configuration** | Per-slide subtitle content editing + global style settings |
| **Background Music** | Built-in music library + BGM global configuration (volume/fade in/out) |
| **Video Export** | Supports multiple formats, resolutions, frame rates, and quality settings with real-time progress display |
| **Theme Switching** | Three themes: Dark/Light/System Follow, instantly applied |
| **Project Management** | Support search, sorting, renaming, and deleting projects |

## 🛠️ Tech Stack

### Frontend
| Technology | Version | Purpose |
|------|------|------|
| Vue | 3.5+ | Frontend framework |
| TypeScript | 5.7+ | Type safety |
| Pinia | 2.3+ | State management |
| Vue Router | 4.5+ | Routing management |
| Lucide Vue | 0.469+ | Icon library |
| Vite | 6.0+ | Build tool |

### Desktop
| Technology | Version | Purpose |
|------|------|------|
| Electron | 33+ | Desktop application framework |
| electron-builder | 25+ | Packaging tool |

### Backend
| Technology | Purpose |
|------|------|
| Python | Backend language |
| FastAPI | API framework |
| PyMuPDF | PDF parsing and image conversion |
| python-pptx | PPTX file parsing |
| ffmpeg | Video synthesis and audio mixing |
| comtypes | Windows COM automation (PowerPoint/WPS) |

## 📁 Project Structure

```
SlideTalk/
├── electron/                    # Electron main process
│   ├── main.ts                  # Main process entry (window management, IPC)
│   ├── preload.ts               # Preload script (contextBridge)
│   ├── shared/
│   │   └── ipc-types.ts         # IPC type definitions
│   └── services/
│       ├── index.ts             # Service registration
│       ├── pythonService.ts     # Python backend process management
│       ├── mock/                # Mock service implementations (development testing)
│       │   ├── pptParser.ts     # Mock PPT parsing
│       │   ├── ttsService.ts    # Mock speech synthesis
│       │   ├── llmService.ts    # Mock AI rewriting
│       │   ├── videoExporter.ts # Mock video export
│       │   └── seedData.ts      # Sample project data
│       └── real/
│           └── backendClient.ts # Real backend API calls
├── ppt-video-backend/           # Python backend service
│   ├── app.py                   # FastAPI entry
│   ├── core.py                  # Core business logic
│   └── requirements.txt         # Python dependencies
├── src/                         # Frontend rendering layer
│   ├── components/
│   │   ├── common/              # Common components (Button/Input/Modal, etc.)
│   │   ├── editor/              # Editor components
│   │   ├── export/              # Export-related components
│   │   ├── home/                # Home page components
│   │   └── layout/              # Layout components (Titlebar/Sidebar)
│   ├── composables/             # Composables (useTheme/useToast)
│   ├── router/                  # Router configuration
│   ├── stores/                  # Pinia state management
│   ├── services/                # Renderer layer service abstractions
│   ├── styles/                  # Global styles and themes
│   ├── types/                   # TypeScript type definitions
│   ├── views/                   # Page views
│   ├── App.vue                  # Root component
│   └── main.ts                  # Application entry
├── public/                      # Static resources
│   └── voices/                  # Preset voice samples
├── resources/                   # Packaging resources (icons)
├── dist/                        # Frontend build output (auto-generated)
├── dist-electron/               # Electron build output (auto-generated)
├── release/                     # Packaging output directory (auto-generated)
├── package.json                 # Project dependencies and scripts
├── vite.config.ts               # Vite configuration
├── tsconfig.json                # TypeScript configuration
└── README.md                    # Project documentation
```

## 🚀 Quick Start

### Environment Requirements

- **Node.js**: >= 20.x
- **Python**: >= 3.10
- **ffmpeg**: Must be installed and added to system PATH
- **PPT to PDF Engine** (choose one):
  - Microsoft PowerPoint (recommended)
  - WPS Office
  - LibreOffice

### Install Dependencies

```bash
# Install frontend dependencies
npm install

# Install backend dependencies (enter backend directory)
cd ppt-video-backend
pip install -r requirements.txt
cd ..
```

> **Electron Download Acceleration** (China network):
> ```bash
> # Windows (PowerShell)
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> npm install
> ```

### Development Mode

```bash
npm run dev
```

Starts Vite development server + Electron main process with hot reload support.

### Type Checking

```bash
npm run typecheck
```

### Build Project

```bash
npm run build
```

### Package Windows Installer

```bash
npm run build:win
```

Output to `release/` directory:
- `SlideTalk-Setup-1.0.0.exe` - NSIS installer
- `SlideTalk-1.0.0-portable.exe` - Portable version

## 🔌 Backend Service Configuration

### Start Python Backend

```bash
cd ppt-video-backend
python app.py
```

Default port: `17878`

### Health Check

```bash
curl http://localhost:17878/health
```

Response example:
```json
{
  "status": "ok",
  "version": "1.0.0",
  "ppt_engines": [
    {"name": "powerpoint", "display": "Microsoft PowerPoint", "available": true, "path": null},
    {"name": "wps", "display": "WPS Office", "available": false, "path": null},
    {"name": "libreoffice", "display": "LibreOffice", "available": true, "path": "C:\\Program Files\\LibreOffice\\program\\soffice.exe"}
  ],
  "ppt_engines_available": ["powerpoint", "libreoffice"],
  "soffice": "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
  "ffmpeg": "ffmpeg"
}
```

### External Service Configuration

#### TTS Service (OmniVoice)

1. Install OmniVoice service (refer to [OmniVoice documentation](https://github.com/OmniVoice/OmniVoice))
2. Start TTS service (default port 8002)
3. Configure TTS service address in application settings

#### LLM Service

Configure in application settings:
- API Key
- API Base URL (OpenAI-compatible interface supported)
- Model name

## 📡 API Endpoints

### 1. PPT Parsing

```
POST /api/parse-ppt
Content-Type: application/json

{
  "file_path": "C:/path/to/presentation.pptx",
  "thumb_dir": "C:/path/to/thumbs"
}
```

### 2. Speech Synthesis

```
POST /api/tts-single
Content-Type: application/json

{
  "text": "This is a test text",
  "tts_endpoint": "http://localhost:8002",
  "ref_audio_path": "C:/path/to/reference.wav",
  "language": "zh"
}
```

### 3. AI Rewrite

```
POST /api/llm-rewrite
Content-Type: application/json

{
  "text": "Original text",
  "mode": "rewrite",
  "api_key": "your-api-key",
  "api_base": "https://api.example.com/v1",
  "model": "gpt-4"
}
```

### 4. Video Export

```
POST /api/export-video
Content-Type: application/json

{
  "ppt_path": "C:/path/to/presentation.pptx",
  "narrations": ["First page narration", "Second page narration", "..."],
  "output_path": "C:/path/to/output.mp4",
  "tts_endpoint": "http://localhost:8002",
  "resolution": "1920:1080",
  "bgm_path": "C:/path/to/bgm.mp3",
  "bgm_volume": 0.10
}
```

### 5. Progress Query (WebSocket)

```
GET /ws/progress/{task_id}
```

## 🎨 Theme System

Three built-in themes:

| Theme | Description |
|------|------|
| **Dark** | CapCut-style cyan-blue dark theme (default) |
| **Light** | Clean light theme |
| **System Follow** | Auto-adapts to operating system theme |

Theme switching uses dual-persistence scheme (localStorage + IPC), with inline HTML scripts to prevent flickering.

## 📝 Mock Mode Instructions

Development environment uses Mock mode by default, all business interfaces are simulated:

| Interface | Mock Behavior |
|------|-----------|
| PPT Parsing | Accepts any file, simulates 2-3 second parsing, generates solid-color placeholder thumbnails |
| Speech Synthesis | Returns simulated audio URL |
| AI Rewrite | Simulates 1-2 second delay, returns original text + mode suffix |
| Video Export | 4-stage progress simulation, completes in ~5 seconds |

**Switch to real backend**: Modify service registration logic in `electron/services/index.ts`.

## 🐛 FAQ

### Q: Electron download fails during `npm install`?

A: Set Electron mirror:
```bash
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
```

### Q: PPT parsing fails?

A: Check if PPT to PDF engine is installed (PowerPoint/WPS/LibreOffice), or try saving PPT as PDF and import directly.

### Q: Video export fails?

A: Check:
1. ffmpeg is installed and added to PATH
2. Output directory has write permission
3. TTS service is running normally

### Q: White screen after packaging?

A: Check if `build.directories.output` in `package.json` is set to `release` (cannot be `dist`).

### Q: Styles not applied after theme switching?

A: Component styles must use CSS variables (`var(--bg-1)` etc.), do not hardcode colors.

## 🤝 Contribution Guidelines

Welcome to contribute! Please follow these guidelines:

1. Fork the project
2. Create feature branch (`feature/xxx`)
3. Commit code (follow Conventional Commits)
4. Create Pull Request

## 💬 Contact the Author / Feedback

| Channel | Info |
|---------|------|
| **Email** | [18210493942@163.com](mailto:18210493942@163.com) |
| **WeChat** | `m743106215` (please mention "SlideTalk" when adding) |
| **GitHub Profile** | [https://github.com/weibiaoyi](https://github.com/weibiaoyi) |
| **Bug Reports / Feedback** | Send an email or add on WeChat; [Issues](https://github.com/weibiaoyi/SlideTalk/issues) are also welcome |

**Discussion Group**: Scan the QR code to join

![my.jpg](resources/my.jpg)

For commercial licensing (attribution removal, integration into commercial products, etc.), simply add the author on WeChat `m743106215` for authorization.

## 📄 License

Copyright (C) 2026 WeiBiaoYi (weibiaoyi)

This project is **dual-licensed**. The source code is open-sourced under the [GNU AGPL-3.0](LICENSE):

**Open Source License (AGPL-3.0)**:
- You may use, study, and modify this project for free
- **If you distribute a modified version, you must release all modified source code under AGPL-3.0** and retain the original copyright notice; all derivative versions must remain open source and may not be used commercially in closed-source form
- Providing this software (or derivatives) as a network service is also subject to the AGPL-3.0 open-source obligations

**Commercial License**:
- For closed-source commercial use, attribution removal, integration into commercial products, or custom development, please contact the author for a commercial license exemption
- WeChat: `m743106215` | Email: [18210493942@163.com](mailto:18210493942@163.com)

**Disclaimer**: This software is provided "as is", without warranty of any kind. The author is not liable for any damages arising from the use of this software.

## 🙏 Acknowledgments

- [Vue.js](https://vuejs.org/) - Frontend framework
- [Electron](https://www.electronjs.org/) - Desktop application framework
- [FastAPI](https://fastapi.tiangolo.com/) - API framework
- [PyMuPDF](https://pymupdf.readthedocs.io/) - PDF processing
- [OmniVoice](https://github.com/OmniVoice/OmniVoice) - Speech synthesis
- [Lucide](https://lucide.com/) - Icon library

---

**SlideTalk** - Let your slides speak 🎤