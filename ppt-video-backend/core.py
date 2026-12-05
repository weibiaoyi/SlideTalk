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

"""PPT 转视频后端 - 核心业务模块

包含：PPT 解析、TTS 代理、LLM 改写、视频导出、BGM 混音
所有外部工具（soffice/ffmpeg/PowerPoint/WPS）通过 subprocess 或 COM 调用，
TTS/LLM 通过 HTTP 调外部服务
"""
from __future__ import annotations

import asyncio
import base64
import functools
import hashlib
import io
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime
from typing import Optional

import fitz  # PyMuPDF
import httpx
from PIL import Image
from pptx import Presentation as PptxPresentation

# 微软在线 TTS（edge-tts，免费无 Key；缺失时对应引擎报错提示安装）
try:
    import edge_tts  # type: ignore
    _HAS_EDGE_TTS = True
except ImportError:
    _HAS_EDGE_TTS = False

logger = logging.getLogger(__name__)

# comtypes 仅 Windows 可用，用于调 PowerPoint / WPS COM 自动化
_IS_WINDOWS = sys.platform.startswith("win")
if _IS_WINDOWS:
    try:
        import comtypes.client  # type: ignore
        _HAS_COMTYPES = True
    except ImportError:
        _HAS_COMTYPES = False
else:
    _HAS_COMTYPES = False


# ----------------------------------------------------------------------
# 外部工具路径解析
# ----------------------------------------------------------------------
def resolve_soffice() -> str:
    """查找 soffice 可执行文件路径（优先 PATH，再试常见 Windows 安装路径）

    返回值:
        找到 -> 完整路径
        未找到 -> 字符串 "soffice"（调用时会失败，由上层处理）
    """
    found = shutil.which("soffice") or shutil.which("soffice.exe")
    if found:
        return found
    candidates = [
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ]
    for p in candidates:
        if os.path.exists(p):
            return p
    return "soffice"


def resolve_ffmpeg() -> str:
    """查找 ffmpeg 可执行文件路径"""
    found = shutil.which("ffmpeg") or shutil.which("ffmpeg.exe")
    return found or "ffmpeg"


# ----------------------------------------------------------------------
# PPT 转 PDF 引擎检测（PowerPoint / WPS / LibreOffice 多引擎回退）
# ----------------------------------------------------------------------
def _check_com_progid(progid: str) -> bool:
    """通过注册表检查 COM ProgID 是否注册（仅 Windows，快速无副作用）"""
    if not _IS_WINDOWS:
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, progid) as key:
            winreg.CloseKey(key)
        return True
    except FileNotFoundError:
        return False
    except Exception:
        return False


def detect_ppt_engines() -> list[dict]:
    """检测可用的 PPT→PDF 引擎，按优先级排序返回

    优先级：
      1. Microsoft PowerPoint (COM，保真度最高，Windows Office 用户零依赖)
      2. WPS Office (COM，国内用户常用)
      3. LibreOffice (soffice 命令行，跨平台兜底)

    Returns:
        [{"name": "powerpoint"|"wps"|"libreoffice",
          "display": "Microsoft PowerPoint"|...,
          "available": bool, "path": str|None}, ...]
    """
    engines = []

    # 1. Microsoft PowerPoint
    pp_available = _HAS_COMTYPES and _check_com_progid("PowerPoint.Application")
    engines.append({
        "name": "powerpoint",
        "display": "Microsoft PowerPoint",
        "available": bool(pp_available),
        "path": None,
    })

    # 2. WPS Office (演示组件 ProgID = KWPP.Application)
    wps_available = _HAS_COMTYPES and (
        _check_com_progid("KWPP.Application")
        or _check_com_progid("wps.application")
    )
    engines.append({
        "name": "wps",
        "display": "WPS Office",
        "available": bool(wps_available),
        "path": None,
    })

    # 3. LibreOffice
    soffice_path = resolve_soffice()
    libreoffice_available = (
        soffice_path != "soffice"  # resolve_soffice 返回 "soffice" 表示没找到
        or bool(shutil.which("soffice") or shutil.which("soffice.exe"))
    )
    engines.append({
        "name": "libreoffice",
        "display": "LibreOffice",
        "available": bool(libreoffice_available),
        "path": soffice_path if libreoffice_available else None,
    })

    return engines


def get_available_ppt_engines() -> list[dict]:
    """获取所有可用引擎（filter 后），按优先级排序"""
    return [e for e in detect_ppt_engines() if e["available"]]


