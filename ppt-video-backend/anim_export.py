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

# -*- coding: utf-8 -*-
"""
PPT 动画保真导出（PowerPoint COM + CreateVideo）——探测对齐版

由 Electron 主进程 spawn 运行：
    python anim_export.py <manifest.json>

manifest 字段：
    pptx:        源 PPTX 路径（含用户动画，只读不改，内部复制副本操作）
    audios:      每页音频文件路径（缺页可为 ""，用 durations 时长生成静音）
    durations:   每页配音时长（秒），audios 缺页时的静音兜底
    output:      成品 mp4 输出路径（视频 + 拼接音频）
    ffmpeg:      ffmpeg 可执行文件路径
    ffprobe:     ffprobe 可执行文件路径
    resolution:  垂直分辨率（1080/720/1440/2160）
    fps:         帧率

进度协议（stdout 每行一个 JSON，Electron 解析转发；ensure_ascii=True 输出纯 ASCII，
中文转 \\uXXXX，规避中文 Windows 子进程管道 GBK 编码与 Electron UTF-8 解码不一致的乱码）：
    {"type":"progress","phase":"frame|mix","progress":0.5,"step":"probe","index":7,"total":23,"message":"..."}
    {"type":"done","output":"...","duration":15.2,"slide_durations":[...]}
    {"type":"error","message":"..."}
    step: probe|render|mix（UI 步骤清单定位当前阶段；index/total 为步骤内进度 x/y）

时序真相（2026-12-04 实测 PowerPoint 2013/15.0，修正旧模型）：
    1. 每页屏幕时长 = max(AdvanceTime, 该页动画链总时长) + 过渡 Duration + ~2 帧
       —— 单击(clickEffect)动画链同样计入页面时长（如 5×2s 飞入链会把页面撑到 ~11.7s）
    2. XML 无 <p:transition> 节点时，COM 仍读出 EntryEffect=513(默认 fade)/Duration=1.5
    3. 少数页过渡不生效（只加 ~0.25s），页面比模型偏短 ~1.2s
    4. 隔离渲染（每页删成单页演示文稿再 CreateVideo）可精确测得每页时长，
       且严格可加：Σ(隔离时长) == 整片渲染时长（实测 23 页分毫不差）
    5. 分辨率不影响时长，帧率影响（帧对齐粒度 1/fps）
    6. 过渡（EntryEffect≠0，如默认 fade 1.5s）是否计入成片时长是【逐次渲染随机】的
       （同一 PPT 两次导出 274.1s / 271.1s，差值恰为 1~2 个 fade），无过渡时页时长
       = max(AdvanceTime, 动画链) + ~1 帧，完全确定；动画链时长本身逐次渲染稳定
    7. 单击(onPageClick)动画在 CreateVideo 自动导出时的触发时机【不理会配音进度】：
       单击点被均匀铺在换页时长上（实测 1 次单击 + 35.8s 配音 → 单击被推迟到 ~18s，
       前半页一直空白；多击页则背靠背连播）。微软社区确认为已知设计缺陷，无开关可修

因此本脚本策略 = 去过渡 + 动画卡点重排 + 探测对齐：
    阶段 0  所有页 EntryEffect=0（去掉过渡硬切换，保留动画），消除时序随机性；
            单击动画组重排为自动卡点（L2 词级卡点：faster-whisper 转录配音拿
            字级时间线，动画组文本最早被读到的时刻 = 拍点；对齐不可用/乱序/未
            命中时回退均分；第 1 拍立即出现、组内相对时序保留），修复动画与配音脱节
    阶段 A  每页隔离探测（240p/最终帧率）→ 实测每页屏幕时长 D_i
    阶段 B  偏短页（D_i < 音频_i - 0.05s）回补 AdvanceTime 并复测（防御性保留）
    阶段 C  T_i = max(音频_i, D_i)；动画超时的页配音后自动补静音
    阶段 D  整片正式渲染，闸门校验 ΣT_i，按 T_i 拼接音频（音画逐页对齐）
"""
import sys
import os
import json
import re
import time
import shutil
import atexit
import tempfile
import subprocess
import traceback

import win32com.client
from win32com.client import gencache

