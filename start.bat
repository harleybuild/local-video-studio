@echo off
REM Start Local Video Studio on Windows (http://127.0.0.1:4600/).
REM Double-click this file. macOS / Linux use start.sh instead.
REM Checks Node, FFmpeg, Playwright, Python; creates the project's own
REM dedicated virtual environment .venv\ (first run installs
REM google-genai / numpy / scipy) and runs server.py in it.
setlocal
cd /d "%~dp0"

where node >nul 2>nul || (echo [start] Missing node: install Node 20+ from https://nodejs.org/ or run: winget install OpenJS.NodeJS & exit /b 1)
where ffmpeg >nul 2>nul || (echo [start] Missing ffmpeg: run winget install Gyan.FFmpeg & exit /b 1)
where ffprobe >nul 2>nul || (echo [start] Missing ffprobe: it comes with FFmpeg, run winget install Gyan.FFmpeg & exit /b 1)
if not exist "node_modules\playwright" (echo [start] Missing Playwright: run npm i playwright ^&^& npx playwright install chromium & exit /b 1)

REM 1) Prefer the project's own dedicated venv; create it if missing.
if not exist ".venv\Scripts\python.exe" (
  echo [start] Creating dedicated venv .venv\ (first run installs dependencies, please wait)...
  py -3 -m venv .venv 2>nul || python -m venv .venv 2>nul
  if exist ".venv\Scripts\python.exe" (
    .venv\Scripts\python.exe -m pip install -q -r requirements.txt
    if errorlevel 1 echo [start] Warning: dependency install failed; storyboard falls back to REST, music may fall back to drums-only.
  ) else (
    echo [start] Warning: could not create .venv\, falling back to system Python.
    rmdir /s /q .venv 2>nul
  )
)

REM 2) Top up the venv if dependencies are incomplete.
if exist ".venv\Scripts\python.exe" (
  .venv\Scripts\python.exe -c "import numpy, scipy, google.genai" 2>nul
  if errorlevel 1 (
    echo [start] Missing dependencies in .venv\, installing requirements.txt...
    .venv\Scripts\python.exe -m pip install -q -r requirements.txt
    if errorlevel 1 echo [start] Warning: install failed; missing parts will fall back.
  )
  .venv\Scripts\python.exe server.py
  exit /b %errorlevel%
)

REM 3) Fallback: system Python.
py -3 server.py 2>nul || python server.py 2>nul
if errorlevel 1 (
  echo [start] No Python found: install Python 3.10+ from https://www.python.org/ ^(tick "Add python.exe to PATH"^)
  exit /b 1
)