# ----------------------------------------------------------------------
# 异步辅助
# ----------------------------------------------------------------------
async def run_blocking(func, *args, **kw):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, functools.partial(func, *args, **kw))


async def run_cmd(cmd: list[str]) -> tuple[bytes, bytes]:
    """异步执行命令，返回 (stdout, stderr)。失败抛 RuntimeError"""
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    stdout, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(f"{' '.join(cmd)}\n{stderr.decode(errors='replace')}")
    return stdout, stderr


async def _ppt_to_pdf_via_libreoffice(ppt_path: str, out_dir: str) -> str:
    """用 LibreOffice 把 PPT 转成 PDF，返回 PDF 路径

    使用独立 UserInstallation profile 避免与已运行的 LibreOffice 实例冲突。
    """
    os.makedirs(out_dir, exist_ok=True)
    lo_profile = os.path.join(WORK_DIR, "lo_profile").replace("\\", "/")
    cmd = [
        resolve_soffice(),
        f"-env:UserInstallation=file:///{lo_profile}",
        "--headless", "--convert-to", "pdf",
        ppt_path, "--outdir", out_dir
    ]
    try:
        await run_cmd(cmd)
    except RuntimeError as e:
        # soffice 即使 returncode 非 0 也可能已生成 PDF，继续检查文件；但失败原因必须记入日志
        logger.warning(f"LibreOffice 转换命令失败（继续检查是否已生成 PDF）: {e}")

    return _find_generated_pdf(ppt_path, out_dir)


def _find_generated_pdf(ppt_path: str, out_dir: str) -> str:
    """在 out_dir 中查找生成的 PDF 文件，找不到抛 RuntimeError"""
    base = os.path.splitext(os.path.basename(ppt_path))[0]
    expected = os.path.join(out_dir, base + ".pdf")
    if os.path.exists(expected):
        return expected
    # 扫描目录兜底
    pdfs = [f for f in os.listdir(out_dir) if f.lower().endswith(".pdf")]
    if pdfs:
        return os.path.join(out_dir, pdfs[0])
    raise RuntimeError(f"未生成 PDF，输出目录: {out_dir}")


def _ppt_to_pdf_via_com(progid: str, ppt_path: str, out_dir: str) -> str:
    """通过 COM 自动化调 PowerPoint / WPS 把 PPT 转 PDF（同步阻塞，Windows 专用）

    Args:
        progid: "PowerPoint.Application" 或 "KWPP.Application"
        ppt_path: PPT 文件路径
        out_dir: 输出目录

    Returns:
        生成的 PDF 完整路径
    """
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.splitext(os.path.basename(ppt_path))[0]
    pdf_path = os.path.join(out_dir, base + ".pdf")

    if not _HAS_COMTYPES:
        raise RuntimeError("comtypes 未安装，无法调用 COM")

    # 本函数经 run_in_executor 运行在线程池工作线程，COM 必须在每个线程显式初始化
    # （comtypes 仅在 import 时对主线程自动初始化），否则报 WinError -2147221008 尚未调用 CoInitialize
    comtypes.CoInitialize()

    app = None
    presentation = None
    try:
        app = comtypes.client.CreateObject(progid)
        # PowerPoint 要求 Visible=True 才能操作；WPS 一般不要求，但设置无副作用
        try:
            app.Visible = 1
        except Exception:
            pass

        # Open 参数: FileName, ReadOnly, Untitled, WithWindow
        # WithWindow=False 避免闪窗（PowerPoint 某些版本仍会短暂显示）
        try:
            presentation = app.Presentations.Open(
                os.path.abspath(ppt_path),
                ReadOnly=True,
                Untitled=False,
                WithWindow=False,
            )
        except Exception:
            # WPS 的 Open 签名略有不同，回退到最少参数
            presentation = app.Presentations.Open(os.path.abspath(ppt_path))

        # SaveAs 第 2 个参数 32 = ppSaveAsPDF
        presentation.SaveAs(os.path.abspath(pdf_path), 32)
        presentation.Close()
        presentation = None
    finally:
        try:
            if presentation:
                presentation.Close()
        except Exception:
            pass
        try:
            if app:
                app.Quit()
        except Exception:
            pass

    if not os.path.exists(pdf_path):
        raise RuntimeError(f"COM 转换未生成 PDF: {pdf_path}")
    return pdf_path


