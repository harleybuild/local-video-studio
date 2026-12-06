# tools/ — 渲染工具（随 v2 一起提供）

这四个文件原样来自 Moessif/code-video-showcase（MIT），放在这里就是为了
让 v2 自己就能渲染，不用再去上游仓库里翻：

- `render-segment.mjs` — 逐帧渲染：Playwright 调 `renderFrame(t)`，CDP 截图 JPEG q95，管道喂给 FFmpeg
- `qa-check.sh` — 核帧数/编码/尺寸（已改一处：帧率检查现在用你传的 fps，不再写死 30）
- `concat-and-encode.sh` — 拼接各段 + 混音 + 2-pass 编码出成片
- `synth_audio.py` — 合成配乐工具包（numpy/scipy）。注意：它自带的是 8 秒 demo，
  不是 61 秒完整编曲，完整编曲要扩展里面的 `build_arrangement()`。

首次使用前，在本目录跑一次：

```bash
npm i playwright
npx playwright install chromium
chmod +x tools/*.sh
pip3 install numpy scipy   # 只要完整配乐才需要；只渲画面不用
```
