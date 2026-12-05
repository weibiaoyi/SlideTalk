# SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
# Copyright (C) 2026 魏彪毅 (weibiaoyi)
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU Affero General Public License as published
# by the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
# GNU Affero General Public License for more details.
#
# You should have received a copy of the GNU Affero General Public License
# along with this program. If not, see <https://www.gnu.org/licenses/>.

"""PPT 转视频后端 - FastAPI 入口

接口设计对齐前端 mock 的 4 个业务接口：
  - POST /api/parse-ppt    → 对应 ppt:parse（支持 .ppt/.pptx/.pdf）
  - POST /api/tts-single   → 对应 tts:generate
  - POST /api/llm-rewrite  → 对应 llm:rewrite
  - POST /api/export-video → 对应 export:video (配合 WS 进度推送)

外部依赖（运行时，按优先级自动回退）：
  - PPT 转 PDF：Microsoft PowerPoint (COM) → WPS Office (COM) → LibreOffice (soffice)
    三者任一可用即可；都没有时支持用户手动另存为 PDF 后直接导入
  - ffmpeg - 视频合成/混音
  - 外部 TTS 服务（如 OmniVoice，URL 由前端传入）
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import sys
import traceback
from typing import Optional

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

import core

# 配置日志：让 core.py 中的 logger.info/warning 能输出到 stderr（被 Electron 捕获写入 python-backend.log）
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(name)s] %(levelname)s: %(message)s',
    stream=sys.stderr,
)


app = FastAPI(title="PPT Video Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# 全局异常处理：打印完整 traceback 方便调试
@app.exception_handler(Exception)
async def debug_exception_handler(request: Request, exc: Exception):
    tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
    print(f"[ERROR] {request.method} {request.url.path}\n{tb}", flush=True)
    return HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}")


# ----------------------------------------------------------------------
# 请求模型
# ----------------------------------------------------------------------
class ParsePptRequest(BaseModel):
    file_path: str
    thumb_dir: Optional[str] = None  # 缩略图输出目录，不传则用任务目录


class TtsRequest(BaseModel):
    text: str
    tts_endpoint: str
    ref_audio_path: Optional[str] = None
    ref_text: str = ""
    language: str = "zh"
    instructions: Optional[str] = None  # 声音设计关键词（与参考音频二选一）
    engine: str = "omnivoice"  # omnivoice | edge | azure
    ms_voice: Optional[str] = None  # 微软在线音色名（edge/azure 引擎）
    azure_api_key: str = ""
    azure_region: str = ""


class LlmRewriteRequest(BaseModel):
    text: str
    mode: str  # rewrite | expand | condense
    api_key: str
    api_base: str
    model: str


class ExportRequest(BaseModel):
    ppt_path: str
    narrations: list[str]
    output_path: str
    tts_endpoint: str
    ref_audio_path: Optional[str] = None
    ref_text: str = ""
    language: str = "zh"
    instructions: Optional[str] = None  # 声音设计关键词（与参考音频二选一）
    resolution: str = "1920:1080"
    bgm_path: Optional[str] = None
    bgm_volume: float = 0.10


# ----------------------------------------------------------------------
# 任务状态 & WS 连接管理
# ----------------------------------------------------------------------
tasks_store: dict[str, dict] = {}
ws_connections: dict[str, WebSocket] = {}


async def push_progress(task_id: str, phase: str, progress: float, message: str,
                        current: int, total: int):
    """推送进度到 WS 并记录到 store"""
    payload = {
        "task_id": task_id,
        "phase": phase,
        "progress": round(progress, 4),
        "message": message,
        "current_slide": current,
        "total_slides": total,
    }
    tasks_store[task_id]["last_progress"] = payload
    ws = ws_connections.get(task_id)
    if ws:
        try:
            await ws.send_json(payload)
        except Exception:
            pass


# ----------------------------------------------------------------------
# 健康检查
# ----------------------------------------------------------------------
@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": "1.0.0",
        # 多引擎信息（前端可用于提示用户当前可用引擎）
        "ppt_engines": core.detect_ppt_engines(),
        "ppt_engines_available": [e["name"] for e in core.get_available_ppt_engines()],
        # 向后兼容：保留旧字段（前端旧版本可能仍在读）
        "soffice": core.resolve_soffice(),
        "ffmpeg": core.resolve_ffmpeg(),
    }


# ----------------------------------------------------------------------
# 1. PPT/PDF 解析
# ----------------------------------------------------------------------
@app.post("/api/parse-ppt")
async def api_parse_ppt(req: ParsePptRequest):
    try:
        thumb_dir = req.thumb_dir or os.path.join(core.make_task_dir(), "thumbs")
        result = await core.parse_ppt(req.file_path, thumb_dir)
        return result
    except FileNotFoundError as e:
        # 文件不存在 → 404
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        # 引擎不可用 / 转换失败 → 503（服务不可用，错误信息已包含引导提示）
        traceback.print_exc()
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ----------------------------------------------------------------------
# 2. 单页 TTS（句子级缓存）
# ----------------------------------------------------------------------
# 同一「句子 + 引擎 + 音色」重复合成时直接命中本地缓存，不再请求微软在线/
# Azure/OmniVoice —— 反复改单页脚本、多次导出同一项目时显著提速并规避在线引擎限流。
# 缓存位于 temp/ppt_video_backend/tts_cache（音频 .wav + 元数据 .json 同名成对）。
TTS_CACHE_DIR = os.path.join(core.WORK_DIR, "tts_cache")
os.makedirs(TTS_CACHE_DIR, exist_ok=True)


def _tts_cache_key(req: TtsRequest) -> str:
    """缓存键 = 引擎 + 音色参数 + 文本 的 SHA-256（密钥不参与，避免落到磁盘日志）"""
    payload = {
        "engine": req.engine,
        "text": req.text,
        "ms_voice": req.ms_voice,
        "ref_audio_path": req.ref_audio_path,
        "ref_text": req.ref_text,
        "language": req.language,
        "instructions": req.instructions,
        "azure_region": req.azure_region,
        # OmniVoice 换了服务实例音色可能不同，端点参与 key 防串缓存
        "tts_endpoint": req.tts_endpoint if req.engine == "omnivoice" else "",
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _load_cached_tts(key: str) -> Optional[dict]:
    """命中返回 {audio_path, duration, text}，未命中返回 None"""
    meta_path = os.path.join(TTS_CACHE_DIR, f"{key}.json")
    try:
        if not os.path.exists(meta_path):
            return None
        with open(meta_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if data.get("audio_path") and os.path.exists(data["audio_path"]):
            return data
    except Exception:
        pass
    return None


@app.post("/api/tts-single")
async def api_tts_single(req: TtsRequest):
    try:
        key = _tts_cache_key(req)
        cached = _load_cached_tts(key)
        if cached:
            print(f"[tts-cache] HIT: engine={req.engine}, text={req.text[:20]}...", flush=True)
            return cached

        task_dir = core.make_task_dir()
        output_path = os.path.join(task_dir, f"tts_{os.getpid()}.wav")
        result = await core.tts_generate(
            text=req.text,
            output_path=output_path,
            tts_endpoint=req.tts_endpoint,
            ref_audio_path=req.ref_audio_path,
            ref_text=req.ref_text,
            language=req.language,
            instructions=req.instructions,
            engine=req.engine,
            ms_voice=req.ms_voice,
            azure_api_key=req.azure_api_key,
            azure_region=req.azure_region,
        )
        # 写入句子级缓存：音频移入缓存目录 + 元数据 sidecar（写失败不影响返回）
        try:
            wav_path = os.path.join(TTS_CACHE_DIR, f"{key}.wav")
            os.replace(result["audio_path"], wav_path)
            cached = dict(result)
            cached["audio_path"] = wav_path
            with open(os.path.join(TTS_CACHE_DIR, f"{key}.json"), "w", encoding="utf-8") as f:
                json.dump(cached, f, ensure_ascii=False)
            print(f"[tts-cache] MISS→STORE: engine={req.engine}, text={req.text[:20]}...", flush=True)
            return cached
        except Exception as cache_err:
            print(f"[tts-cache] 写入失败（忽略）: {cache_err}", flush=True)
            return result
    except Exception as e:
        import traceback
        err_detail = traceback.format_exc()
        print(f"[tts-single] ERROR: {err_detail}", flush=True)
        raise HTTPException(status_code=500, detail=str(e))


# ----------------------------------------------------------------------
# 3. LLM 改写
# ----------------------------------------------------------------------
@app.post("/api/llm-rewrite")
async def api_llm_rewrite(req: LlmRewriteRequest):
    try:
        result = await core.llm_rewrite(
            text=req.text,
            mode=req.mode,
            api_key=req.api_key,
            api_base=req.api_base,
            model=req.model,
        )
        return {"text": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ----------------------------------------------------------------------
# 4. 视频导出（异步任务 + WS 进度）
# ----------------------------------------------------------------------
@app.post("/api/export-video")
async def api_export_video(req: ExportRequest):
    task_id = f"export_{os.getpid()}_{int(asyncio.get_event_loop().time() * 1000)}"
    tasks_store[task_id] = {
        "status": "pending",
        "request": req.model_dump(),
        "output_path": req.output_path,
    }
    # 异步启动导出
    asyncio.create_task(_run_export(task_id, req))
    return {"task_id": task_id}


async def _run_export(task_id: str, req: ExportRequest):
    tasks_store[task_id]["status"] = "running"

    async def cb(phase, progress, message, current, total):
        await push_progress(task_id, phase, progress, message, current, total)

    try:
        final_path = await core.export_video(
            task_id=task_id,
            ppt_path=req.ppt_path,
            narrations=req.narrations,
            output_path=req.output_path,
            tts_endpoint=req.tts_endpoint,
            progress_cb=cb,
            ref_audio_path=req.ref_audio_path,
            ref_text=req.ref_text,
            language=req.language,
            instructions=req.instructions,
            resolution=req.resolution,
            bgm_path=req.bgm_path,
            bgm_volume=req.bgm_volume,
        )
        tasks_store[task_id].update(
            status="completed",
            final_path=final_path,
        )
        # 推送完成
        await push_progress(task_id, "output", 1.0, "导出完成", 0, 0)
    except Exception as e:
        tasks_store[task_id].update(status="failed", error=str(e))
        await push_progress(task_id, "output", 1.0, f"导出失败: {e}", 0, 0)


@app.websocket("/ws/progress/{task_id}")
async def ws_progress(websocket: WebSocket, task_id: str):
    if task_id not in tasks_store:
        await websocket.close(code=4004, reason="Task not found")
        return
    await websocket.accept()
    ws_connections[task_id] = websocket
    # 连接建立后立即推送已有进度
    last = tasks_store[task_id].get("last_progress")
    if last:
        await websocket.send_json(last)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        ws_connections.pop(task_id, None)


@app.get("/api/task/{task_id}")
async def get_task(task_id: str):
    if task_id not in tasks_store:
        raise HTTPException(status_code=404, detail="Task not found")
    t = tasks_store[task_id]
    return {
        "task_id": task_id,
        "status": t["status"],
        "output_path": t.get("final_path") or t.get("output_path"),
        "error": t.get("error"),
    }


# ----------------------------------------------------------------------
# 文件访问（缩略图、音频、视频）- 前端用 file:// 协议直接访问更高效
# 这里保留 FileResponse 作为兜底
# ----------------------------------------------------------------------
@app.get("/api/file")
async def get_file(path: str):
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path)


# ----------------------------------------------------------------------
# 入口
# ----------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 17878
    print(f"[ppt-video-backend] starting on port {port}", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")