async def _ppt_to_pdf_via_powerpoint(ppt_path: str, out_dir: str) -> str:
    """PowerPoint COM 转 PDF（异步包装）"""
    return await run_blocking(_ppt_to_pdf_via_com, "PowerPoint.Application",
                              ppt_path, out_dir)


async def _ppt_to_pdf_via_wps(ppt_path: str, out_dir: str) -> str:
    """WPS Office COM 转 PDF（异步包装）"""
    # 优先 KWPP.Application（WPS 演示），失败回退 wps.application
    try:
        return await run_blocking(_ppt_to_pdf_via_com, "KWPP.Application",
                                  ppt_path, out_dir)
    except Exception:
        return await run_blocking(_ppt_to_pdf_via_com, "wps.application",
                                  ppt_path, out_dir)


async def ppt_to_pdf(ppt_path: str, out_dir: str) -> tuple[str, str]:
    """PPT 转 PDF 统一入口：按优先级尝试多引擎，自动回退

    Returns:
        (pdf_path, engine_name) - 成功返回 PDF 路径和使用的引擎名

    Raises:
        RuntimeError: 所有引擎都不可用或都失败时抛出，错误信息包含引导提示
    """
    engines = get_available_ppt_engines()
    if not engines:
        raise RuntimeError(
            "未检测到任何可用的 PPT 转 PDF 引擎。\n"
            "请选择以下任一方案：\n"
            "  1. 安装 Microsoft Office（推荐，Windows 用户多数已安装）\n"
            "  2. 安装 WPS Office（免费，国内常用）\n"
            "  3. 安装 LibreOffice（https://zh-cn.libreoffice.org/）\n"
            "  4. 或在 PowerPoint/WPS 中「另存为 PDF」后直接导入 PDF 文件"
        )

    errors = []
    for engine in engines:
        name = engine["name"]
        try:
            if name == "powerpoint":
                pdf_path = await _ppt_to_pdf_via_powerpoint(ppt_path, out_dir)
            elif name == "wps":
                pdf_path = await _ppt_to_pdf_via_wps(ppt_path, out_dir)
            elif name == "libreoffice":
                pdf_path = await _ppt_to_pdf_via_libreoffice(ppt_path, out_dir)
            else:
                continue
            logger.info(f"PPT→PDF 成功，引擎={name}")
            return pdf_path, name
        except Exception as e:
            err_msg = f"{engine['display']}({name}): {e}"
            errors.append(err_msg)
            logger.warning(f"PPT→PDF 引擎 {name} 失败: {e}")

    raise RuntimeError(
        "所有 PPT 转 PDF 引擎均失败：\n" + "\n".join(errors) +
        "\n\n建议：可在 PowerPoint/WPS 中「另存为 PDF」后直接导入 PDF 文件"
    )


# ----------------------------------------------------------------------
# 工作目录管理
# ----------------------------------------------------------------------
WORK_DIR = os.path.join(tempfile.gettempdir(), "ppt_video_backend")
os.makedirs(WORK_DIR, exist_ok=True)


def make_task_dir() -> str:
    """创建一个唯一的任务目录，返回路径"""
    task_id = datetime.now().strftime("%Y%m%d_%H%M%S") + "_" + uuid.uuid4().hex[:8]
    d = os.path.join(WORK_DIR, task_id)
    os.makedirs(d, exist_ok=True)
    return d


# ----------------------------------------------------------------------
# PPT 解析
# ----------------------------------------------------------------------
def _pdf_to_images(pdf_path: str, dpi: int = 150) -> list[Image.Image]:
    """用 PyMuPDF 把 PDF 每页转成 PIL Image"""
    doc = fitz.open(pdf_path)
    images = []
    zoom = dpi / 72
    matrix = fitz.Matrix(zoom, zoom)
    try:
        for page in doc:
            pix = page.get_pixmap(matrix=matrix, alpha=False)
            img = Image.open(io.BytesIO(pix.tobytes("png")))
            images.append(img)
    finally:
        doc.close()
    return images


def _extract_slide_text(slide) -> tuple[str, str]:
    """提取一页幻灯片的正文文本和备注文本"""
    # 正文：所有 shape 的 text
    body_parts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for para in shape.text_frame.paragraphs:
                line = "".join(run.text for run in para.runs).strip()
                if line:
                    body_parts.append(line)
    body_text = "\n".join(body_parts)

    # 备注
    notes_text = ""
    if slide.has_notes_slide:
        notes_text = slide.notes_slide.notes_text_frame.text.strip()

    return body_text, notes_text