# 显式加载 makepy 生成的类型库（否则早期绑定下命名参数调用 CreateVideo 会失败）
# 本机 typelib 版本：Office 2.7 / PowerPoint 2.11
for _guid, _ver in [("{2DF8D04C-5BFA-101B-BDE5-00AA0044DE52}", (2, 7)),
                    ("{91493440-5A91-11CF-8700-00AA0060263B}", (2, 11))]:
    try:
        gencache.EnsureModule(_guid, 0, *_ver)
    except Exception:
        pass  # 命名参数调用会走兜底的位置参数链

MIN_ADVANCE = 0.3             # AdvanceTime 下限，防止被压成 0
DURATION_TOLERANCE = 1.5      # 成品视频与目标总时长容差
DEFICIT_THRESHOLD = 0.05      # 页面实测短于音频超过该值 → 回补 AdvanceTime
PROBE_RESOLUTION = 240        # 探测渲染分辨率（不影响时长，实测验证）
PROBE_POLL = 0.5
PROBE_TIMEOUT = 180.0
RENDER_POLL = 2.0
RENDER_TIMEOUT = 900.0        # 整片渲染最长等待（4k/多页时渲染慢）

# L2 词级卡点：faster-whisper 转录配音 → 字级时间线 → 动画组文本匹配定位拍点
WHISPER_MODEL = "base"       # 中文词级时间戳质量/速度折中（tiny 乱码多，small 慢 2~3 倍）
INVERSION_TOL = 0.5          # 拍点乱序容差（秒）：朗读顺序与动画顺序冲突 → 整页回退均分

# MsoAnimTriggerType：单击/从上一项开始/从上一项之后（makepy 常量优先，失败用字面值）
try:
    from win32com.client import constants as _cst
    TT_CLICK = int(_cst.msoAnimTriggerOnPageClick)
    TT_WITH = int(_cst.msoAnimTriggerWithPrevious)
    TT_AFTER = int(_cst.msoAnimTriggerAfterPrevious)
except Exception:
    TT_CLICK, TT_WITH, TT_AFTER = 1, 2, 3


def emit(obj: dict) -> None:
    # ensure_ascii=True：输出纯 ASCII（中文转 \uXXXX），彻底规避子进程管道
    # GBK（中文 Windows 默认）与 Electron UTF-8 解码错配导致的乱码
    print(json.dumps(obj, ensure_ascii=True), flush=True)


def progress(phase: str, p: float, msg: str,
             step: str | None = None, index: int | None = None, total: int | None = None) -> None:
    obj = {"type": "progress", "phase": phase, "progress": round(p, 4), "message": msg}
    if step is not None:
        obj["step"] = step
        if index is not None and total is not None:
            obj["index"] = index
            obj["total"] = total
    emit(obj)


def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError(f"命令失败 {cmd[0]}: {r.stderr[-1500:] if r.stderr else '(无输出)'}")
    return r


def ffprobe_duration(ffprobe: str, f: str) -> float:
    r = run([ffprobe, "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", f])
    return float(r.stdout.strip())


def wait_video_done(mp4: str, timeout: float, poll: float, min_size: int, hits_need: int) -> None:
    """轮询 CreateVideo 输出：文件大小连续 hits_need 次不变视为完成"""
    t0 = time.time()
    last, hits = -1, 0
    while time.time() - t0 < timeout:
        if os.path.exists(mp4):
            sz = os.path.getsize(mp4)
            hits = hits + 1 if sz == last else 0
            if hits >= hits_need and sz > min_size:
                return
            last = sz
        time.sleep(poll)
    raise RuntimeError(f"CreateVideo 渲染超时（>{timeout:.0f}s）: {os.path.basename(mp4)}")


def apply_timing(slide, audio: float, advance_override: float | None):
    """设置单页换页时序：强制去掉过渡（EntryEffect=0 硬切换），保留页面动画。
    PowerPoint 2013 的换页过渡（fade 1.5s）是否计入成片时长是逐次渲染随机的，
    去掉后页时长 = max(AdvanceTime, 动画链) + ~1 帧，完全确定。
    返回应用的 AdvanceTime"""
    tr = slide.SlideShowTransition
    tr.EntryEffect = 0  # ppEffectNone：无过渡
    advance = audio
    if advance_override is not None:
        advance = advance_override
    advance = max(MIN_ADVANCE, advance)
    tr.AdvanceOnTime = -1  # msoTrue
    tr.AdvanceTime = round(advance, 3)
    return advance


