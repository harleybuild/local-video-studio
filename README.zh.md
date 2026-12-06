# Local Video Studio — 本地视频工作室

本地逐帧渲染的视频工作室：大模型只负责理解文本、规划分镜，画面、配乐、成片都在你自己的电脑上用代码一帧一帧画出来、合成出来。不调用任何视频、图片、音乐生成模型。

一期视频就是一个项目：写脚本（或一句话交给大模型写）→ 排分镜 → 配音 → 渲染成片。两种模式：**展示片**按文本出整片，**口播片**按口播句子出短视频。

![首页](docs/screenshots/home.png)

> 英文版：[README.md](README.md)

## 目录

- [1. 快速开始](#1-快速开始)
- [2. 出片流程](#2-出片流程)
- [3. 一句话生成](#3-一句话生成)
- [4. 写脚本](#4-写脚本)
- [5. 排分镜](#5-排分镜)
- [6. 配音：本地上传 + Fish Audio](#6-配音本地上传--fish-audio)
- [7. 渲染成片](#7-渲染成片)
- [8. 11 种风格](#8-11-种风格)
- [9. 10 个主题](#9-10-个主题)
- [10. 模型设置](#10-模型设置)
- [11. 音乐自定义](#11-音乐自定义)
- [12. 项目与资产](#12-项目与资产)
- [13. 接口列表](#13-接口列表)
- [14. 命令行工具](#14-命令行工具)
- [15. 目录结构](#15-目录结构)
- [16. 上游与安装](#16-上游与安装)
- [17. 故障排查](#17-故障排查)
- [18. 开发说明](#18-开发说明)
- [19. 开源说明](#19-开源说明)

## 1. 快速开始

```bash
git clone https://github.com/harleybuild/local-video-studio.git
cd local-video-studio
bash start.sh          # 自检依赖，起服务（macOS / Linux）
# Windows：双击 start.bat
# 打开 http://127.0.0.1:4600/
```

### 平台支持

| 平台 | 状态 | 启动方式 | 说明 |
| --- | --- | --- | --- |
| macOS（Apple Silicon / Intel） | ✅ 完全支持（主力开发平台） | `bash start.sh` | `brew install node ffmpeg`；Python 3.10+ 用 python.org 或 Homebrew 装 |
| Linux（Debian / Ubuntu） | ✅ 完全支持 | `bash start.sh` | `sudo apt install ffmpeg nodejs python3 python3-venv`；Playwright 可能还要系统库：`npx playwright install --with-deps chromium` |
| Windows 10 / 11（原生） | ⚠️ 支持，有限制 | 双击 `start.bat`（或 `powershell -ExecutionPolicy Bypass -File .\start.ps1`） | `winget install OpenJS.NodeJS Gyan.FFmpeg Python.Python.3.12`；python.org 装的 Python 要勾上 "Add python.exe to PATH"。虚拟环境在 `.venv\Scripts\python.exe` |
| Windows 走 WSL 2 | ✅ 完全支持（Windows 上推荐） | 在 WSL 里跑 `bash start.sh` | 和 Linux 一样；在 Windows 浏览器里打开 http://127.0.0.1:4600/ |

全平台都一样能跑的：`server.py`（纯 Python 标准库 + `subprocess` 列表形式调用，不用 `shell=True`，全程 `os.path`）、`render-segment.mjs`（Playwright + PATH 里的 FFmpeg）、配乐合成（numpy / scipy）、Fish 配音（走 API Key）。各平台不一样的地方：

- `tools/*.sh`（`concat-and-encode.sh`、`qa-check.sh`）是 bash 脚本，Windows 上要在 Git Bash 或 WSL 里跑。Studio 里的一键生成不用它们（拼接在 Python 里做），所以 Studio 内渲染在原生 Windows 上能跑。
- 服务端写 FFmpeg 拼接清单时用正斜杠路径，原生 Windows 拼接没问题。
- 字体：白板风格想要 `Long Cang` / `Kaiti SC`（macOS 的字体），Windows / Linux 上会回落到衬线字体，版式一样，手写感不同。
- 配置文件（`planner-config.json`、`fish-config.json`）在支持的系统上按 `0600` 权限写盘。Windows 上 Python 的 `chmod` 只改只读位，不会锁 ACL，项目文件夹自己保管好。

`bash start.sh` 先检查 Node、FFmpeg、Playwright、Python，缺了渲染必需的东西会停下来并告诉你怎么补，不等你渲到一半才报错。首次使用还需要：

```bash
npm i playwright
npx playwright install chromium
```

环境要求：Node ≥ 20（推荐 24）、FFmpeg + ffprobe、Python ≥ 3.10。完整编曲需要 numpy + scipy，`start.sh`（macOS / Linux）或 `start.bat`（Windows）会在项目自己的专用虚拟环境 `.venv/` 里自动装好（`requirements.txt`）；没装也能渲，配乐会回落成纯鼓点。服务只绑 `127.0.0.1`（默认端口 `4600`，可用 `AVT_PORT` 环境变量改），只跑本项目里的命令。

`start.sh` / `start.bat` 的自检顺序是：

1. `node`、`ffmpeg`、`ffprobe` 在不在 PATH 里，`node_modules/playwright` 装没装。缺任何一个就停下并给出安装方法。
2. 专用虚拟环境 `.venv/`。没有就新建并装好 `requirements.txt`；有了但缺依赖就补装一次。
3. `.venv/` 实在建不起来时回落到别的 Python（`python3`，或已有的 v1 虚拟环境），并提示哪些能力会回落（分镜走 REST 直连、配乐回落纯鼓点）。

打开页面就按主页顶部的「三步出片」走：① 建项目 → ② 把脚本粘进来 → ③ 点生成。第一次用可以点「看看示例项目」，里面放好了一段讲 RAG 的文字，打开就能点生成。

## 2. 出片流程

一期视频就是一个项目。流程固定四步：写脚本 → 排分镜 → 配音 → 渲染成片。大模型只参与前两步；你看到、听到的所有东西都是本地产出的。

| 模式 | 适合 | 时间怎么走 |
| --- | --- | --- |
| 展示片模式 Showcase | 按文本生成整片，或固定模板展示片 | 文本一段一轮，每轮 3–6 秒；固定模板默认 61s |
| 口播模式 Narration | 按口播出短视频，16:9 / 9:16 | 按句子走，录音用 FFmpeg silencedetect 切句，没录音按字数比例兜底（+0.15s 垫片，最短 0.8s） |

两种模式的渲染方式一样：每个风格页面暴露 `window.renderFrame(t)`（t 是秒，纯函数），Playwright 按 30fps 逐帧截图，管道喂给 FFmpeg，再和配乐、配音混音成整片。Studio 里的实时预览也是通过风格 iframe 调同一个 `renderFrame(t)`，拖时间轴看到的就是最后渲染出来的画面，没有另一套预览渲染器。

顶栏还有「🕘 最近项目」菜单（最近打开 / 改过的 5 个项目，最新在前）和「⚙ 模型设置」按钮（见 §10）。底部状态栏显示本地服务是否连上、当前配乐设置和帧数。

![最近项目](docs/screenshots/recent-projects.png)

## 3. 一句话生成

只在**口播模式**出现。填一句主题、选分镜场数（1~20，留空由模型定），再勾要做的步骤，默认全选：写脚本、排分镜、配音、生成视频。点「一句话生成」就按勾选顺序自动跑全流程：写脚本 → 排分镜 → 配音 → 分段 → 渲染 → 成片。

![一句话生成](docs/screenshots/one-sentence.png)

全程只有一个大进度条和当前步骤提示（比如“第 2/4 步：正在排分镜…”+ 已耗时），跑的时候所有入口按钮都置灰。任一步失败就停在那一步，报错里写清原因和下一步，不静默跳过。配音默认试听（免费模型）；选了正式配音（付费模型），开始前会再弹一次确认，点了取消就停在配音这一步，没扣费也不继续往下跑。配音不勾时用项目里已有的配音，没有就无声出片；只勾写脚本、排分镜也可以，跑完自己再改。

一句话生成里的配音二选一：**试听配音（免费）**或**正式配音（付费，开始前会再确认）**。用的是本项目音色（默认 18 技术教程男声）和全局 Fish Key；分镜用全局「模型设置」里的分镜模型。

只串联已有能力，不重写逻辑：写脚本走 `POST /api/generate-script`，排分镜走 `POST /api/plan-visuals`（大模型模式），配音走 Fish 配音，成片走和「一键生成口播片」同一条渲染任务。

## 4. 写脚本

也只在**口播模式**出现。脚本框下面有个「让大模型写脚本」入口：填主题（一句话，比如“748B 模型塞进一张 4090，到底是真是假”），再填要几个分镜（留空就是由模型按主题定，4~8 场），点生成就行。

调的是全局「模型设置」里配好的分镜模型（见 §10）。写脚本风格是口语化口播：第一段是钩子（反问、数字对撞或反常识结论），后面每段只讲一个信息点，每段对应一个分镜；只用主题里给出的数字和事实，不编造数字、价格、速度。生成中按钮置灰，带运行中提示和已用时间；模型不通时明确报错（错误码、原因、下一步），不静默回落、不给本地拼凑的稿子。

生成后直接填进脚本框并自动分段（每段 = 一句口播），逐句改就行；脚本框里已有内容时先弹确认框，确认后才替换。接口是 `POST /api/generate-script`，`body` 为 `{topic, scenes}`（`scenes` 留空 / 0 表示自动），返回 `{provider, model, scenes_requested, scenes, script, chars}`。`scenes` 填了就得是 1~20；生成出的每段 40~90 字。

## 5. 排分镜

分镜模型只负责理解文本、出分镜规格，动画仍在本地渲染。点“用模型生成分镜”，会把当前文本 / 口播逐段规划成整期一个 `scenes.json`（每场含开始 / 结束、风格、布局、标题、关键词和画面节点），保存到项目文件夹；界面上能逐场改开始 / 结束、风格、布局、标题、关键词和节点，也能直接改 JSON 原文后点“应用 JSON 修改”。微调后的版本渲染时优先使用，不会被模型覆盖。

模型没给出可用规格的场次会用本地规则兜底，返回里按 `source: "fallback"` 逐场标明，不静默，状态栏会写明有几场是兜底的。点「一键生成」时会先弹确认框，显示当前分镜模型的接入方式和模型名，再由你选：「调用模型生成」或「只用本地规则生成」（不调任何外部模型，离线也能用）。已经有一版改过的分镜表时，还能选「直接用现有分镜生成」，不重新排分镜。

外部模型调不通时直接报错，不静默回落本地规则：报错框写清错误码和原因（`planner_not_configured` 未配置 / `planner_auth_failed` Key 无效 / `planner_timeout` 超时 / `planner_unavailable` 服务不可用 / `planner_network` 网络不通）和下一步。`POST /api/plan-visuals` 的 `body.mode` 分 `model` / `local` 两种，model 失败返回 `error_code` / `reason` / `next_steps`，不自动回落。

生成完还能微调：分镜表 / 分段里改了哪场，「生成后微调」里就出现「只重渲改过的那场（第 N 场）」——只重新画改过的场，覆盖同名分段文件，其余场不动；「全部重渲」整片从头画一遍再拼接。只改了主题、配乐这类全局参数时，只重渲会让各场参数不一致，按钮会禁用并提示先点「全部重渲」。

## 6. 配音：本地上传 + Fish Audio

口播模式里「配音」面板顶部二选一，存在本项目 `project.json` 的 `dubSource` 里，换项目可以换：

- **本地上传录音**：自己录的，上传 mp3 / wav / m4a，存进项目 `audio/`（服务端还收 aac / ogg / flac）。上传后服务端按静音切出说话段，写成 `timestamps.json` 当主时钟——本地录音没有逐字时间戳，对齐分段按说话段走。想拿逐字时间戳，改选 Fish 生成。
- **Fish Audio 生成**：用当前脚本 / 分段生成 AI 配音。两个按钮：「试听配音（免费）」走免费模型 `s3-pro-free`；「正式配音（付费，会扣费）」走付费模型 `s3-pro`，点之前会弹确认框，确认后才调用（调用即扣费）。不要用试听音频当正式发布配音。

![配音面板](docs/screenshots/dub-panel.png)

默认音色是 18 技术教程男声（`2384964f6e6e4ea2a23b6c66a285c15f`），每个项目在配音面板里单独选，存在本项目 `project.json` 的 `fishVoiceId` 里；换项目就换音色，新项目默认就是这个音色。注意：这个音色是用户上传的，来源 / 授权还没核实，正式发布前请自己确认能不能商用；付费模型也解决不了音色授权问题。

生成后写到项目 `audio/`：`narration.mp3` + `timestamps.json`（逐字时间戳）+ `report.json`。服务端校验时间戳（段数、单调性）和 ffprobe 实测音频时长，零时长片段是 Fish 的偶发毛病，直接去掉，不为此废掉整段配音；校验不过直接报错。

时间戳就是口播的主时钟：点「按时间戳对齐分段」，分段表每段时长按配音总时长等比更新、开始时间顺延；配音自动设为本项目录音，点「一键生成口播片」就混进去。

本地上传录音的时间戳走 `POST /api/audio/timestamps`：说话段写成 `timestamps.json`，每段 `{text: "", start, end}`，`source` 为 `local-upload`，并注明是按静音切出的说话段、不是逐字时间戳。

## 7. 渲染成片

![渲染面板](docs/screenshots/render-panel.png)

右侧栏的**渲染**面板放着画幅、帧率、时长、渲染按钮和任务日志：

- **画幅**：16:9 · 1920×1080 或 9:16 · 1080×1920。
- **帧率**：30 或 60 fps。
- **文本片时长**（展示片文本模式）：每段时长——自动按字数，或固定 3 / 3.5 / 4 / 4.5 / 5 / 5.5 / 6 秒；文本用几段（0 = 全部，最多 60）。
- **固定模板时长**：每轮时长 2–6 秒，轮数 1–11。这两个数是全局的，存在浏览器本地存储里，不跟项目走，换项目也不变。
- **按钮**：「先出 5 张静帧看看效果」（每段 t=0.2 / 0.8 / 1.4 / 2.0 / 2.6 秒）、「一键渲本段」、「出本段成片」、「渲整片」，文本模式还有「按文本渲整片 N 秒」。

渲完的整片直接出现在项目页最上面的「🎬 成片」卡片里，可以在线播放、下载，也可以在新标签页打开。静帧、分段、成片都按项目分开存在项目文件夹里，见 §12。

![成片卡片](docs/screenshots/final-film.png)

### 可选部件（默认全关，勾上才加进成片）

开场 8s、大字卡、回顾、闪切 2s、结尾 6s、卡点冲击（音乐重拍时画面震一下）。固定模板时间线是开场 8s + 11 轮 ×（1 秒大字卡 + 3 秒风格段）+ “还有更多？”1s + 闪切 2s + 结尾 6s = 61s（1830 帧，30fps 下）。一般公式是 `8 + 轮数 × (1 + 每段秒数) + 1 + 2 + 6` 秒。文本展示片默认只渲每段文本的风格段。

大字卡（`big-card.html`）是每段前面那张 1 秒标题卡，4 种版式轮换：A 强调色底黑字、B 米纸底黑字、C 深底居中白字、D 深底左对齐白字。

### 渲染任务

渲染以后台任务跑（见 §13 的 `POST /api/jobs` 和 `GET /api/jobs/<id>`）。任务类型有 `stills`、`render`、`seg-film`、`film`、`text-film`、`narration`、`text-film-scenes`、`narration-scenes`、`fish-tts`。任务日志实时写进渲染面板；轮询 `GET /api/jobs/<id>` 返回 `job_id`、`kind`、`status`、`log`、`result`、`error` 和 `progress`（`done` / `total` / `label`）。

## 8. 11 种风格

每种风格一个独立页面，`styles/01-*.html` 到 `styles/11-*.html`：

| # | 风格 | 技术 | 配乐声色 |
| --- | --- | --- | --- |
| 01 | 扁平科普 | Canvas 2D，太阳系轨道 | 马林巴 |
| 02 | 数学动画 | Canvas 2D，DFT 本轮画心形，公式用本地 KaTeX 排版 | FM 电钢琶音 |
| 03 | 极简发布会 | Three.js 金属环（本地 vendor，不走 CDN） | 808 + FM 钟声 |
| 04 | 手绘白板 | SVG stroke-dashoffset，feTurbulence 沸腾线 | 尤克里里 + 笔尖声 |
| 05 | 赛博故障 | Canvas 2D，RGB 分离，切片 | 失真锯齿贝斯 |
| 06 | 水墨国风 | Canvas 2D，fbm 山峦，朱红落日 | 古筝 + 太鼓 + 笛子 |
| 07 | 数据可视化 | Canvas 2D，条形竞赛 2019→2026，玻璃卡 | 方波琶音 + 滴答 |
| 08 | 8-bit 像素 | 240×135 低分辨率，放大 8 倍 pixelated | 芯片音乐 |
| 09 | 代码录屏 | 编辑器 + 文件树 + 9 行逐字代码 + 实时预览 | lo-fi 电钢 + 键盘声 |
| 10 | Three.js 3D | Three.js 粘土结（本地 vendor，不走 CDN） | FM 钟声 + boing |
| 11 | 竖屏短视频 | Canvas 2D，手机壳，弹出卡片 | 808 + 超级锯齿 |

通用规则：每段 3 秒 / 6 拍，拍 0 主视觉已成立（不黑屏），拍 5 收束；左上胶囊 `0X 风格名`，右下 3 秒倒计时，右上品牌水印透明度 ≤ 0.5；每段 1 主视觉 + 1 主文案 + 2–3 辅助元素。03 / 10 用本地 `vendor/three/`（Three.js 0.187.0），02 用本地 `vendor/katex/`（0.16.11），都不走 CDN。

文本模式会把模板自带的演示标题和标签换成当前段落内容；扁平科普在文本模式下按语义画面规格绘制图解（例如 RAG 会画“用户问题 → 知识库 → 检索片段 → 大模型 → 生成回答”），不再套太阳地球图。任意新概念要画得准，仍需要给出节点 / 关系规格，本地模板本身不会凭风格名理解内容。

## 9. 10 个主题

`coral-noir`（默认）、`claude-light`、`aqua-morandi`、`amber-noir`、`blueprint-stone`、`graphite-signal`、`celadon-paper`、`crimson-theater`、`whiteboard-light`、`whiteboard-dark`。

主题是数据驱动：背景材质、HUD、胶囊、倒计时都跟主题走；换主题只需重渲，不改剪辑表。主题不只换 Studio 外壳，也驱动视频本身：11 种风格的画布底色都取主题的 `bg`，主文案、标题、倒计时都取主题的 `ink`。

| 主题 | 观感 | 适合 |
| --- | --- | --- |
| coral-noir | 珊瑚暗夜 | 默认 · 产品与科技发布 |
| claude-light | 橙光白 | 品牌 · 知识 · 访谈 |
| aqua-morandi | 水蓝白 · 莫兰迪 | 生活 · 轻科技 |
| amber-noir | 琥珀黑金 | 高端 · 年度片 |
| blueprint-stone | 蓝图纸 | 工程 · 建筑 · 数据 |
| graphite-signal | 石墨信号 | 开发者 · 硬科技 |
| celadon-paper | 青瓷白 | 东方 · 文化 · 极简 |
| crimson-theater | 绯墨剧场 | 时尚 · 艺术 · 预告 |
| whiteboard-light | 白板 · 浅 | 知识讲解 · 教程 |
| whiteboard-dark | 白板 · 深 | 深夜拆解 · 深度讲解 |

## 10. 模型设置

顶栏「⚙ 模型设置」打开全局弹窗：所有项目共用，不跟项目走。分镜模型和 Fish 配音 Key 在同一个弹窗、同一个「保存设置」按钮一起保存，但**两个测试各跑各的，互不干扰**。

![模型设置](docs/screenshots/model-settings.png)

**分镜模型，三选一（主推前两种）：**

1. **Google ADC / Vertex**（主推）：本机跑过 `gcloud auth application-default login` 的直接用，不用填 Key；项目 ID 取 `GOOGLE_CLOUD_PROJECT` 或 ADC 里的 quota project。模型默认 `gemini-4-hydrogen`，可改。
2. **OpenAI 兼容接口**（主推）：填模型名和 Base URL（默认 `https://api.openai.com/v1`），本地 Ollama / LM Studio 也行，Key 可留空。
3. **Gemini API Key**（第三方部署可选）：只有在第三方部署了 Gemini 兼容服务、需要填 Key 的时候才用，去 [Google AI Studio](https://aistudio.google.com/apikey) 拿 Key 粘贴到密码框里。注意：Gemini API 在部分地区对外不可用，也没有个人免费额度，不要把它当作默认路线。

**Fish Audio 配音 Key（全局）：**去 [fish.audio](https://fish.audio/) 拿；本机已登记 Fish 连接时可留空，否则必填。音色不在这里配，每个项目在口播「配音」面板里单独选。

**保存与测试：**点「测试分镜模型连接」会真的调一次模型验证，成功才算接通；点「测试 Fish 配音连接」会做一次很短的免费试配音验证 Fish 配音能不能接通，不保存音频。没配好、Key 填错、ADC 找不到凭证时，「设置」和分镜状态栏会直接告诉你缺什么、去哪补，不会悄悄回落本地规则假装是模型规划的。

Key 只保存在本机 `planner-config.json` / `fish-config.json`（0600 权限，已进 `.gitignore`，不进仓库、不打日志、不随接口返回）。换电脑要重新填。环境变量仍可作为备用（界面没保存配置时才用）：`GEMINI_API_KEY` / `GOOGLE_API_KEY`（仅第三方 Gemini 部署时用）、`AVT_GEMINI_MODEL`、`AVT_PLANNER_PROVIDER=openai` + `AVT_PLANNER_MODEL` / `AVT_PLANNER_BASE_URL` / `AVT_PLANNER_API_KEY`、`FISH_API_KEY`。界面保存的配置优先于环境变量。

## 11. 音乐自定义

配乐是完整编曲（不是只做鼓点），由 `tools/synth_audio.py` 合成 wav 再混音：kick、snare、clap、hat、crash、sub boom、noise riser、reverse crash、whoosh、拨弦、FM 电钢、FM 钟、supersaw、808、方波 / 三角 lead、长笛。和弦对（每 6 拍一段）：Am/F、C/G、F/G、C/F、Am/G、Am/Em、Dm/E、C/G、Dm/G、F/G、Am/F。混音：kick 侧链 55%，2.2s 合成卷积混响，tanh 软削波，峰值 -0.6 dBFS。

![配乐面板](docs/screenshots/music-panel.png)

在「配乐」面板里改，改完自动存到当前项目，渲染成片时就用这套配乐：

- **速度**：80–140 BPM（默认 120），只改快慢，不改总长。
- **调性**：A 小调 / C 大调 / D 小调 / E 小调 / G 大调 / F 大调（默认 A 小调）。每个调性有自己的 11 对和弦表，面板里以小卡片显示。
- **风格**：轻快 / 沉稳 / 激昂（默认轻快）。

面板里还有几个开关：完整编曲（15+ 乐器 · 和声 · 侧链 · 混响，默认开）、只用鼓点底音（kick / snare / hat / sub boom）、大字卡时音乐降到 6%，下一段第一帧给重击（默认开）、预览播放时同步放配乐（默认开）。

试听是浏览器 Web Audio 现场合成的鼓 + 贝斯 + 和声垫，按上面选的速度和调性走，点一下就有声，不用等渲染。正式成片的配乐还是 Python 合成 wav 再混音。没有 numpy / scipy 时配乐回落纯鼓点。

## 12. 项目与资产

点「＋ 新建项目」，起个名字，不填就默认时间戳。新项目默认是口播模式、`coral-noir` 主题、16:9、30fps、默认音色、Fish 配音、120 BPM / A 小调 / 轻快配乐，附一段 RAG 示例脚本。项目 ID 是名字 + 时间戳拼成的 slug；同一分钟建两个同名项目时后面加 `-2`、`-3`。每个项目一个文件夹，落在 `projects/` 下面：

```
projects/2026-12-02-1632-rag原理/
  project.json   主题/画幅/帧率/大字卡/分段配置（改了自动存）
  scenes.json    分镜
  stills/        静帧
  segments/      每段的成片（大字卡 + 风格段）
  film/          最终成片
  audio/         录音
```

项目列表按最后更新时间倒序（`project.json` 的修改时间），最新的在前；顶栏「最近项目」菜单取前 5 个。主页项目卡片里显示每个项目的预计时长，项目页顶栏不显示写死的总秒数。

### 项目资产

**项目资产**面板列出本项目渲出来的所有东西，分静帧、分段、成片、音频、其他五类，每项带时长、大小和时间。筛选按钮可切全部 / 视频 / 图片 / 音频 / 其他。静帧点开看原图，成片点播放直接看；整片成品同时在页面最上面的「🎬 成片」卡片里。

![资产筛选](docs/screenshots/assets-filter.png)

### 地址栏路由（纯前端）

`#/home` 是主页；`#/project/<项目ID>` 打开这个项目，模式 / 脚本 / 分镜按项目恢复，刷新后仍在同一项目页；项目内面板也有子路径（`…/scenes` 分镜表、`…/segments` 分段、`…/script` 写脚本、`…/design`、`…/music`、`…/render` 渲染、`…/qa` 质检），前进 / 后退可用。项目 ID 不存在或地址写错时回主页，顶上浮一条提示。

### 出片前质检

**质检**面板（右侧栏「更多」折叠里）是一张手动勾选表，共 8 项，顶部显示「n / 8 通过」：

1. 每段帧数 = 时长 × 30，总数 = (8 + 段数 × (1+每段秒数) + 1 + 2 + 6) × 30——`ffprobe -count_frames` 核对，错一帧就停。
2. 首帧已满，不黑屏——主视觉 + 标题 + 底色在 t=0 已成立。
3. 字体无缺字——`document.fonts.check()`，中文字形齐全。
4. 无控制台报错、无 404——包括 favicon；字体、KaTeX、Three.js 同源。
5. 确定性检查——grep：无 CSS 动画、rAF、Date.now、Math.random。
6. 5 张静帧 + 1fps contact sheet——每段 t=0.2/0.8/1.4/2.0/2.6。
7. 频谱图卡点在 30ms 内——大字卡降到 6%，风格段第一帧给重击。
8. 2-pass 编码——H.264 yuv420p 3400kbps，AAC 192k，峰值 -0.6 dBFS。

## 13. 接口列表

`server.py` 是 Python 标准库 HTTP 服务（无框架），同时当静态服务器用。静态文件带 `Cache-Control: no-store`，浏览器不会一直拿旧的 `index.html` / `studio.js`。分镜失败时返回 HTTP 400 / 502 / 504，带 `error_code` / `reason` / `next_steps`。

### GET

| 接口 | 返回 |
| --- | --- |
| `/api/health` | `{ok, planner_configured, planner_provider, planner_source, planner_model, planner_error}` |
| `/api/jobs/<id>` | `{job_id, kind, status, log, result, error, progress}`，不存在返回 404 `no such job` |
| `/api/jobs` | 最近 20 个任务的 `{job_id, kind, status}` |
| `/api/planner-config` | 脱敏后的分镜配置（不含 Key） |
| `/api/fish-config` | 脱敏后的 Fish 配置（不含 Key） |
| `/api/projects` | `{projects: [...]}`，按最后更新倒序，每项带 `counts` |
| `/api/projects/<id>` | 项目数据 + `counts`（`stills` / `segments` / `film` / `audio` / `other`），不存在返回 404 |
| `/api/projects/<id>/assets` | `{stills, segments, film, audio, other}`，每项 `{path, name, size, duration, mtime}` |
| `/api/files?dir=out` | 指定目录下的 `{files: [{path, size}]}` |
| `/api/narration/config` | `work/narration.json` 里存的口播配置，没有则 `{segments: [], audio: null}` |

### POST

| 接口 | 请求 / 说明 | 返回 |
| --- | --- | --- |
| `/api/fish-config` | `{fish_api_key}`，空表示“不改已保存的 Key”；只存 Key，音色是按项目的 | 脱敏后的 Fish 配置 |
| `/api/planner-config` | `{provider}`（`gemini-key` / `adc` / `openai`）及对应字段；Key 为空表示“不改已保存的 Key”；OpenAI Base URL 必须以 `http://` 或 `https://` 开头 | 脱敏后的分镜配置 |
| `/api/planner-test` | 无 body，用一段测试文本真的调一次模型 | `{ok, provider, model, model_scenes, total_scenes}`，失败返回分镜错误 |
| `/api/fish-test` | 无 body，只做一次很短的试配音，不保存音频 | 测试结果，失败返回 `error` |
| `/api/jobs` | `{kind, params}`；`kind` 必须是 `stills`、`render`、`seg-film`、`film`、`text-film`、`narration`、`text-film-scenes`、`narration-scenes`、`fish-tts` 之一 | `{job_id}`，任务由 `job_runner` 在后台线程跑 |
| `/api/projects` | `{name}` | 新建的项目 |
| `/api/projects/<id>` | 局部更新；只许改这些字段：`name`、`theme`、`font`、`aspect`、`fps`、`mode`、`showcaseSource`、`showcaseStyleOverrides`、`showcaseSegLen`、`showcaseMaxRounds`、`script`、`segLen`、`segCount`、`card`、`music`、`segments`、`audio`、`narration`、`scenes`、`filmParts`、`fishVoiceId`、`dubSource`（`id`、`folder`、`created` 不许动） | 保存后的项目 |
| `/api/generate-script` | `{topic, scenes}` | `{provider, model, scenes_requested, scenes, script, chars}` |
| `/api/plan-visuals` | `{rounds\|segments, mode}`，`mode` 为 `model` 或 `local` | 排好的分镜；model 模式失败返回 `error_code` / `reason` / `next_steps` |
| `/api/upload` | `multipart/form-data`，带文件 part 和可选 `project_id`（带了就存进那个项目的 `audio/`，否则存 `work/`）。收的扩展名：`.wav` `.mp3` `.m4a` `.aac` `.ogg` `.flac` | 上传结果及保存路径 |
| `/api/analyze` | `{audio}`（项目相对路径） | `{duration, speech}`，说话段来自 FFmpeg `silencedetect`（`noise=-35dB`，`d=0.35`） |
| `/api/audio/timestamps` | `{audio, project_id}` | `{duration, segments, timestamps, speech}`；把 `timestamps.json` 写进项目 `audio/` |
| `/api/narration/config` | 口播配置 JSON | `{ok, path: "work/narration.json"}` |

## 14. 命令行工具

渲染工具在 `tools/` 里自带。命令必须在 `local-video-studio` 这个目录里跑。Studio 里的「渲染」面板会按当前选的风格、主题、画幅、帧率自动生成上面这组命令。

```bash
# 1) 先出静帧
node tools/render-segment.mjs --page 'styles/01-flat-science.html?theme=coral-noir' --still 0.2,0.8,1.4,2.0,2.6 --outdir out/stills
# 2) 渲 3 秒片段
node tools/render-segment.mjs --page 'styles/01-flat-science.html?theme=coral-noir' --out out/01.mp4 --duration 3
# 3) 核帧数（每段 = 时长 × 帧率）
./tools/qa-check.sh out 30
# 4) 完整编曲（段数/段长改了就改 --seg-count/--seg-len/--duration）
python3 tools/synth_audio.py --full --duration 61 --seg-len 3 --seg-count 11 --out audio/film-music.wav
# 5) 拼接 + 2-pass 编码（先写 segments.txt，每行形如 file 'out/01.mp4'）
./tools/concat-and-encode.sh segments.txt audio/mix.wav out/final.mp4
```

`tools/render-segment.mjs`——逐帧渲染：Playwright 调 `renderFrame(t)`，CDP 截图 JPEG（质量 95），管道喂给 FFmpeg。参数：`--page <路径或 URL>`（相对路径自动补 `?seg=1&t0=&speed=&dur=`）、`--out <file.mp4>`（不用 `--still` 时必填）、`--duration <秒>`（默认 3）、`--t0 <秒>`（场景偏移，默认 0）、`--speed <倍速>`（默认 1）、`--fps <n>`（默认 30）、`--root <目录>`（静态根目录，默认当前目录）、`--port <n>`（静态服务端口，默认 0 = 临时端口）、`--crf <n>`（libx264 CRF，默认 16）、`--preset <名字>`（默认 medium）、`--quality <n>`（JPEG 质量，默认 95）、`--still <t1,t2,...>`（只出静帧 JPEG，不出视频）、`--outdir <目录>`（静帧目录，默认 `out/stills`）、`--headed`（显示浏览器窗口，用于调试）、`--timeout <毫秒>`（就绪超时，默认 120000）。

`tools/synth_audio.py`——配乐合成工具包（numpy/scipy）。参数：`--full`（渲完整编曲，而不是 8 秒 demo）、`--duration <秒>`（默认 61）、`--seg-len <秒>`（2–6，默认 3）、`--seg-count <n>`（默认 11）、`--seg-durations <逗号分隔>`（文本驱动成片的各段时长）、`--drums-only`（配合 `--full`：只出鼓 + 低音，无旋律）、`--bpm <n>`（80–140，超限截断，默认 120）、`--key <Am|C|Dm|Em|F|G>`（默认 Am）、`--mood <energetic|light|steady>`（默认 light）、`--out <文件>`。

`tools/qa-check.sh`——核一段目录里各段的帧数、编码、尺寸，帧率按传入的参数算。`tools/concat-and-encode.sh`——拼接各段 + 混音 + 2-pass 编码出成片。

`tools/assemble-episode.py` 是独立于 Studio 界面的最小场景拼接器：读取一期节目的 `scenes.json`、全文配音和 `timestamps.json`，把白板、录屏、本地演示视频统一成 1920×1080、30fps，再拼接、铺配音，并由时间戳生成 ASS 字幕。输出写回 episode 目录：`final.mp4`、`subtitles.ass`、`assembly-report.json`、`check-frames/`。配音是主时钟：场景总时长与配音不一致时，最后一场定格延长或裁切到配音时长，并在报告中警告。

```bash
python3 tools/assemble-episode.py <episode目录> [--scenes scenes.json] [--narration narration.mp3]
  [--timestamps timestamps.json] [--output final.mp4] [--subtitles subtitles.ass]
  [--no-burn-subtitles] [--report assembly-report.json] [--check-dir check-frames]
  [--work-dir .assemble] [--font "Noto Sans CJK SC"] [--font-size 54]
```

`tools/test-assemble-episode.py` 是它的测试。

## 15. 目录结构

```
local-video-studio/
  index.html / studio.js / studio.css   Studio 主页、逻辑、样式
  server.py / start.sh / start.bat / start.ps1   本地服务 + 启动脚本（自检依赖）
  planner-config.json                  分镜配置（本机生成，不进仓库）
  fish-config.json                     Fish Key（全局，本机生成，不进仓库；音色不在里面）
  big-card.html                        大字卡，4 版式
  styles/                              11 种风格，每种一个独立页面
  pages/                               开场 / 闪切 / 结尾 / 文本风格包装页
  tools/                               渲染、配乐、拼接、质检脚本 + 场景拼接器
  vendor/                              本地 Three.js、KaTeX（不走 CDN）
  projects/                            每个项目一个文件夹（本机生成）
  docs/screenshots/                   README 截图
  out/ / work/                         渲染输出 / 工作文件（生成物，不进仓库）
  requirements.txt                     google-genai / numpy / scipy
  package.json                         playwright ^1.65.2，private: true
```

`.gitignore` 已排除 `planner-config.json`、`fish-config.json`、`.venv/`、`node_modules/`、`projects/`、`out/`、`work/`、`*.mp4`、`*.wav`。`package.json` 标了 `"private": true`。

## 16. 上游与安装

本项目基于上游 [Moessif/code-video-showcase](https://github.com/moessif/code-video-showcase)（MIT）重建与扩展，致谢 Mixx.ftr 的原始提示词；你自己的分镜、文案、成片归你。

哪些东西来自上游、哪些不是：

- `vendor/` 里只有本地第三方库——Three.js 0.187.0 和 KaTeX 0.16.11，是从 npm 打包后本地复制进来的，不是上游项目本身；页面也不走 CDN 加载它们。注意：0.187 的 `three.module.js` 只是个再导出壳，真正实现在同目录的 `three.core.js` 里，两个文件必须一起留，缺了 core.js 页面会 404。KaTeX 只留了 woff2 字体，Chromium 只会取这一种，不会有 404。
- `tools/` 里有四个文件原样来自上游（MIT）：`render-segment.mjs`、`qa-check.sh`、`concat-and-encode.sh`、`synth_audio.py`。放在这里就是为了让 v2 自己就能渲染，不用再去上游仓库里翻。（改过一处：`qa-check.sh` 的帧率检查现在用你传的 fps，不再写死 30。）其余的 `styles/`、`pages/`、Studio 代码和场景拼接器，都是基于上游重建 / 扩展的。
- 仓库已自包含渲染所需文件：上传时**不需要**把上游整个项目一起传。想看上游原文去 https://github.com/moessif/code-video-showcase ，如需单独拉取：

```bash
git clone https://github.com/moessif/code-video-showcase.git   # 仅供参考，不是安装必需步骤
```

仓库目前没用 git submodule。

## 17. 故障排查

**启动报错缺东西？**
先看 `bash start.sh` 的自检输出，它会逐项告诉你缺什么、怎么补。`node` / `ffmpeg` / Playwright 缺了会停下；`google-genai` / `numpy` / `scipy` 缺了只警告（分镜模型走 REST 直连、配乐回落纯鼓点），渲染不受影响。

**Mac 上报 SSL 证书错误（CERTIFICATE_VERIFY_FAILED）？**
macOS 上 python.org 的 Python 常缺 CA 证书。服务端已内置证书兜底（certifi → 系统证书包 → Homebrew OpenSSL 证书包）；如果还报错，装 certifi（`pip install certifi`）即可；`bash start.sh` 建的专用环境里装好 certifi 后同样走这条兜底。

**pip 报 google-cloud-aiplatform 要求 google-genai<3.0 的冲突？**
你把 `requirements.txt` 装进了一个已有 `google-cloud-aiplatform 2.10.0` 的环境（通常是 v1 的 `.venv`）。本项目根本不用 `google-cloud-aiplatform` 这个包（只用 `google-genai` SDK，分镜规划不受影响），冲突只是警告，运行时不受影响。干净的修法：别往那个环境里装，在 v2 目录下删掉 `.venv/` 后重跑 `bash start.sh`，让它新建专用环境；干净环境里装 `pip install -r requirements.txt` 不会出现这条报错。不要为了消警告把 `google-genai` 降到 3.0 以下，那会坏掉分镜规划的 SDK 调用。

**分镜一直走本地规则，没用到模型？**
先看 Studio「设置」的状态行：它会直接写明是没填 Key、ADC 找不到凭证，还是模型返回了 401。点「测试分镜模型连接」确认。注意：模型没给出可用规格的场次会用本地规则兜底，状态栏会写明有几场是兜底的。

**渲染很慢？**
正常。WebGL 风格（03/10）在 SwiftShader 下约 1 fps，整片 61 秒要十几二十分钟；2D 风格约 2 fps。先渲 3 秒片段确认画面，再渲整片。

**字体？**
渲染时字体必须用本地 OFL 字体，不走 CDN。新建一个 `fonts/` 文件夹，把字体文件放进去，在页面里用 `@font-face` 引用。没装字体时用系统字体兜底（苹方、Hiragino、Kaiti、SF Mono），预览不会出豆腐块，但正式渲染前必须先装字体并通过 `document.fonts.check()`。

**任务失败或卡住？**
打开 `GET /api/jobs/<id>`（或渲染面板里的任务日志）：`status` 是 `running`、`done` 或 `error`，`error` 和 `log` 的尾部会写清哪一步出了问题。渲染任务中途报错时，已经渲完的分段会留在项目 `segments/` 文件夹里。

## 18. 开发说明

- `server.py` 只用 Python 标准库（`ThreadingHTTPServer`，无框架）。端口取 `AVT_PORT`（默认 4600）。项目数据就是磁盘上的纯 JSON，没有数据库。
- 渲染契约是 `window.renderFrame(t)`：一个关于时间（秒）的纯函数。每个风格页都必须实现它，预览和渲染调的是同一个函数。确定性是硬规则：风格页里不许有 CSS 动画、`requestAnimationFrame`、`Date.now`、`Math.random`（质检表里会 grep 查），同一个 `t` 永远出同一帧。
- Studio 状态分三处：主题、字体、画幅、帧率、模式、脚本、分镜、配乐存在项目里（`project.json` / `scenes.json`）；固定模板的时长和轮数（`segLen` / `segCount`）存在浏览器本地存储（`avt-film`），全局通用，不跟项目走；`work/narration.json` 里的口播配置只是临时副本，项目自己 `audio/` 里的文件才是准的。
- Fish 音色按项目存（`fishVoiceId`），Fish API Key 全局存（`fish-config.json`）。配音来源（`dubSource`：`local` 或 `fish`）也是按项目存。
- 分镜规划从不静默回落：model 模式失败返回结构化分镜错误，逐场本地兜底在返回里标 `source: "fallback"`。
- 静态文件带 `Cache-Control: no-store`，改了 `studio.js` 或风格页，刷新就生效。

## 19. 开源说明

本项目按 **MIT** 许可开源。基于上游 [Moessif/code-video-showcase](https://github.com/moessif/code-video-showcase)（MIT）重建与扩展，致谢 Mixx.ftr 的原始提示词；你自己的分镜、文案、成片归你。

上游 MIT，见原仓库的 LICENSE；本项目同样按 MIT 处理。