def _extract_pdf_page_text(pdf_path: str) -> list[tuple[str, str]]:
    """从 PDF 每页提取文本，返回 [(body_text, notes_text), ...]

    PDF 没有"备注"概念，notes_text 始终为空字符串
    """
    doc = fitz.open(pdf_path)
    result = []
    try:
        for page in doc:
            text = page.get_text("text").strip()
            result.append((text, ""))
    finally:
        doc.close()
    return result


async def parse_ppt(ppt_path: str, thumb_dir: str) -> dict:
    """解析 PPT/PDF，返回结构化数据 + 生成每页缩略图

    支持的输入：
        - .ppt / .pptx → 多引擎转 PDF → 提取文本（python-pptx）+ 图片
        - .pdf → 直接提取文本（PyMuPDF）+ 图片

    Args:
        ppt_path: PPT 或 PDF 文件路径
        thumb_dir: 缩略图输出目录

    Returns:
        {
            "name": "文件名(无扩展)",
            "slide_count": N,
            "slides": [
                {"index": 0, "original_text": "...", "notes": "...", "thumb_path": "C:/.../thumb_0.jpg"}
            ],
            "engine": "powerpoint"|"wps"|"libreoffice"|"pdf_direct"
        }
    """
    if not os.path.exists(ppt_path):
        raise FileNotFoundError(f"文件不存在: {ppt_path}")

    os.makedirs(thumb_dir, exist_ok=True)
    name = os.path.splitext(os.path.basename(ppt_path))[0]
    ext = os.path.splitext(ppt_path)[1].lower()

    is_pdf = ext == ".pdf"

    if is_pdf:
        # PDF 直接导入模式：无需转换
        pdf_path = ppt_path
        engine_name = "pdf_direct"
        logger.info(f"直接导入 PDF: {ppt_path}")
    else:
        # PPT 模式：多引擎转 PDF
        pdf_dir = os.path.join(thumb_dir, "_pdf")
        pdf_path, engine_name = await ppt_to_pdf(ppt_path, pdf_dir)

    # PDF 转图片
    images = await run_blocking(_pdf_to_images, pdf_path)

    # 提取文本
    if is_pdf:
        # PDF 模式：用 PyMuPDF 提取文本（PDF 无备注）
        text_pairs = await run_blocking(_extract_pdf_page_text, pdf_path)
    else:
        # PPT 模式：用 python-pptx 提取正文+备注
        try:
            prs = await run_blocking(PptxPresentation, ppt_path)
            if len(images) != len(prs.slides):
                logger.warning(
                    f"PPT 页数({len(prs.slides)})与图片数({len(images)})不匹配，"
                    f"将以图片数为准"
                )
            text_pairs = []
            for slide in prs.slides:
                body, notes = await run_blocking(_extract_slide_text, slide)
                text_pairs.append((body, notes))
            # 若 pptx 页数与图片数不一致，按图片数对齐（缺失页用空文本）
            while len(text_pairs) < len(images):
                text_pairs.append(("", ""))
        except Exception as e:
            logger.warning(f"python-pptx 读取文本失败，回退到 PDF 文本提取: {e}")
            text_pairs = await run_blocking(_extract_pdf_page_text, pdf_path)

    slides = []
    for i, (img, (body_text, notes_text)) in enumerate(zip(images, text_pairs)):
        thumb_path = os.path.join(thumb_dir, f"thumb_{i:03d}.jpg")
        # 高清缩略图：宽度上限 1600px，保证前端主预览不模糊
        # （PDF 150 DPI 渲染约 1568px，保留原始分辨率，不损失清晰度）
        w, h = img.size
        target_w = 1600
        if w > target_w:
            new_h = int(h * target_w / w)
            img.resize((target_w, new_h), Image.LANCZOS).save(thumb_path, "JPEG", quality=92)
        else:
            img.save(thumb_path, "JPEG", quality=92)
        slides.append({
            "index": i,
            "original_text": body_text,
            "notes": notes_text,
            "thumb_path": thumb_path,
        })

    return {
        "name": name,
        "slide_count": len(slides),
        "slides": slides,
        "engine": engine_name,
    }


