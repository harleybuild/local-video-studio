#!/usr/bin/env bash
# 启动 Local Video Studio 服务（http://127.0.0.1:4600/）。
# 先自检：缺什么、怎么补，直接打印出来；缺了渲染必需的东西就停下，别等渲到一半才报错。
#
# Python 环境：只用 v2 自己的专用虚拟环境 .venv/。
# 不要把 requirements.txt 装进 v1 的 .venv 或其他共享环境：v1 环境里预装了
# google-cloud-aiplatform 2.10.0，它要求 google-genai<3.0，而本项目要
# google-genai>=3.5，pip 会报依赖冲突（运行时其实不受影响，但会吓到人）。
# 本项目根本不用 google-cloud-aiplatform 这个包（只用 google-genai SDK，
# 以及直连 aiplatform.googleapis.com 的 REST），所以干净环境里没有这条冲突。
set -uo pipefail
cd "$(dirname "$0")"

fail=0
for cmd in node ffmpeg ffprobe; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[start] 缺 $cmd：macOS 跑 brew install $cmd（ffmpeg 自带 ffprobe）；Node 要 ≥ 20，见 https://nodejs.org/"
    fail=1
  fi
done
if [ ! -d node_modules/playwright ]; then
  echo "[start] 缺 Playwright：先跑 npm i playwright && npx playwright install chromium"
  fail=1
fi
if [ "$fail" -ne 0 ]; then
  echo "[start] 上面缺的东西补好再跑 bash start.sh"
  exit 1
fi

# 1) 首选 v2 专用虚拟环境；没有就新建并装好依赖（只装进 .venv/，不碰别的环境）。
if [ ! -x ".venv/bin/python" ]; then
  echo "[start] 正在建 v2 专用虚拟环境 .venv/（第一次启动要装 google-genai / numpy / scipy，稍等）……"
  if python3 -m venv .venv 2>/dev/null && .venv/bin/python -m pip install -q -r requirements.txt; then
    echo "[start] .venv/ 已建好"
  else
    echo "[start] 警告：.venv/ 没建起来，改用备用 Python（分镜走 REST、配乐可能回落纯鼓点）"
    rm -rf .venv
  fi
fi

# 2) .venv 在，但依赖不全（比如只装了一部分），补装一次。
if [ -x ".venv/bin/python" ]; then
  if ! .venv/bin/python -c "import numpy, scipy, google.genai" 2>/dev/null; then
    echo "[start] .venv/ 里缺依赖，正在补装 requirements.txt……"
    .venv/bin/python -m pip install -q -r requirements.txt || echo "[start] 警告：补装失败，缺的部分会回落（Gemini 走 REST、配乐回落纯鼓点）"
  fi
  exec .venv/bin/python server.py
fi

# 3) 备用：v1 虚拟环境 / 系统 python3。只在 .venv 实在建不起来时走这里。
# 注意：v1 环境里有 google-cloud-aiplatform 2.10.0，若往里装 requirements.txt，
# pip 会报它要求 google-genai<3.0 的冲突警告——可以忽略（本项目不用那个包，
# 且装好的 google-genai 3.x 照常工作），但别再往那个环境里装了。
for py in "$HOME/projects/auto-video-tool/.venv/bin/python" "python3"; do
  if [ -x "$py" ] || command -v "$py" >/dev/null 2>&1; then
    if "$py" -c "import google.cloud.aiplatform" 2>/dev/null; then
      echo "[start] 提醒：$py 里有 google-cloud-aiplatform（v1 环境遗留），往里装依赖会报冲突警告；建议删掉 .venv/ 后重跑 bash start.sh，让它新建 v2 专用环境"
    fi
    if ! "$py" -c "import numpy, scipy" 2>/dev/null; then
      echo "[start] 提醒：$py 里没有 numpy/scipy，配乐会回落纯鼓点；补：$py -m pip install -r requirements.txt"
    fi
    if ! "$py" -c "import google.genai" 2>/dev/null; then
      echo "[start] 提醒：$py 里没有 google-genai，Gemini 走 REST 直连；想走 SDK 就 $py -m pip install -r requirements.txt"
    fi
    exec "$py" server.py
  fi
done
echo "[start] 没找到 Python：先装 Python ≥ 3.10"
exit 1
