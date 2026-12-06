# vendor/ — 本地第三方库（不走 CDN，离线可用）

- `three/three.module.js` — Three.js 0.187.0（MIT），`three/addons/environments/RoomEnvironment.js` 是它的环境贴图。
  注意：0.187 的 `three.module.js` 只是个再导出壳，真正实现在同目录的 `three.core.js` 里，
  两个文件必须一起留，缺了 core.js 页面会 404（2026-12-05 实测踩过）。
  `three/addons/geometries/RoundedBoxGeometry.js` 给 10 号风格的马卡龙方块用。
  风格页用 importmap 引用：`"three": "../vendor/three/three.module.js"`，
  `"three/addons/": "../vendor/three/addons/"`。
- `katex/` — KaTeX 0.16.11（MIT），`katex.min.js` + `katex.min.css` + `fonts/*.woff2`
  （只留了 woff2，Chromium 只会取这一种，不会有 404）。
- 来源：npm registry 打包后本地复制，见 scratch 里的 `three-0.187.0.tgz` / `katex-0.16.11.tgz`。
- 升级时只换这几个文件，不动风格页以外的代码。
