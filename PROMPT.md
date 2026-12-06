# Auto Video Tool v2 — 重开发提示词（可直接复用）

> 用法：把下面这段提示词贴给另一个开发 Agent（Antigravity / Claude Code / Cursor 等），先让它读完参考资料再写代码。不要让它凭空重写已经验证过的 planner 和 audio_sync。

---

你是这个项目的开发 Agent。目标：新建一个本地、不烧 token 的短视频生成工具 v2，把 Moessif/code-video-showcase 的全部视频动画功能用全，同时保留 v1 口播短视频的能力。

## 参考资料，先读完再写代码

1. 上游原项目：`~/projects/code-video-showcase`（从 https://github.com/moessif/code-video-showcase 克隆）
   重点读 README.md、SKILL.md、references/style-recipes.md、references/themes.md、references/big-card-and-typography.md、references/audio-recipes.md、references/render-pipeline.md、references/intake.md
2. v1 参考实现：`~/projects/auto-video-tool`
   重点读 src/planner.py、src/audio_sync.py、src/models.py、src/renderer.py、src/server.py、web/shot.html、web/templates/、whiteboard/
   v1 的 test 用例：work/rag_test/（51.7 秒，8 镜头，真实口播）、work/test_03/（17.5 秒，故意空白处理）

## 新项目位置

`~/projects/local-video-studio`
不要改动上面两个参考目录。不要删 v1。

## 复用，不重写

- 直接复制 v1 的 src/planner.py（Gemini 结构化分镜）、src/audio_sync.py（silencedetect 切录音，按字数比例兜底，pad 0.15s，最短 0.8s）、src/models.py（在此基础上扩展，不改现有字段语义）
- 直接复用上游 templates/common.js、templates/themes.js（8 个原主题全保留）
- 直接复用 v1 的 web/fonts.css、whiteboard/fonts/（LXGW Marker / WenKai，本地 OFL 字体，零 CDN）
- 直接复用 v1 的白板 runtime 和 Rough.js 标注逻辑（seed 固定 4201）
- v1 的 drum bed（kick/snare/hat/sub boom）只保留当 fallback，不要当成最终配乐

## 必须新建、不能省略的功能

1. **11 种风格，每种一个独立页面，一页一段，全部实现 references/style-recipes.md 里的配方**：
   - 01 扁平科普：Canvas 2D，太阳系轨道，地球沿椭圆轨道运动，马林巴音色
   - 02 数学动画：Canvas 2D + 本地 KaTeX，DFT 本轮 36 圆画心形，N 从 0 涨到 18，FM 电钢琶音
   - 03 极简发布会：Three.js LatheGeometry 金属戒指，MeshPhysicalMaterial，RoomEnvironment + PMREM，808 重低音 + FM 钟声
   - 04 手绘白板：SVG stroke-dashoffset 逐笔绘制，feTurbulence 沸腾线，纸纹预渲染，尤克里里 + 马克笔摩擦声
   - 05 赛博故障：Canvas 2D，条纹落日，透视网格，RGB 分离，故障每拍一次、只持续 1-2 帧，失真锯齿贝斯
   - 06 水墨国风：Canvas 2D，fbm 三层山峦，朱红落日，竖排 Ma Shan Zheng，古筝 + 太鼓 + 笛子
   - 07 数据可视化：Canvas 2D，7 条横向条形按年份插值，描边大年份 2019→2026，玻璃卡，方波琶音 + 滴答声
   - 08 8-bit：主画布 240×135，放大 8 倍 image-rendering: pixelated，精灵 16×16，视差 4 层，芯片音乐
   - 09 代码录屏：编辑器窗口 + 文件树 + 9 行代码逐字打出 + 右侧实时预览，lo-fi 电钢 + 键盘声
   - 10 Three.js 3D：TorusKnotGeometry 珊瑚环面结，玻璃球 transmission 1，金属金球，马卡龙方块，相机参数化环绕，FM 钟声 + boing
   - 11 竖屏短视频：9:16 手机壳嵌在 16:9 里，描边大字，步骤卡，评论气泡，808 + 超级锯齿 + trap 踩镲
   - 通用规则：每段 3 秒 / 6 拍，拍 0 硬切卡点主视觉已成立，拍 5 收束；左上胶囊 0X 风格名，右下 3 秒倒计时，右上品牌水印透明度 ≤0.5；每段 1 主视觉 + 1 主文案 + 2–3 辅助元素。

2. **8 个主题 + 2 个白板主题，一共 10 个，全部走 themes.js 数据驱动，不许在页面里写死颜色。**
   coral-noir、claude-light、aqua-morandi、amber-noir、blueprint-stone、graphite-signal、celadon-paper、crimson-theater、whiteboard-light、whiteboard-dark。换主题只需重渲，不改剪辑表；风格段默认保留自有色板，只换胶囊、倒计时、水印；浅底主题用 theme.accents 轮换主色，每段最多换 2 个颜色。

3. **大字卡系统，4 种版式 A/B/C/D 轮换**：A 强调色底黑字，B 米纸底黑字，C 深底居中白字，D 深底左对齐白字。slam 参数：scale 1.7→1，blur 16→0px，0.11s outExpo，加速度线、径向光晕、6px/12px 屏幕震动。背景 600px 描边回声字横向漂移，右下角 STYLE 0X / 11。卡片时音乐降到 6%，下一段第一帧再给重击。

4. **61 秒展示片模式（Showcase Mode），时间线公式必须精确**：total = 8 + N×4 + 1 + 2 + 6，默认 N=11 时 61 秒，1830 帧。8 秒开场：逐字打字 + 三列滚动代码 + 粒子爆裂 + 白闪。11 个 4 秒轮次：1 秒大字卡（2 拍）+ 3 秒风格段（6 拍）。1 秒“还有更多？”卡，8 个 0.25 秒闪切，共 2 秒，6 秒电影感结尾。