def _timing_prop(eff, prop: str, default: float) -> float:
    try:
        v = getattr(eff.Timing, prop)
        return float(v) if v is not None else default
    except Exception:
        return default


def _split_groups(effects):
    """动画效果按触发分组：组首 = 首效果 或 onPageClick 触发的效果"""
    groups, cur = [], []
    for i, eff in enumerate(effects):
        if i == 0 or int(_timing_prop(eff, "TriggerType", TT_CLICK)) == TT_CLICK:
            if cur:
                groups.append(cur)
            cur = [i]
        else:
            cur.append(i)
    if cur:
        groups.append(cur)
    return groups


# ==================== L2 词级卡点：语音对齐 + 动画文本匹配 ====================
# 提词器思路：配音"读到哪"，动画就"点到哪"。faster-whisper 转录配音拿字级
# 时间线，动画组 shape 文本在时间线中的最早提及时刻 = 该组动画的拍点。

_STRIP_RE = re.compile(r"[\s，。、；：？！,.;:?!'\"“”‘’（）()\[\]【】—\-…·~～]")
_T2S = None


def _t2s_convert(s: str) -> str:
    """繁→简（whisper 中文常输出繁体）；opencc 不可用时原样返回"""
    global _T2S
    if _T2S is None:
        try:
            from opencc import OpenCC
            _T2S = OpenCC("t2s")
        except Exception:
            _T2S = False
    if _T2S:
        try:
            return _T2S.convert(s)
        except Exception:
            return s
    return s


def _norm_text(s: str) -> str:
    """匹配用归一化：去标点空白 + 繁转简"""
    return _STRIP_RE.sub("", _t2s_convert(s or ""))


def _find_pos(line: str, t: str) -> int:
    """在转录时间线字符串中找 shape 文本 t 的最早提及位置（下标），找不到返回 -1。
    顺序：精确子串 → 前缀递减 → 开头区域 k-gram → 短文本 2-gram
    （whisper 有同音错字，如 叛逆→判逆，需要模糊兜底）"""
    if not t or not line:
        return -1
    i = line.find(t)
    if i >= 0:
        return i
    for k in range(min(len(t), 10), 1, -1):
        i = line.find(t[:k])
        if i >= 0:
            return i
    for k in (4, 3):
        for a in range(0, min(len(t), 24) - k + 1):
            i = line.find(t[a:a + k])
            if i >= 0:
                return i
    if len(t) <= 6:
        for a in range(0, len(t) - 1):
            i = line.find(t[a:a + 2])
            if i >= 0:
                return i
    return -1


def _compute_beats(chars, dur: float, click_texts):
    """词级卡点拍点计算。chars = 配音转录字级时间线 [(字, start, end), ...]；
    click_texts = 各单击动画组的 [shape文本,...]。
    返回 (beats, mode)：mode "l2"=词级命中 / "l0"=回退均分。
    规则：第1拍恒为0（配音开始即有画面）；命中拍乱序（朗读顺序≠动画顺序）
    → 整页回退均分（比挤在同一点更稳）；未命中拍在邻拍间线性插值"""
    C = len(click_texts)
    if C == 0:
        return [], "none"
    l0 = [dur * j / C for j in range(C)]
    line = "".join(c[0] for c in chars) if chars else ""
    raw = [None] * C
    for j, texts in enumerate(click_texts):
        best = None
        for t in texts:
            tn = _norm_text(t)
            if not tn:
                continue
            i = _find_pos(line, tn)
            if i >= 0:
                b = chars[i][1]
                if best is None or b < best:
                    best = b
        raw[j] = best
    if raw[0] is not None:
        raw[0] = 0.0  # 第1拍恒为 0
    # 乱序检测：命中拍时间倒退超过容差 → 朗读顺序与动画顺序冲突，整页回退均分
    prev = raw[0]
    for j in range(1, C):
        if raw[j] is None:
            continue
        if prev is not None and raw[j] < prev - INVERSION_TOL:
            return l0, "l0"
        prev = raw[j]
    if all(b is None for b in raw):
        return l0, "l0"
    # 单调钳制（动画只能顺序播放）+ 未命中拍插值
    prev = 0.0
    for j in range(C):
        if raw[j] is not None:
            raw[j] = max(raw[j], prev)
            prev = raw[j]
    idxs = [j for j in range(C) if raw[j] is not None]
    if idxs[0] > 0:
        b = raw[idxs[0]]
        for k, j in enumerate(range(0, idxs[0])):
            raw[j] = b * k / idxs[0]
    for a, b in zip(idxs, idxs[1:]):
        if b - a > 1:
            span = raw[b] - raw[a]
            for k, j in enumerate(range(a + 1, b), 1):
                raw[j] = raw[a] + span * k / (b - a)
    if idxs[-1] < C - 1:
        a = idxs[-1]
        span = dur - raw[a]
        for k, j in enumerate(range(a + 1, C), 1):
            raw[j] = raw[a] + span * k / (C - a)
    cap = max(0.0, dur - 0.3)
    for j in range(C):
        raw[j] = min(raw[j], cap)
    return raw, "l2"