# ----------------------------------------------------------------------
# TTS 代理（调外部 OmniVoice 服务）
# ----------------------------------------------------------------------
# OmniVoice-Portable (tts-server.exe, OpenAI 兼容接口) 适配层
# ----------------------------------------------------------------------
_OMNI_LANG_MAP = {"zh": "chinese", "cn": "chinese", "chinese": "chinese",
                  "en": "english", "english": "english"}

# 已注册音色缓存（进程内存态：tts-server 重启后失效，合成失败时会自动重注册）
_registered_voices: set = set()


def _map_tts_language(language: Optional[str]) -> str:
    """把应用内语种代码（zh/en）映射为 OmniVoice 服务端语种名"""
    lang = (language or "zh").strip().lower()
    return _OMNI_LANG_MAP.get(lang, "chinese")


def _ref_to_wav_b64(ref_audio_path: str) -> str:
    """参考音频统一转 24kHz 单声道 16bit wav 后 base64 编码。

    便携版 tts-server 只接受标准 WAV（wav_b64 字段），
    mp3/m4a/flac 等格式需先经 ffmpeg 转换。
    """
    ffmpeg = resolve_ffmpeg()
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_wav = tmp.name
    try:
        subprocess.run(
            [ffmpeg, "-y", "-i", ref_audio_path, "-ac", "1", "-ar", "24000",
             "-acodec", "pcm_s16le", tmp_wav],
            check=True, capture_output=True, timeout=60,
        )
        with open(tmp_wav, "rb") as f:
            return base64.b64encode(f.read()).decode("ascii")
    finally:
        try:
            os.unlink(tmp_wav)
        except OSError:
            pass


def _voice_name(ref_audio_path: str, ref_text: str) -> str:
    """按参考音频路径 + 修改时间 + 逐字稿生成稳定音色名（内容变了自动换名重注册）"""
    stat = os.stat(ref_audio_path)
    key = f"{os.path.abspath(ref_audio_path)}|{stat.st_mtime_ns}|{ref_text}"
    return "v_" + hashlib.md5(key.encode("utf-8")).hexdigest()[:12]


async def _register_voice(client: httpx.AsyncClient, endpoint: str,
                          name: str, ref_audio_path: str, ref_text: str) -> None:
    """向 /v1/audio/voices 注册克隆音色（注册一次常驻服务内存）"""
    wav_b64 = await asyncio.to_thread(_ref_to_wav_b64, ref_audio_path)
    resp = await client.post(
        f"{endpoint}/v1/audio/voices",
        json={"name": name, "ref_text": ref_text, "wav_b64": wav_b64},
    )
    if resp.status_code != 200:
        raise RuntimeError(f"TTS 注册音色失败 (HTTP {resp.status_code}): {resp.text[:200]}")
    _registered_voices.add(name)
    logger.info(f"TTS 音色注册成功: {name} <- {ref_audio_path}")


# ----------------------------------------------------------------------
# 微软在线 TTS 适配层（edge-tts / Azure Speech REST）
# ----------------------------------------------------------------------
# 微软在线音色兜底（voiceId 未映射到具体音色时使用）
_MS_VOICE_FALLBACK = "zh-CN-XiaoxiaoNeural"


async def _tts_generate_edge(text: str, output_path: str, voice: str) -> None:
    """edge-tts 在线合成（微软 Edge 朗读服务，免费无 Key，需联网）→ mp3 → ffmpeg 转 wav"""
    if not _HAS_EDGE_TTS:
        raise RuntimeError("edge-tts 未安装，无法使用微软在线语音（请在后端环境执行: "
                           "uv pip install edge-tts）")
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        tmp_mp3 = tmp.name
    try:
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(tmp_mp3)
        ffmpeg = resolve_ffmpeg()
        subprocess.run(
            [ffmpeg, "-y", "-i", tmp_mp3, "-ac", "1", "-ar", "24000",
             "-acodec", "pcm_s16le", output_path],
            check=True, capture_output=True, timeout=60,
        )
    except Exception as e:
        # edge-tts 是微软 Edge 朗读的在线接口，失败多为网络问题或微软侧接口变更
        raise RuntimeError(
            f"微软在线语音合成失败（需联网；若持续失败请检查网络或更新 edge-tts）: {e}") from e
    finally:
        try:
            os.unlink(tmp_mp3)
        except OSError:
            pass


