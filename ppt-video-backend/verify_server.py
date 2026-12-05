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

"""PyInstaller 打包可行性验证脚本

验证三个关键依赖能否被正确打包并运行：
- PyMuPDF (fitz): C 扩展，PyInstaller 最大风险点
- python-pptx: 纯 Python，但有 xml 依赖
- fastapi + uvicorn: ASGI 服务
"""
import sys
import io
import fitz  # PyMuPDF
from pptx import Presentation
from fastapi import FastAPI
import uvicorn

app = FastAPI()


@app.get("/health")
def health():
    return {
        "status": "ok",
        "python": sys.version.split()[0],
        "pymupdf": fitz.__version__ if hasattr(fitz, "__version__") else "unknown",
        "pptx": "ok",
        "fastapi": "ok",
    }


@app.get("/test/pdf")
def test_pdf():
    """测试 PyMuPDF 能否在内存中创建 PDF 并渲染成图片"""
    # 创建一个最简单的单页 PDF
    doc = fitz.open()
    page = doc.new_page(width=200, height=200)
    page.insert_text((20, 100), "PyMuPDF works!", fontsize=20)
    pix = page.get_pixmap(dpi=72)
    img_bytes = pix.tobytes("png")
    doc.close()
    return {"rendered_png_bytes": len(img_bytes), "ok": True}


@app.get("/test/pptx")
def test_pptx():
    """测试 python-pptx 能否创建 pptx"""
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])  # 空白布局
    buf = io.BytesIO()
    prs.save(buf)
    return {"pptx_bytes": len(buf.getvalue()), "slides": len(prs.slides)}


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 17900
    print(f"[verify] starting on port {port}", flush=True)
    print(f"[verify] python={sys.version.split()[0]}", flush=True)
    print(f"[verify] pymupdf={fitz.__version__}", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")