def _click_shape_texts(slide):
    """每页各单击动画组的 shape 文本列表（供语音匹配定位拍点）"""
    try:
        seq = slide.TimeLine.MainSequence
        n = int(seq.Count)
    except Exception:
        return []
    if n <= 0:
        return []
    effects = [seq(i + 1) for i in range(n)]
    out = []
    for g in _split_groups(effects):
        if int(_timing_prop(effects[g[0]], "TriggerType", TT_CLICK)) != TT_CLICK:
            continue
        texts = []
        for i in g:
            try:
                sh = effects[i].Shape
                if sh.HasTextFrame == -1:
                    t = sh.TextFrame.TextRange.Text
                    if t and t.strip():
                        texts.append(t.strip())
            except Exception:
                pass
        out.append(texts)
    return out


def align_transcripts(audios, n: int):
    """逐页转录配音 → 字级时间线。返回 list（每页 chars 或 None）；
    组件缺失/模型加载失败 → None（上层回退 L0 均分，不影响导出）"""
    usable = [i for i in range(n) if audios[i] and os.path.exists(audios[i])]
    if not usable:
        return None
    # 模型缓存放 LOCALAPPDATA（避免重复下载）；HF_ENDPOINT 默认国内镜像
    os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
    os.environ.setdefault("HF_HOME", os.path.join(
        os.environ.get("LOCALAPPDATA") or tempfile.gettempdir(),
        "ppt-video-assistant", "whisper"))
    try:
        from faster_whisper import WhisperModel
    except Exception as e:
        progress("frame", 0.02, f"语音对齐组件未安装（{e}），动画按配音时长均分卡点",
                 step="probe", index=0, total=1)
        return None
    try:
        model = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
    except Exception as e:
        progress("frame", 0.02, f"语音识别模型加载失败（{e}），动画按配音时长均分卡点",
                 step="probe", index=0, total=1)
        return None
    out = [None] * n
    for k, i in enumerate(usable):
        try:
            segs, _info = model.transcribe(audios[i], language="zh",
                                           word_timestamps=True, vad_filter=False)
            chars = []
            for s in segs:
                for w in (s.words or []):
                    for ch in _norm_text(w.word):
                        chars.append((ch, w.start, w.end))
            out[i] = chars
        except Exception:
            out[i] = None
        progress("frame", 0.02 + 0.03 * (k + 1) / len(usable),
                 f"语音词级对齐（动画卡点）{k + 1}/{len(usable)} 页",
                 step="probe", index=k + 1, total=len(usable))
    return out