# Azure Speech 官方 REST 输出格式：24kHz 16bit 单声道 WAV（后端管线统一吃 wav）
_AZURE_OUTPUT_FORMAT = "riff-24khz-16bit-mono-pcm"


async def _tts_generate_azure(text: str, output_path: str, voice: str,
                              api_key: str, region: str) -> None:
    """Azure Speech 官方 REST 合成（免费层 F0 每月 50 万字符，需 API Key + Region）"""
    from xml.sax.saxutils import escape
    if not api_key or not region:
        raise RuntimeError("Azure TTS 需要配置 API Key 和 Region（在设置页填写）")
    # 音色名形如 zh-CN-XiaoxiaoNeural → 区域 zh-CN
    locale = voice.rsplit("-", 1)[0] if "-" in voice else "zh-CN"
    ssml = (f"<speak version='1.0' xml:lang='{locale}'>"
            f"<voice name='{escape(voice)}'>{escape(text)}</voice></speak>")
    url = f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1"
    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(url, content=ssml.encode("utf-8"), headers={
            "Ocp-Apim-Subscription-Key": api_key,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": _AZURE_OUTPUT_FORMAT,
            "User-Agent": "ppt-video-assistant",
        })
    if resp.status_code != 200:
        raise RuntimeError(f"Azure TTS 合成失败 (HTTP {resp.status_code}): {resp.text[:200]}")
    with open(output_path, "wb") as f:
        f.write(resp.content)


async def tts_generate(
    text: str,
    output_path: str,
    tts_endpoint: str,
    ref_audio_path: Optional[str] = None,
    ref_text: str = "",
    language: str = "zh",
    instructions: Optional[str] = None,
    engine: str = "omnivoice",
    ms_voice: Optional[str] = None,
    azure_api_key: str = "",
    azure_region: str = "",
) -> dict:
    """调用外部 TTS 服务合成语音

    Args:
        text: 要合成的文本
        output_path: 输出 wav 路径
        tts_endpoint: TTS 服务地址（如 http://localhost:8002，仅 omnivoice 引擎使用）
        ref_audio_path: 参考音频路径（声音克隆模式，可选，仅 omnivoice 引擎）
        ref_text: 参考音频逐字稿（克隆必填，服务端不做 ASR 自动转写）
        language: 语种
        instructions: 声音设计关键词（如"女"/"男"，与参考音频二选一，
                      词表：性别/年龄/音调/耳语/方言，逗号分隔）
        engine: TTS 引擎 omnivoice（本地克隆/声音设计）| edge（微软在线，免费无 Key）
                | azure（Azure Speech 官方，需 Key）
        ms_voice: 微软在线音色名（如 zh-CN-XiaoxiaoNeural，edge/azure 引擎使用）
        azure_api_key / azure_region: Azure 凭据（仅 azure 引擎）

    Returns:
        {"audio_path": "...", "duration": 5.2, "text": "..."}
    """
    # 微软在线引擎（edge/azure）：不支持克隆与声音设计，直接按音色名合成
    if engine in ("edge", "azure"):
        voice = (ms_voice or "").strip() or _MS_VOICE_FALLBACK
        logger.info(f"TTS 引擎={engine}, 音色={voice}")
        if engine == "azure":
            await _tts_generate_azure(text, output_path, voice,
                                     azure_api_key, azure_region)
        else:
            await _tts_generate_edge(text, output_path, voice)
        duration = _get_wav_duration(output_path)
        return {"audio_path": output_path, "duration": duration, "text": text}

    payload = {"input": text, "response_format": "wav",
               "language": _map_tts_language(language)}
    voice_name: Optional[str] = None

    # 声音设计模式：直接按关键词生成音色，不依赖参考音频/逐字稿
    if instructions and instructions.strip():
        payload["instructions"] = instructions.strip()

    async with httpx.AsyncClient(timeout=300.0) as client:
        if "instructions" not in payload and ref_audio_path and os.path.exists(ref_audio_path):
            ref_text_clean = (ref_text or "").strip()
            if ref_text_clean:
                voice_name = _voice_name(ref_audio_path, ref_text_clean)
                if voice_name not in _registered_voices:
                    await _register_voice(client, tts_endpoint, voice_name,
                                          ref_audio_path, ref_text_clean)
                payload["voice"] = voice_name
            else:
                logger.warning(
                    f"TTS 参考音频缺少 refText，便携版服务无法自动转写，本次使用默认音色: {ref_audio_path}")
        elif ref_audio_path:
            logger.warning(f"TTS 无参考音频或文件不存在: {ref_audio_path}")

        resp = await client.post(f"{tts_endpoint}/v1/audio/speech", json=payload)

        # tts-server 重启后已注册音色丢失（内存态）：自动重注册并重试一次
        if resp.status_code != 200 and voice_name:
            logger.warning(f"TTS 合成失败(疑似音色失效)，重注册后重试: "
                           f"HTTP {resp.status_code} {resp.text[:200]}")
            _registered_voices.discard(voice_name)
            try:
                await _register_voice(client, tts_endpoint, voice_name,
                                       ref_audio_path, (ref_text or "").strip())
                resp = await client.post(f"{tts_endpoint}/v1/audio/speech", json=payload)
            except RuntimeError as e:
                logger.warning(f"TTS 重注册音色失败: {e}")

    if resp.status_code != 200:
        raise RuntimeError(f"TTS 合成失败 (HTTP {resp.status_code}): {resp.text[:200]}")

    with open(output_path, "wb") as f:
        f.write(resp.content)

    # 计算时长（用 wave 模块读 wav 头）
    duration = _get_wav_duration(output_path)

    return {"audio_path": output_path, "duration": duration, "text": text}


