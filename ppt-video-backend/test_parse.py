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

"""测试 parse-ppt 接口 - 用 Python 避免 PowerShell 中文编码问题"""
import json
import urllib.request
import urllib.error

PPT_PATH = r"d:\project\python\PPT自动讲解\MiKa博主招募演讲.pptx"
URL = "http://127.0.0.1:17878/api/parse-ppt"

body = json.dumps({"file_path": PPT_PATH}).encode("utf-8")
req = urllib.request.Request(URL, data=body, headers={"Content-Type": "application/json"})
try:
    with urllib.request.urlopen(req) as resp:
        result = json.loads(resp.read().decode("utf-8"))
except urllib.error.HTTPError as e:
    print(f"HTTP {e.code} 错误:")
    print(e.read().decode("utf-8"))
    raise

print(f"名称: {result['name']}")
print(f"页数: {result['slide_count']}")
print("前3页:")
for s in result["slides"][:3]:
    ot = s["original_text"][:40].replace("\n", " ")
    print(f"  [页 {s['index']}] 原文({len(s['original_text'])}字): {ot}...")
    print(f"           备注({len(s['notes'])}字), 缩略图: {s['thumb_path']}")

import os
thumb = result["slides"][0]["thumb_path"]
print(f"\n缩略图文件存在: {os.path.exists(thumb)}")
print(f"缩略图大小: {os.path.getsize(thumb)} bytes")