def retimings(slide, audio: float, beats=None) -> None:
    """动画卡点重排：把单击(onPageClick)动画组改写为自动时序。
    - beats = 各单击组绝对拍点列表（L2 词级卡点）；缺省/长度不符 → 均分卡点
      （beat_j = audio * j / C，第 1 拍立即、末拍接近配音结束）
    - 组内相对时序（with/after + delay + duration 语义）原样保留，仅整组平移
    - 全自动（无单击）的序列不动
    修复 PowerPoint 2013 导出视频时自动单击被铺到页面中段、动画与配音脱节的问题
    （实测：1 次单击 + 35.8s 配音 → 单击被排到 ~18s，前半页一直空白）。"""
    try:
        seq = slide.TimeLine.MainSequence
        n = int(seq.Count)
    except Exception:
        return
    if n <= 0:
        return
    effects = [seq(i + 1) for i in range(n)]
    groups = _split_groups(effects)

    click_groups = [g for g in groups
                    if int(_timing_prop(effects[g[0]], "TriggerType", TT_CLICK)) == TT_CLICK]
    if not click_groups:
        return  # 全自动序列（页面加载即播），保留原排布
    C = len(click_groups)
    use_beats = beats is not None and len(beats) == C

    # 2) 各效果在组内的原始相对时刻（组首=0）：保留 with/after/delay/duration 语义
    rel = {}
    for g in groups:
        leader = g[0]
        rel[leader] = 0.0
        prev = leader
        for i in g[1:]:
            tt = int(_timing_prop(effects[i], "TriggerType", TT_WITH))
            d = _timing_prop(effects[i], "TriggerDelayTime", 0.0)
            if tt == TT_AFTER:
                dur = _timing_prop(effects[prev], "Duration", 0.0)
                if dur <= 0 or dur > 300:
                    dur = 0.0
                rel[i] = rel[prev] + dur + d
            else:
                rel[i] = rel[prev] + d
            prev = i

    # 3) 期望绝对时刻：词级拍点（钳制在页内）优先，否则均分；自动组锚定 0
    desired = {}
    for j, g in enumerate(click_groups):
        if use_beats:
            base = max(0.0, min(float(beats[j]), audio))
        else:
            base = audio * j / C
        for i in g:
            desired[i] = base + rel[i]
    for g in groups:
        if g[0] not in desired:
            for i in g:
                desired[i] = rel[i]

    # 4) 整链改写为 withPrevious + 链式 delay（delay 相对上一个效果的开始时刻，
    #    首个效果相对页面出现时刻）
    prev_start = 0.0
    for i, eff in enumerate(effects):
        delay = max(0.0, desired[i] - prev_start)
        try:
            eff.Timing.TriggerType = TT_WITH
            eff.Timing.TriggerDelayTime = round(delay, 3)
        except Exception:
            return  # 改写失败保留原动画（探测仍能测出真实页时长）
        prev_start += delay