def _get_wav_duration(wav_path: str) -> float:
    """读取 wav 文件时长（秒）"""
    import wave
    try:
        with wave.open(wav_path, "rb") as wf:
            return wf.getnframes() / wf.getframerate()
    except Exception:
        return 0.0


# ----------------------------------------------------------------------
# LLM 改写
# ----------------------------------------------------------------------
async def llm_rewrite(
    text: str,
    mode: str,
    api_key: str,
    api_base: str,
    model: str,
) -> str:
    """调用 OpenAI 兼容接口做文本改写

    mode: rewrite | expand | condense
    """
    prompts = {
        "rewrite": "请改写以下讲解文案，使其更流畅自然、逻辑更清晰，保持原意不变。只输出改写后的文案：\n\n",
        "expand": "请扩写以下讲解文案，补充必要细节和过渡，使内容更丰富生动。只输出扩写后的文案：\n\n",
        "condense": "请精简以下讲解文案，保留核心要点，使其更简洁有力。只输出精简后的文案：\n\n",
    }
    sys_prompt = prompts.get(mode, prompts["rewrite"]) + text

    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            f"{api_base}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "messages": [{"role": "user", "content": sys_prompt}],
                "temperature": 0.7,
            },
        )
    if resp.status_code != 200:
        raise RuntimeError(f"LLM 请求失败 (HTTP {resp.status_code}): {resp.text[:200]}")

    data = resp.json()
    return data["choices"][0]["message"]["content"].strip()


# ----------------------------------------------------------------------
# 视频导出
# ----------------------------------------------------------------------
async def create_video_segment(image_path: str, audio_path: str, output_path: str,
                                resolution: str = "1920:1080"):
    """单页视频片段：图片 + 音频 → mp4"""
    await run_cmd([
        resolve_ffmpeg(), "-y", "-loop", "1", "-i", image_path, "-i", audio_path,
        "-vf", f"scale={resolution}",
        "-c:v", "libx264", "-tune", "stillimage",
        "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-shortest",
        output_path
    ])


async def merge_video_segments(video_segments: list[str], output_path: str):
    """合并多个视频片段"""
    list_file = output_path.replace(".mp4", "_list.txt")
    with open(list_file, "w", encoding="utf-8") as f:
        for seg in video_segments:
            # ffmpeg concat 要求路径用正斜杠或转义
            seg_norm = seg.replace("\\", "/")
            f.write(f"file '{seg_norm}'\n")

    await run_cmd([
        resolve_ffmpeg(), "-y", "-f", "concat", "-safe", "0", "-i", list_file,
        "-c", "copy", output_path
    ])
    if os.path.exists(list_file):
        os.remove(list_file)


async def mix_bgm(video_path: str, bgm_path: str, output_path: str,
                  bgm_volume: float = 0.10, vocal_volume: float = 1.5):
    """给视频混入 BGM"""
    await run_cmd([
        resolve_ffmpeg(), "-y",
        "-i", video_path,
        "-stream_loop", "-1", "-i", bgm_path,
        "-filter_complex",
        f"[0:a]volume={vocal_volume}[a1];[1:a]volume={bgm_volume}[a2];"
        f"[a1][a2]amix=inputs=2:duration=first:normalize=0[aout]",
        "-map", "0:v", "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "aac", "-b:a", "192k",
        output_path,
    ])


