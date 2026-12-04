@echo off
REM ============================================================
REM  PPT视频助手 一键打包 (Windows x64)
REM  前置条件: 已安装 uv / Node.js
REM  产物: release\ 目录 (安装包 + 便携包 + latest.yml)
REM ============================================================
setlocal
cd /d "%~dp0"

echo ============================================
echo   PPT视频助手 一键打包 (Windows x64)
echo ============================================
echo.

REM ---- [1/6] 检查 uv ----
where uv >nul 2>nul
if errorlevel 1 (
    echo [ERROR] 未找到 uv，请先安装: https://docs.astral.sh/uv/
    goto :fail
)

REM ---- [2/6] 准备后端 Python 环境 ----
echo [2/6] 准备后端 Python 环境 (Python 3.11)...
pushd ppt-video-backend
if not exist ".venv\Scripts\python.exe" (
    echo   创建虚拟环境 .venv ...
    uv venv --python 3.11 .venv
    if errorlevel 1 (
        echo [ERROR] 创建虚拟环境失败
        popd
        goto :fail
    )
)
echo   安装/校验后端依赖 (已装过则秒过)...
uv pip install --python ".venv\Scripts\python.exe" -r requirements.txt pyinstaller
if errorlevel 1 (
    echo [ERROR] 后端依赖安装失败
    popd
    goto :fail
)
popd

REM ---- [3/6] 检查前端依赖 ----
echo [3/6] 检查前端依赖...
if not exist "node_modules\electron\dist\electron.exe" (
    echo   node_modules 缺失，执行 npm install，含 electron-rebuild，耗时较长...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install 失败
        goto :fail
    )
)

REM ---- [4/6] 关闭运行中的客户端/开发进程 ----
echo [4/6] 关闭运行中的客户端/开发模式进程 (避免原生模块文件占用)...
taskkill /f /im electron.exe >nul 2>&1
taskkill /f /im "PPT视频助手.exe" >nul 2>&1
taskkill /f /im tts-server.exe >nul 2>&1

REM ---- [5/6] 前端构建 + 后端打包 + electron-builder ----
echo [5/6] 开始打包 (前端构建 - 后端 PyInstaller - NSIS/便携包)...
call npm run build:win
if errorlevel 1 (
    echo [ERROR] 打包失败
    goto :fail
)

REM ---- [6/6] 输出产物 ----
echo [6/6] 打包完成！产物列表:
echo.
dir /b "release\*.exe" 2>nul
dir /b "release\latest.yml" 2>nul
echo.
echo 提示: 发布更新时，把 release\ 下的 latest.yml 和安装包/便携包
echo       拷贝到 license-server 的 updates\ 目录。
echo.
echo 全部完成。
pause
exit /b 0

:fail
echo.
echo 打包中止，请检查上方错误信息。
pause
exit /b 1
