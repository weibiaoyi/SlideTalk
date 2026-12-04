@echo off
REM ============================================================
REM PPT Video Backend - PyInstaller Build Script
REM Output: dist/ppt-video-backend.exe (single file, ~56MB)
REM ============================================================

setlocal
cd /d "%~dp0"

echo [1/3] Checking virtual environment...
if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] .venv not found. Please run first:
    echo   uv venv --python 3.11 .venv
    echo   uv pip install --python .venv\Scripts\python.exe -r requirements.txt pyinstaller
    exit /b 1
)
if not exist ".venv\Scripts\pyinstaller.exe" (
    echo [ERROR] pyinstaller not found. Please run:
    echo   uv pip install --python .venv\Scripts\python.exe -r requirements.txt pyinstaller
    exit /b 1
)

echo [2/3] Building with PyInstaller...
".venv\Scripts\pyinstaller.exe" --noconfirm --clean --onefile ^
    --name ppt-video-backend ^
    --collect-all fitz ^
    --collect-all pptx ^
    --collect-all uvicorn ^
    --collect-all starlette ^
    --collect-all comtypes ^
    --hidden-import comtypes.client ^
    --hidden-import comtypes.gen ^
    --hidden-import uvicorn.logging ^
    --hidden-import uvicorn.loops ^
    --hidden-import uvicorn.loops.auto ^
    --hidden-import uvicorn.protocols ^
    --hidden-import uvicorn.protocols.http ^
    --hidden-import uvicorn.protocols.http.auto ^
    --hidden-import uvicorn.protocols.websockets ^
    --hidden-import uvicorn.protocols.websockets.auto ^
    --hidden-import uvicorn.lifespan ^
    --hidden-import uvicorn.lifespan.on ^
    --distpath .\dist ^
    --workpath .\build ^
    --specpath . ^
    app.py

if errorlevel 1 (
    echo [ERROR] Build failed
    exit /b 1
)

echo [3/3] Build complete
dir dist\ppt-video-backend.exe
endlocal
