# Start Local Video Studio on Windows (http://127.0.0.1:4600/).
# Run: powershell -ExecutionPolicy Bypass -File .\start.ps1
# (Or just double-click start.bat — same checks, no execution-policy prompt.)
# macOS / Linux use start.sh instead.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Missing($cmd, $hint) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    Write-Host "[start] Missing ${cmd}: $hint"
    exit 1
  }
}
Missing 'node' 'install Node 20+ from https://nodejs.org/ or run: winget install OpenJS.NodeJS'
Missing 'ffmpeg' 'run: winget install Gyan.FFmpeg'
Missing 'ffprobe' 'it comes with FFmpeg, run: winget install Gyan.FFmpeg'
if (-not (Test-Path 'node_modules/playwright')) {
  Write-Host '[start] Missing Playwright: run npm i playwright && npx playwright install chromium'
  exit 1
}

# 1) Prefer the project's own dedicated venv; create it if missing.
if (-not (Test-Path '.venv\Scripts\python.exe')) {
  Write-Host '[start] Creating dedicated venv .venv\ (first run installs dependencies, please wait)...'
  $created = $false
  try { & py -3 -m venv .venv 2>$null } catch {}
  if (-not (Test-Path '.venv\Scripts\python.exe')) {
    try { & python -m venv .venv 2>$null } catch {}
  }
  if (Test-Path '.venv\Scripts\python.exe') { $created = $true }
  if ($created) {
    & .venv\Scripts\python.exe -m pip install -q -r requirements.txt
    if ($LASTEXITCODE -ne 0) { Write-Host '[start] Warning: dependency install failed; storyboard falls back to REST, music may fall back to drums-only.' }
  } else {
    Write-Host '[start] Warning: could not create .venv\, falling back to system Python.'
    Remove-Item -Recurse -Force .venv -ErrorAction SilentlyContinue
  }
}

# 2) Top up the venv if dependencies are incomplete.
if (Test-Path '.venv\Scripts\python.exe') {
  & .venv\Scripts\python.exe -c 'import numpy, scipy, google.genai' 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[start] Missing dependencies in .venv\, installing requirements.txt...'
    & .venv\Scripts\python.exe -m pip install -q -r requirements.txt
    if ($LASTEXITCODE -ne 0) { Write-Host '[start] Warning: install failed; missing parts will fall back.' }
  }
  & .venv\Scripts\python.exe server.py
  exit $LASTEXITCODE
}

# 3) Fallback: system Python.
try { & py -3 server.py } catch { & python server.py }