def main() -> int:
    if len(sys.argv) < 2:
        emit({"type": "error", "message": "用法: anim_export.py <manifest.json>"})
        return 2
    with open(sys.argv[1], "r", encoding="utf-8-sig") as f:
        m = json.load(f)

    pptx = m["pptx"]
    audios = m["audios"]
    durations = m["durations"]
    output = m["output"]
    ffmpeg = m.get("ffmpeg", "ffmpeg")
    ffprobe = m.get("ffprobe", "ffprobe")
    resolution = int(m.get("resolution", 1080))
    fps = int(m.get("fps", 30))

    n = len(audios)
    if len(durations) != n:
        emit({"type": "error", "message": f"audios({n}) 与 durations({len(durations)}) 数量不一致"})
        return 2
    if not os.path.exists(pptx):
        emit({"type": "error", "message": f"源文件不存在: {pptx}"})
        return 2

    # 实际音频时长以 ffprobe 为准（durations 可能是旧值）
    real_durs = []
    for i, a in enumerate(audios):
        if a and os.path.exists(a):
            try:
                real_durs.append(ffprobe_duration(ffprobe, a))
                continue
            except Exception:
                pass
        real_durs.append(float(durations[i] or 3.0))
    total_audio = sum(real_durs)
    if total_audio <= 0:
        emit({"type": "error", "message": "所有页配音时长为 0，无法导出"})
        return 2

    # 中间产物（源副本/探测视频/无声视频/静音垫）放独立临时目录，不污染用户输出目录
    workdir = tempfile.mkdtemp(prefix="anim_export_")
    atexit.register(lambda: shutil.rmtree(workdir, ignore_errors=True))
    tmp_pptx = os.path.join(workdir, "anim_source_copy.pptx")
    shutil.copyfile(pptx, tmp_pptx)

    # ---------------------------------------------------------------- 阶段 A0: 语音词级对齐（L2 卡点）
    # faster-whisper 转录配音 → 字级时间线；失败/缺组件返回 None（均分兜底）
    transcripts = align_transcripts(audios, n)

    # ---------------------------------------------------------------- 阶段 A/B: 逐页隔离探测
    progress("frame", 0.05, f"正在启动 PowerPoint，逐页试渲染并按配音卡点重排 {n} 页动画",
             step="probe", index=0, total=n)
    app = win32com.client.gencache.EnsureDispatch("PowerPoint.Application")
    try:
        # 收集各页单击动画组 shape 文本 → 计算词级拍点（probe 会删页，须先整体收集）
        beats_arr = [None] * n
        l2_pages = 0
        if transcripts is not None:
            try:
                pres0 = app.Presentations.Open(tmp_pptx, True, False, False)
                try:
                    if pres0.Slides.Count >= n:
                        for i in range(n):
                            texts = _click_shape_texts(pres0.Slides(i + 1))
                            beats, mode = _compute_beats(transcripts[i], real_durs[i], texts)
                            beats_arr[i] = beats
                            if mode == "l2":
                                l2_pages += 1
                finally:
                    try:
                        pres0.Close()
                    except Exception:
                        pass
            except Exception:
                beats_arr = [None] * n
                l2_pages = 0
        if l2_pages:
            progress("frame", 0.05, f"词级卡点命中 {l2_pages}/{n} 页（其余按配音时长均分）",
                     step="probe", index=0, total=n)

        def probe(idx: int, advance_override: float | None):
            """单页隔离渲染：打开副本 → 删掉其他页 → 设时序 → 240p 试渲染 → ffprobe
            返回 (实测页时长, 实际应用的 AdvanceTime)"""
            pres = app.Presentations.Open(tmp_pptx, True, False, False)
            try:
                if pres.Slides.Count < n:
                    raise RuntimeError(f"PPT 页数({pres.Slides.Count}) 少于音频数({n})，请检查源文件")
                for j in range(pres.Slides.Count, 0, -1):
                    if j != idx + 1:
                        pres.Slides(j).Delete()
                adv = apply_timing(pres.Slides(1), real_durs[idx], advance_override)
                retimings(pres.Slides(1), real_durs[idx], beats_arr[idx])
                mp4 = os.path.join(workdir, f"probe_{idx:03d}.mp4")
                pres.CreateVideo(FileName=mp4, UseTimingsAndNarrations=True,
                                 VertResolution=PROBE_RESOLUTION, FramesPerSecond=fps)
                wait_video_done(mp4, PROBE_TIMEOUT, PROBE_POLL, 5_000, 3)
                return ffprobe_duration(ffprobe, mp4), adv
            finally:
                try:
                    pres.Close()
                except Exception:
                    pass

        # 初值计算与探测同步进行（advance 初值每页独立、确定性，最终渲染时重放同一逻辑）
        measured = [0.0] * n
        base_advances = [0.0] * n
        for i in range(n):
            measured[i], base_advances[i] = probe(i, None)
            excess = measured[i] - real_durs[i]
            tag = f"动画链 +{excess:.1f}s" if excess > 0.3 else ("偏短" if excess < -0.1 else "对齐")
            progress("frame", 0.05 + 0.45 * (i + 1) / n,
                     f"第 {i + 1} 页实测 {measured[i]:.1f}s（配音 {real_durs[i]:.1f}s，{tag}）",
                     step="probe", index=i + 1, total=n)

        # 阶段 B: 偏短页回补 AdvanceTime 并复测（过渡失效类，回补量 = 音频 - 实测）
        overrides: dict[int, float] = {}
        for i in range(n):
            deficit = real_durs[i] - measured[i]
            if deficit > DEFICIT_THRESHOLD:
                overrides[i] = base_advances[i] + deficit
        for k, i in enumerate(list(overrides.keys())):
            measured[i], _ = probe(i, overrides[i])
            progress("frame", 0.5 + 0.05 * (k + 1) / len(overrides),
                     f"第 {i + 1} 页偏短已回补，复测 {measured[i]:.1f}s（配音 {real_durs[i]:.1f}s）",
                     step="probe", index=k + 1, total=len(overrides))

        # 阶段 C: 目标时长 = max(音频, 实测)。动画超时页配音后补静音；仍偏短页接受小幅提前换页
        targets = [max(real_durs[i], measured[i]) for i in range(n)]
        total_target = sum(targets)
        warn_short = [i + 1 for i in range(n) if real_durs[i] - measured[i] > DEFICIT_THRESHOLD]
        if warn_short:
            progress("frame", 0.55, f"提示：第 {','.join(map(str, warn_short))} 页换页略早于配音结束（≤1s 内）",
                     step="probe", index=n, total=n)

        # ---------------------------------------------------------------- 阶段 D: 整片正式渲染
        progress("frame", 0.60, f"时序探测完成（全片目标 {total_target:.1f}s），正式渲染 {resolution}p/{fps}fps 视频",
                 step="render")
        silent_mp4 = os.path.join(workdir, "anim_silent.mp4")
        pres = app.Presentations.Open(tmp_pptx, True, False, False)
        try:
            if pres.Slides.Count < n:
                emit({"type": "error",
                      "message": f"PPT 页数({pres.Slides.Count}) 少于音频数({n})，请检查源文件"})
                return 2
            for i in range(n):
                apply_timing(pres.Slides(i + 1), real_durs[i], overrides.get(i))
                retimings(pres.Slides(i + 1), real_durs[i], beats_arr[i])
            pres.CreateVideo(FileName=silent_mp4, UseTimingsAndNarrations=True,
                             VertResolution=resolution, FramesPerSecond=fps)
            t0 = time.time()
            last, hits, reported = -1, 0, -1
            while time.time() - t0 < RENDER_TIMEOUT:
                if os.path.exists(silent_mp4):
                    sz = os.path.getsize(silent_mp4)
                    hits = hits + 1 if sz == last else 0
                    if hits >= 4 and sz > 50_000:
                        break
                    last = sz
                    el = int(time.time() - t0)
                    if el != reported and el % 10 == 0:
                        reported = el
                        mb = sz / 1024 / 1024
                        sz_txt = f"{mb:.1f} MB" if mb >= 0.1 else "渲染中"
                        progress("frame", 0.60 + 0.30 * min(1.0, el / 120),
                                 f"PowerPoint 正式渲染中... 已用 {el}s，{sz_txt}", step="render")
                time.sleep(RENDER_POLL)
            else:
                emit({"type": "error", "message": f"CreateVideo 渲染超时（>{RENDER_TIMEOUT:.0f}s）"})
                return 1
        finally:
            try:
                pres.Close()
            except Exception:
                pass
    finally:
        try:
            app.Quit()
        except Exception:
            pass

    # 时长闸门：整片实测必须与逐页探测之和一致（探测可加性已实测验证）
    dur_video = ffprobe_duration(ffprobe, silent_mp4)
    if abs(dur_video - total_target) > DURATION_TOLERANCE:
        emit({"type": "error",
              "message": f"视频时长 {dur_video:.1f}s 与逐页探测目标 {total_target:.1f}s 偏差过大"
                         f"（换页时序不稳定，可尝试关闭'保留 PPT 动画'用静态模式导出）"})
        return 1
    progress("mix", 0.9, f"视频渲染完成 {dur_video:.1f}s，正在按页对齐拼接音频", step="mix")

    # ---------------------------------------------------------------- 音频拼接（按 targets 逐页补齐）
    inputs = []
    filter_parts = []
    concat_refs = []
    for i, a in enumerate(audios):
        t = targets[i]
        # 注意：输入 0 是视频，音频输入从 1 开始编号
        if a and os.path.exists(a):
            inputs.extend(["-i", a])
            # atrim 防超长，apad 补静音到目标页时长
            filter_parts.append(
                f"[{len(concat_refs) + 1}:a]aresample=44100,atrim=0:{t:.3f},apad=whole_dur={t:.3f}[a{i}]")
        else:
            sil = os.path.join(workdir, f"sil_{i}.wav")
            run([ffmpeg, "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
                 "-t", f"{t:.3f}", sil])
            inputs.extend(["-i", sil])
            filter_parts.append(f"[{len(concat_refs) + 1}:a]anull[a{i}]")
        concat_refs.append(f"[a{i}]")

    filter_complex = ";".join(filter_parts) + ";" + "".join(concat_refs) + f"concat=n={n}:v=0:a=1[aout]"
    cmd = [ffmpeg, "-y", "-i", silent_mp4, *inputs,
           "-filter_complex", filter_complex,
           "-map", "0:v", "-map", "[aout]",
           "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", output]
    run(cmd)

    final_dur = ffprobe_duration(ffprobe, output)
    emit({"type": "done", "output": output, "duration": round(final_dur, 2),
          "slide_durations": [round(t, 3) for t in targets],
          "slide_audios": [round(d, 3) for d in real_durs],
          "l2_pages": l2_pages})
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        traceback.print_exc(file=sys.stderr)
        emit({"type": "error", "message": f"{e}"})
        sys.exit(1)