async def export_video(
    task_id: str,
    ppt_path: str,
    narrations: list[str],
    output_path: str,
    tts_endpoint: str,
    progress_cb,
    ref_audio_path: Optional[str] = None,
    ref_text: str = "",
    language: str = "zh",
    instructions: Optional[str] = None,
    resolution: str = "1920:1080",
    bgm_path: Optional[str] = None,
    bgm_volume: float = 0.10,
) -> str:
    """完整视频导出流程

    progress_cb(phase: str, progress: float, message: str, current: int, total: int)
    返回最终视频路径
    """
    task_dir = os.path.dirname(output_path)
    os.makedirs(task_dir, exist_ok=True)

    # === 阶段 1: PPT → PDF → 图片 ===
    await progress_cb("frame", 0.05, "正在转换 PPT 为图片", 0, 0)
    pdf_dir = os.path.join(task_dir, "_pdf")
    pdf_path = await soffice_to_pdf(ppt_path, pdf_dir)

    images = await run_blocking(_pdf_to_images, pdf_path)
    prs = await run_blocking(PptxPresentation, ppt_path)
    if len(images) != len(prs.slides):
        raise RuntimeError(f"PPT 页数({len(prs.slides)})与图片数({len(images)})不匹配")

    total = len(prs.slides)
    await progress_cb("frame", 0.10, f"PPT 解析完成，共 {total} 页", 0, total)

    # === 阶段 2: 逐页 TTS + 生成视频片段 ===
    video_segments = []
    with tempfile.TemporaryDirectory(dir=task_dir) as temp_path:
        for i, (slide, image) in enumerate(zip(prs.slides, images)):
            # 进度：voice 阶段 10%~40%，frame 阶段 40%~70%
            voice_progress = 0.10 + (i / max(total, 1)) * 0.30
            frame_progress = 0.40 + (i / max(total, 1)) * 0.30
            await progress_cb("voice", voice_progress, f"正在合成第 {i+1}/{total} 页语音", i+1, total)

            # 取旁白：用户提供 > PPT 备注 > 兜底
            if i < len(narrations) and narrations[i].strip():
                notes = narrations[i]
            else:
                notes = slide.notes_slide.notes_text_frame.text if slide.has_notes_slide else ""
                if not notes.strip():
                    notes = f"这是第 {i + 1} 页幻灯片"

            image_path = os.path.join(temp_path, f"frame_{i}.jpg")
            image.save(image_path, "JPEG", quality=95)

            audio_path = os.path.join(temp_path, f"frame_{i}.wav")
            try:
                await tts_generate(
                    notes, audio_path, tts_endpoint,
                    ref_audio_path=ref_audio_path,
                    ref_text=ref_text,
                    language=language,
                    instructions=instructions,
                )
            except Exception as e:
                # TTS 失败兜底：生成 3 秒静音
                _write_silence_wav(audio_path, 3.0)

            await progress_cb("frame", frame_progress, f"正在合成第 {i+1}/{total} 页画面", i+1, total)
            segment_path = os.path.join(temp_path, f"segment_{i}.mp4")
            await create_video_segment(image_path, audio_path, segment_path, resolution)
            video_segments.append(segment_path)

        # === 阶段 3: 合并片段 ===
        await progress_cb("mix", 0.75, "正在合并视频片段", total, total)
        await merge_video_segments(video_segments, output_path)

    # === 阶段 4: BGM 混音 ===
    final_path = output_path
    if bgm_path and os.path.exists(bgm_path):
        await progress_cb("mix", 0.85, "正在混入背景音乐", total, total)
        bgm_output = output_path.replace(".mp4", "_bgm.mp4")
        await mix_bgm(output_path, bgm_path, bgm_output, bgm_volume=bgm_volume)
        final_path = bgm_output

    # === 阶段 5: 输出完成 ===
    await progress_cb("output", 1.0, "视频导出完成", total, total)
    return final_path


def _write_silence_wav(path: str, duration: float = 3.0, sample_rate: int = 22050):
    """生成静音 wav 文件（TTS 失败兜底）"""
    import numpy as np
    import wave
    samples = np.zeros(int(sample_rate * duration), dtype=np.int16)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(samples.tobytes())