5. **口播模式（Narration Mode），保留 v1 的能力**：Gemini planner 按口播语义选镜头类型，10 种镜头类型全部保留。音频同步用 silencedetect，时间按句子走，不许用固定 3.5 秒。支持 16:9 和 9:16，9:16 模板必须重新排版，不许出现下半屏 40% 空白。photo_card 没图时不许出占位图，必须走 planner 的 STRICT PHOTO RULE：没给本地图就不分配 photo_card，改用 big_card / flow_nodes / comparison_split。

6. **完整配乐，120 BPM，A 小调，numpy/scipy 合成，不许只做鼓点**：乐器：kick、snare、clap、hat、crash、sub boom、noise riser、reverse crash、whoosh、拨弦、FM 电钢、FM 钟、supersaw、808、方波/三角 lead、长笛。和弦对（每 6 拍一段）：Am/F、C/G、F/G、C/F、Am/G、Am/Em、Dm/E、C/G、Dm/G、F/G、Am/F。编排：pad + 打字声 → 4.55s sub boom → 5.5s 起 8 分音 hats → 6.5–7.95s 军鼓滚奏 → 7.45s 反向镲。混音：kick 侧链压缩 55%，2.2 秒合成卷积混响，tanh 软削波，峰值 -0.6 dBFS。口播模式下，口播出来时鼓点 duck，卡片时降到 6%。

7. **渲染管线与确定性约束（硬性）**：每帧是时间的纯函数 frame = f(t)，页面暴露 window.DURATION、window.renderFrame(t)、window.__ready。禁止 CSS transition/animation、requestAnimationFrame、Date.now()、performance.now()、Math.random()，随机必须用种子 mulberry32 / 固定 seed。Playwright 无头 Chromium，CDP Page.captureScreenshot JPEG q95，管道喂给 FFmpeg image2pipe，libx264 preset medium crf 16 yuv420p。拼接 + 混音 + 2-pass 编码，3400 kbps，AAC 192k，48kHz。每段用 ffprobe 核帧数，帧数必须等于 时长×30，总数 61 秒时 1830 帧，帧数不对只报 warning 不够，必须报错停下。预渲染模糊/噪声/纸纹层，禁止每帧 ctx.filter 和大范围 shadowBlur，WebGL 用 preserveDrawingBuffer: true + SwiftShader 参数。

8. **Studio 与 QA**：保留 v1 的 FastAPI studio：创建项目、Gemini 分镜、上传图片/音频、音频同步、渲染、下载。新增：每段先出 5 张静帧 t=0.2/0.8/1.4/2.0/2.6，再整段渲染；全片 1fps contact sheet；频谱图检查卡点在 30ms 内；主题对比度审计 node scripts/theme-audit.mjs --strict 必须通过。字体检查：document.fonts.check()，缺中文字形就报错，不许出豆腐块。

## 目录结构建议

```
auto-video-tool-v2/
  src/            # planner.py, audio_sync.py, models.py, renderer.py, server.py, music.py（新增完整配乐）
  styles/         # 01-flat-science.html … 11-vertical-short.html，每种风格一个页面 + 一个 JS 模块
  web/            # studio.html/js/css，shot.html（只做单镜头渲染壳，不许再塞模板逻辑）
  templates/      # big-card.html、theme-board.html
  scripts/        # render-segment.mjs、concat-and-encode.sh、qa-check.sh、theme-audit.mjs、theme-preview.mjs
  work/           # 测试输出，不进 git
```

## 里程碑与验收

- M0 脚手架：Node ≥20、Playwright、FFmpeg、Python ≥3.10 + numpy/scipy 就绪；任选 1 种风格渲出 3 秒、90 帧、1920×1080
- M1 11 种风格：每种出 5 张静帧，画面与 style-recipes.md 配方一致，首帧已满、不黑屏
- M2 展示片模式：61 秒成片，1830 帧，ffprobe 通过，开场/轮次/闪切/结尾时间点与公式一致
- M3 大字卡：4 版式轮换可验证，STYLE 0X/11 正确，卡片时音乐降到 6%
- M4 配乐：频谱图卡点在 30ms 内，峰值 -0.6dBFS，无削波
- M5 口播模式回归：用 v1 的 work/rag_test storyboard 原样渲染，51.7 秒、8 镜头、口播对齐；test_03 空白处理仍通过
- M6 Studio + QA：studio 全流程跑通，contact sheet、频谱图、主题审计全部通过，写一份 README，说明两种模式分别适合什么

## 不要做的事

不要调用任何视频、图片、音乐生成模型；渲染全本地，不烧 token。不要为了省事把 11 种风格合并成 4 个皮肤；不要把 61 秒结构改成固定 3.5 秒镜头。不要在页面里写死颜色、不要用 file:// 打开、不要把 node_modules 和 work 输出提交。

---

## 本项目（v2 静态版）的实现说明

上面这段提示词是给完整重开发用的。本次交付的 `~/projects/local-video-studio/` 是它的静态 Studio 版：index.html + studio.css + studio.js + big-card.html + styles/01–11 + README.md + 本文件。渲染器（render-segment.mjs、concat-and-encode.sh、qa-check.sh、synth_audio.py）仍在上游 code-video-showcase 的 templates/ / scripts/ 里，Studio 会生成调用它们的命令，不重复造渲染器。完整配乐的 Python 实现（music.py）按提示词第 6 条做，Studio 里只做了面板和命令，尚未在本目录内实现——这是本交付与完整提示词之间唯一有意的缺口，见 README 的说明。
