# Local Video Studio

A video studio that renders frame by frame on your own machine: the model only reads your text and plans the storyboard — the visuals, music, and final film are all drawn and mixed locally, in code. No video, image, or music generation model is called.

One project is one video: write a script (or hand one sentence to the model) → plan the storyboard → dub it → render the film. Two modes: **Showcase** turns text into a full film, **Narration** turns spoken lines into short videos.

![Home](docs/screenshots/home.png)

> 中文版：[README.zh.md](README.zh.md)

## Contents

- [1. Quick Start](#1-quick-start)
- [2. How a Film Is Made](#2-how-a-film-is-made)
- [3. One-Sentence Generation](#3-one-sentence-generation)
- [4. Writing a Script](#4-writing-a-script)
- [5. Planning Visuals](#5-planning-visuals)
- [6. Dubbing: Local Upload + Fish Audio](#6-dubbing-local-upload--fish-audio)
- [7. Rendering the Film](#7-rendering-the-film)
- [8. The 11 Styles](#8-the-11-styles)
- [9. The 10 Themes](#9-the-10-themes)
- [10. Model Settings](#10-model-settings)
- [11. Music](#11-music)
- [12. Projects and Assets](#12-projects-and-assets)
- [13. API Reference](#13-api-reference)
- [14. Command-Line Tools](#14-command-line-tools)
- [15. Directory Structure](#15-directory-structure)
- [16. Upstream and Installation](#16-upstream-and-installation)
- [17. Troubleshooting](#17-troubleshooting)
- [18. Development Notes](#18-development-notes)
- [19. License](#19-license)

## 1. Quick Start

```bash
git clone https://github.com/harleybuild/local-video-studio.git
cd local-video-studio
bash start.sh          # checks dependencies, starts the server (macOS / Linux)
# Windows: double-click start.bat instead
# Open http://127.0.0.1:4600/
```

### Platform support

| Platform | Status | How to start | Notes |
| --- | --- | --- | --- |
| macOS (Apple Silicon / Intel) | ✅ Fully supported (primary dev platform) | `bash start.sh` | `brew install node ffmpeg`; Python 3.10+ from python.org or Homebrew |
| Linux (Debian / Ubuntu) | ✅ Fully supported | `bash start.sh` | `sudo apt install ffmpeg nodejs python3 python3-venv`; Playwright may need system libraries: `npx playwright install --with-deps chromium` |
| Windows 10 / 11 (native) | ⚠️ Supported, with limits | Double-click `start.bat` (or `powershell -ExecutionPolicy Bypass -File .\start.ps1`) | `winget install OpenJS.NodeJS Gyan.FFmpeg Python.Python.3.12`; if you install Python from python.org, tick "Add python.exe to PATH". The venv lives in `.venv\Scripts\python.exe` |
| Windows via WSL 2 | ✅ Fully supported (recommended on Windows) | Inside WSL: `bash start.sh` | Same as Linux; open http://127.0.0.1:4600/ from your Windows browser |

What works everywhere: `server.py` (pure Python stdlib + `subprocess` list-form calls, no `shell=True`, `os.path` throughout), `render-segment.mjs` (Playwright + FFmpeg from PATH), music synthesis (numpy / scipy), and Fish dubbing over the API key. What differs per platform:

- `tools/*.sh` (`concat-and-encode.sh`, `qa-check.sh`) are bash scripts — run them in Git Bash or WSL on Windows. One-click generation inside Studio does not use them (it concatenates in Python), so rendering in Studio works on native Windows.
- The server writes FFmpeg concat lists with forward-slash paths so native Windows concatenation works.
- Fonts: the whiteboard style asks for `Long Cang` / `Kaiti SC` (macOS fonts); on Windows / Linux they fall back to a serif font — same layout, different handwriting feel.
- Config files (`planner-config.json`, `fish-config.json`) are written with `0600` permissions where the OS supports it. On Windows, Python's `chmod` only toggles the read-only flag, so the files are not ACL-locked — keep the project folder private.

`bash start.sh` first checks Node, FFmpeg, Playwright, and Python. If something required for rendering is missing, it stops and tells you how to install it instead of failing halfway through a render. First-time setup also needs:

```bash
npm i playwright
npx playwright install chromium
```

Requirements: Node ≥ 20 (24 recommended), FFmpeg + ffprobe, Python ≥ 3.10. Full music arrangement needs numpy + scipy; `start.sh` (macOS / Linux) or `start.bat` (Windows) installs them automatically into the project's own dedicated virtual environment `.venv/` (`requirements.txt`). Without them, rendering still works and the music falls back to drums only. The server binds only `127.0.0.1` (port `4600` by default, overridable with the `AVT_PORT` environment variable) and only runs commands from this project.

What `start.sh` / `start.bat` checks, in order:

1. `node`, `ffmpeg`, `ffprobe` on PATH, and `node_modules/playwright` installed. Any of these missing stops the script with install instructions.
2. The dedicated virtual environment `.venv/`. If it does not exist, it is created and `requirements.txt` is installed into it. If it exists but is missing dependencies, they are topped up.
3. If `.venv/` cannot be built, it falls back to another Python (`python3`, or a v1 virtual environment if present) with a warning about what will fall back (planner over REST, drums-only music).

From the home page, follow the "three steps to a film" guide at the top: ① create a project → ② paste in your script → ③ generate. First-timers can open the sample project, which already contains a short text about RAG — open it and hit generate.

## 2. How a Film Is Made

Every video is one project. The pipeline is always the same four steps: script → storyboard → dubbing → render. The model is only involved in the first two steps; everything you see and hear is produced locally.

| Mode | Best for | How time is decided |
| --- | --- | --- |
| Showcase | A full explainer film from text, or a fixed-template showcase | One round per paragraph of text, 3–6 seconds per round; the fixed template is 61 s by default |
| Narration | Short videos from spoken lines, 16:9 or 9:16 | One segment per spoken sentence. With a recording, FFmpeg `silencedetect` cuts it into speech segments; without one, duration is proportional to character count (+0.15 s padding, minimum 0.8 s per segment) |

Rendering works the same way in both modes: every style page exposes `window.renderFrame(t)` (t in seconds, a pure function of time). Playwright screenshots it frame by frame at 30 fps, pipes the frames to FFmpeg, and mixes in the music and dubbing. The live preview in Studio drives the same `renderFrame(t)` through the style iframe, so dragging the timeline shows exactly what the render will produce — no separate preview renderer.

The top bar also carries a **Recent Projects** menu (the last 5 projects you opened or changed, newest first) and a **Model Settings** button (see §10). The bottom status bar shows whether the local server is connected, the current music settings, and the frame count.

![Recent projects](docs/screenshots/recent-projects.png)

## 3. One-Sentence Generation

Only in **Narration** mode. Type one topic sentence, pick how many storyboard scenes you want (1–20, blank lets the model decide), then tick the steps to run — all four are ticked by default: write script, plan visuals, dub, generate video. Clicking "one-sentence generation" runs the ticked steps in order: write script → plan visuals → dub → split into segments → render → final film.

![One-sentence generation](docs/screenshots/one-sentence.png)

There is a single large progress bar and a current-step label (for example "Step 2/4: planning visuals…" plus elapsed time). While it runs, all entry buttons are disabled. If any step fails, the run stops at that step, and the error states the reason and the next step — nothing is silently skipped. Dubbing defaults to the free trial voice; if you pick paid dubbing, a confirmation dialog appears before it starts, and cancelling stops at the dubbing step with no charge and no further steps. If dubbing is unticked, the run uses the project's existing dubbing, or renders silent if there is none. You can also tick only "write script" and "plan visuals" and finish the rest by hand.

Dubbing choice inside one-sentence generation: **trial dubbing (free)** or **paid dubbing (confirmation before it starts)**. The run uses the current project's voice (default: voice 18, tutorial male) and the global Fish key. The storyboard uses the storyboard model from the global Model Settings.

One-sentence generation only chains capabilities that already exist: writing the script calls `POST /api/generate-script`, planning visuals calls `POST /api/plan-visuals` (model mode), dubbing calls Fish dubbing, and the film uses the same render job as "generate narration film".

## 4. Writing a Script

Also only in **Narration** mode. Under the script box there is a "let the model write the script" entry: type a topic in one sentence (for example "a 748B model squeezed onto one 4090 — true or false?"), type how many scenes you want (blank lets the model decide, 4–8 scenes), and generate.

It calls the storyboard model configured in the global Model Settings (§10). The writing style is spoken narration: the first paragraph is a hook (a question, colliding numbers, or a counter-intuitive conclusion), each following paragraph makes exactly one point, and each paragraph maps to one storyboard scene. It only uses numbers and facts given in the topic — it does not invent numbers, prices, or speeds. While generating, the button is disabled, with a running indicator and elapsed time. If the model is unreachable, the error states the error code, the reason, and the next step — there is no silent fallback and no locally stitched-together script.

After generation, the script is filled into the script box and automatically split into segments (one segment per spoken sentence) for you to edit line by line. If the script box already has content, a confirmation dialog appears first and only replaces it after you confirm. The endpoint is `POST /api/generate-script` with body `{topic, scenes}` (`scenes` blank or `0` means automatic). It returns `{provider, model, scenes_requested, scenes, script, chars}`. `scenes` must be 1–20 when given; each generated paragraph is 40–90 characters.

## 5. Planning Visuals

The storyboard model only reads the text and produces storyboard specs — the animation is still rendered locally. Clicking "plan visuals with the model" turns the current text / spoken lines into one `scenes.json` for the whole video (each scene carries start / end, style, layout, title, keywords, and visual nodes), saved to the project folder. In the UI you can edit each scene's start / end, style, layout, title, keywords, and nodes, or edit the raw JSON and click "apply JSON changes". An edited version takes priority at render time and is not overwritten by the model.

Scenes the model could not produce a usable spec for fall back to local rules, and each one is marked `source: "fallback"` in the returned data — the status bar states how many scenes fell back. Clicking "one-click generate" first opens a confirmation dialog showing the current storyboard model's provider and model name, and lets you pick: **generate with the model** or **generate with local rules only** (no external model call, works offline). If you already have an edited storyboard, a third choice appears: **use the existing storyboard as-is**, without re-planning.

If the external model cannot be reached, the error is shown directly — it does not silently fall back to local rules. The error box states the error code and reason (`planner_not_configured` not configured / `planner_auth_failed` invalid key / `planner_timeout` timed out / `planner_unavailable` service unavailable / `planner_network` network unreachable) and the next steps. `POST /api/plan-visuals` takes `body.mode` of `model` or `local`; a model-mode failure returns `error_code` / `reason` / `next_steps` and does not auto-fallback.

After generating, you can fine-tune: once you change a scene in the storyboard table or the segment list, a "fine-tune after generating" area appears with **re-render only the changed scene (scene N)** — it redraws only the changed scene and overwrites that segment file, leaving the rest untouched — and **re-render all**, which redraws the whole film from scratch and re-concatenates it. If you only changed a global parameter (theme, music, and so on), re-rendering one scene would leave the scenes inconsistent, so the single-scene button is disabled with a hint to re-render all first.

## 6. Dubbing: Local Upload + Fish Audio

In Narration mode, the "Dubbing" panel offers two sources, stored per project in `project.json` as `dubSource`, so switching projects can switch sources:

- **Local upload**: your own recording. Upload mp3 / wav / m4a into the project's `audio/` folder (the server also accepts aac / ogg / flac). After upload, the server cuts it into speech segments with silence detection and writes `timestamps.json` as the master clock — a local recording has no word-level timestamps, so segment alignment follows the speech segments. For word-level timestamps, use Fish generation instead.
- **Fish Audio generation**: generates AI dubbing from the current script / segments. Two buttons: **trial dubbing (free)** uses the free model `s3-pro-free`; **paid dubbing (charged)** uses the paid model `s3-pro` and shows a confirmation dialog before calling it (calling it charges you). Do not use trial audio as the published dubbing.

![Dubbing panel](docs/screenshots/dub-panel.png)

The default voice is 18, tutorial male voice (`2384964f6e6e4ea2a23b6c66a285c15f`). Each project picks its own voice in the dubbing panel, stored in that project's `project.json` as `fishVoiceId`; a new project starts with this voice. Note: this voice was uploaded by a user, and its source and license have not been verified — confirm for yourself that it can be used commercially before publishing. The paid model does not fix a voice licensing problem.

Generated dubbing is written to the project's `audio/` folder: `narration.mp3` + `timestamps.json` (word-level timestamps) + `report.json`. The server validates the timestamps (segment count, monotonicity) and the real audio duration via ffprobe. Zero-length segments are an occasional Fish glitch and are dropped rather than failing the whole dubbing; anything else that fails validation errors out directly.

Timestamps are the master clock for narration: clicking "align segments to timestamps" rescales every segment's duration proportionally to the total dubbing duration and shifts start times forward in order. The dubbing is automatically set as this project's recording, so "one-click generate narration film" mixes it in.

Local-upload timestamps come from `POST /api/audio/timestamps`: the speech segments are written as `timestamps.json` with entries `{text: "", start, end}` and `source: "local-upload"`, with a note that these are silence-cut speech segments, not word-level timestamps.

## 7. Rendering the Film

![Render panel](docs/screenshots/render-panel.png)

The **Render** panel (right-hand column) holds aspect ratio, frame rate, duration, the render buttons, and the job log:

- **Aspect ratio**: 16:9 · 1920×1080 or 9:16 · 1080×1920.
- **Frame rate**: 30 or 60 fps.
- **Text-film duration** (Showcase text mode): per-segment length — automatic by word count, or fixed 3 / 3.5 / 4 / 4.5 / 5 / 5.5 / 6 seconds — and how many text rounds to use (0 = all, up to 60).
- **Fixed-template duration**: per-round length 2–6 seconds and round count 1–11. These two numbers are global: they live in the browser's local storage, not in the project, so switching projects does not change them.
- **Buttons**: "5 stills first" (renders stills at t = 0.2 / 0.8 / 1.4 / 2.0 / 2.6 s), "render this segment", "this segment as a film", "render whole film", and "render text film in N s" for text mode.

The finished film appears at the top of the project page in the **🎬 Final Film** card, with an inline player, a download link, and an open-in-new-tab link. Stills, segments, and films are stored per project (see §12).

![Final film card](docs/screenshots/final-film.png)

### Optional film parts (all off by default)

Tick a part to add it to the film: opening 8 s, big card, review, flash cut 2 s, ending 6 s, beat impact (the picture jolts on the music's strong beat). The fixed-template timeline is opening 8 s + 11 rounds × (1 s big card + 3 s style segment) + "Want more?" 1 s + flash cut 2 s + ending 6 s = 61 s (1830 frames at 30 fps). In general the total is `8 + rounds × (1 + segment seconds) + 1 + 2 + 6` seconds. Showcase text mode by default only renders the style segment for each paragraph of text.

The big card (`big-card.html`) is the 1-second title card before each segment, rotating through 4 layouts: A accent background with black text, B rice-paper background with black text, C dark background with centered white text, D dark background with left-aligned white text.

### Render jobs

Rendering runs as a background job (see `POST /api/jobs` and `GET /api/jobs/<id>` in §13). Job kinds are `stills`, `render`, `seg-film`, `film`, `text-film`, `narration`, `text-film-scenes`, `narration-scenes`, and `fish-tts`. The job log streams into the Render panel, and polling `GET /api/jobs/<id>` returns `job_id`, `kind`, `status`, `log`, `result`, `error`, and `progress` (`done` / `total` / `label`).

## 8. The 11 Styles

One standalone page per style, `styles/01-*.html` through `styles/11-*.html`:

| # | Style | Technique | Sound |
| --- | --- | --- | --- |
| 01 | Flat science | Canvas 2D, solar-system orbit | Marimba |
| 02 | Math animation | Canvas 2D, DFT epicycles drawing a heart, formulas typeset with local KaTeX | FM electric-piano arpeggio |
| 03 | Minimal launch | Three.js metal ring (local vendor, no CDN) | 808 + FM bells |
| 04 | Hand-drawn whiteboard | SVG stroke-dashoffset, feTurbulence boiling lines | Ukulele + pen tip |
| 05 | Cyber glitch | Canvas 2D, RGB split, slices | Distorted saw bass |
| 06 | Ink wash | Canvas 2D, fbm mountains, vermilion sunset | Guzheng + taiko + flute |
| 07 | Data viz | Canvas 2D, bar race 2019→2026, glass cards | Square-wave arpeggio + ticks |
| 08 | 8-bit pixel | 240×135 low resolution, scaled 8× pixelated | Chiptune |
| 09 | Code screencast | Editor + file tree + 9 lines of typed code + live preview | Lo-fi electric piano + keyboard |
| 10 | Three.js 3D | Three.js clay knot (local vendor, no CDN) | FM bells + boing |
| 11 | Vertical short | Canvas 2D, phone frame, pop-up cards | 808 + supersaw |

Shared rules: each segment is 3 seconds / 6 beats, the main visual is already complete at beat 0 (no black first frame), and it resolves by beat 5; a capsule at top left shows `0X style name`, a 3-second countdown sits at bottom right, and a brand watermark at top right stays at opacity ≤ 0.5; each segment has 1 main visual + 1 main line of copy + 2–3 supporting elements. Styles 03 / 10 use local `vendor/three/` (Three.js 0.187.0), style 02 uses local `vendor/katex/` (0.16.11) — none of them load from a CDN.

Text mode swaps the template's built-in demo titles and labels for the current paragraph's content; flat science in text mode draws a semantic diagram from the content (for example, RAG draws "user question → knowledge base → retrieved chunks → model → generated answer") instead of reusing the sun-and-earth picture. Drawing a new concept accurately still needs node / relationship specs — a local template cannot understand content from a style name alone.

## 9. The 10 Themes

`coral-noir` (default), `claude-light`, `aqua-morandi`, `amber-noir`, `blueprint-stone`, `graphite-signal`, `celadon-paper`, `crimson-theater`, `whiteboard-light`, `whiteboard-dark`.

Themes are data-driven: background texture, HUD, capsules, and countdown all follow the theme; switching themes only needs a re-render, no change to the edit list. A theme drives the video itself, not just the Studio shell: all 11 styles take their canvas background from the theme's `bg`, and main copy, titles, and countdowns take the theme's `ink`.

| Theme | Look | For |
| --- | --- | --- |
| coral-noir | Coral dark | Default · product and tech launches |
| claude-light | Warm light | Brand · knowledge · interviews |
| aqua-morandi | Pale blue Morandi | Lifestyle · light tech |
| amber-noir | Amber and black gold | High-end · annual films |
| blueprint-stone | Blueprint blue-grey | Engineering · architecture · data |
| graphite-signal | Graphite with signal red/blue | Developers · hard tech |
| celadon-paper | Celadon white | Eastern · culture · minimal |
| crimson-theater | Crimson dark | Fashion · art · trailers |
| whiteboard-light | Light whiteboard | Explainer · tutorial |
| whiteboard-dark | Dark whiteboard | Late-night deep dives |

## 10. Model Settings

The top bar's "⚙ Model Settings" opens a global dialog: shared by all projects, not stored per project. The storyboard model and the Fish dubbing key live in the same dialog and are saved together with one "save settings" button, but the **two test buttons run independently**.

![Model settings](docs/screenshots/model-settings.png)

**Storyboard model — pick one of three (the first two are recommended):**

1. **Google ADC / Vertex** (recommended): if this machine has already run `gcloud auth application-default login`, it just works — no key to fill in. The project ID comes from `GOOGLE_CLOUD_PROJECT` or the quota project in the ADC credentials. Model defaults to `gemini-4-hydrogen` and can be changed.
2. **OpenAI-compatible API** (recommended): fill in the model name and Base URL (default `https://api.openai.com/v1`); a local Ollama / LM Studio endpoint works too, and the key can be left blank.
3. **Gemini API Key** (optional, for third-party deployments only): use this only when a Gemini-compatible service has been deployed by a third party and a key is required — get a key from [Google AI Studio](https://aistudio.google.com/apikey) and paste it into the password field. Note: the Gemini API is not available externally in some regions and has no personal free quota, so do not treat it as the default route.

**Fish Audio dubbing key (global):** get one at [fish.audio](https://fish.audio/); it can be left blank when a Fish connection is already registered on this machine, otherwise it is required. The voice is not configured here — each project picks its voice in the Narration "Dubbing" panel.

**Saving and testing:** "Test storyboard model connection" really calls the model once to verify it; "Test Fish dubbing connection" runs one very short free trial dubbing to verify Fish can be reached, and saves no audio. If the setup is incomplete, the key is wrong, or ADC credentials cannot be found, the settings page and the storyboard status bar say directly what is missing and where to add it — the tool never quietly falls back to local rules and pretends the model planned the storyboard.

Keys are stored only on this machine in `planner-config.json` / `fish-config.json` (0600 permissions, already in `.gitignore`, never committed, never logged, never returned by an API). Moving to another machine means filling them in again. Environment variables still work as a fallback (only used when the UI has no saved configuration): `GEMINI_API_KEY` / `GOOGLE_API_KEY` (only for third-party Gemini deployments), `AVT_GEMINI_MODEL`, `AVT_PLANNER_PROVIDER=openai` + `AVT_PLANNER_MODEL` / `AVT_PLANNER_BASE_URL` / `AVT_PLANNER_API_KEY`, `FISH_API_KEY`. Settings saved in the UI take priority over environment variables.

## 11. Music

The music is a full arrangement (not just a drum loop), synthesized to wav by `tools/synth_audio.py` and mixed in: kick, snare, clap, hat, crash, sub boom, noise riser, reverse crash, whoosh, pluck, FM electric piano, FM bells, supersaw, 808, square / triangle lead, and flute. Chord pairs (one per 6 beats): Am/F, C/G, F/G, C/F, Am/G, Am/Em, Dm/E, C/G, Dm/G, F/G, Am/F. Mixing: 55% kick sidechain, 2.2 s convolution reverb, tanh soft clipping, peak −0.6 dBFS.

![Music panel](docs/screenshots/music-panel.png)

Change it in the **Music** panel; edits are saved to the current project automatically and used when the film renders:

- **Tempo**: 80–140 BPM (default 120). It only changes how fast it feels, not the total length.
- **Key**: A minor / C major / D minor / E minor / G major / F major (default A minor). Each key has its own 11-pair chord table, shown as chips in the panel.
- **Mood**: light / steady / energetic (default light).

Extra toggles in the panel: full arrangement (15+ instruments · harmony · sidechain · reverb, on by default), drums-only bass (kick / snare / hat / sub boom), duck the music to 6% during big cards with a hit on the first frame of the next segment (on by default), and play the music in sync while previewing (on by default).

Preview is synthesized live in the browser with Web Audio (drums + bass + harmony pad) at the selected tempo and key — one click and you hear it, no render needed. The music in the finished film is still the Python-synthesized wav mixed in. Without numpy / scipy, the music falls back to drums only.

## 12. Projects and Assets

Click "+ New project", give it a name (blank uses a timestamp). A new project starts in Narration mode with the `coral-noir` theme, 16:9, 30 fps, the default voice, Fish dubbing, 120 BPM / A minor / light music, and a sample RAG script. The project ID is a slug of the name plus a timestamp; two same-name projects created in the same minute get `-2`, `-3`, and so on. Each project lives in its own folder under `projects/`:

```
projects/2026-12-02-1632-rag-primer/
  project.json   theme / aspect / fps / big card / segment settings (auto-saved on change)
  scenes.json    storyboard
  stills/        still frames
  segments/      per-segment films (big card + style segment)
  film/          final films
  audio/         recordings
```

The project list is ordered by last update (the modification time of `project.json`), newest first, and the top-bar Recent Projects menu takes the first 5. Each project card on the home page shows its estimated duration. The project page's top bar does not show a hardcoded total length.

### Project assets

The **Project Assets** panel lists everything the project has rendered, split into stills, segments, films, audio, and other files, with duration, size, and time for each. Filter buttons narrow it to all / video / image / audio / other. Stills open as images when clicked; films play inline; the finished film also lives in the "🎬 Final Film" card at the top of the page.

![Asset filter](docs/screenshots/assets-filter.png)

### Hash routes (front-end only)

`#/home` is the home page; `#/project/<id>` opens that project, restoring its mode / script / storyboard, and a refresh stays on the same project page; in-project panels have sub-paths (`…/scenes` storyboard table, `…/segments` segments, `…/script` write script, `…/design`, `…/music`, `…/render` render, `…/qa` QA). Forward / back works. An unknown project ID or a bad address returns to the home page with a notice at the top.

### Pre-release QA checklist

The **QA** panel (under "More" in the right-hand column) is a manual checklist, 8 items, with a "n / 8 passed" score:

1. Frame count per segment = duration × 30; total = (8 + segments × (1 + seconds per segment) + 1 + 2 + 6) × 30 — verify with `ffprobe -count_frames`, stop on a single wrong frame.
2. First frame is already full, no black screen — main visual + title + background are in place at t = 0.
3. No missing glyphs — `document.fonts.check()`, full Chinese glyph coverage.
4. No console errors, no 404s — favicon included; fonts, KaTeX, and Three.js same-origin.
5. Determinism check — grep: no CSS animation, `requestAnimationFrame`, `Date.now`, or `Math.random`.
6. 5 stills + a 1 fps contact sheet — each segment at t = 0.2 / 0.8 / 1.4 / 2.0 / 2.6.
7. Spectrogram beat alignment within 30 ms — big cards duck to 6%, style segments hit on the first frame.
8. 2-pass encoding — H.264 yuv420p 3400 kbps, AAC 192k, peak −0.6 dBFS.

## 13. API Reference

`server.py` is a Python standard-library HTTP server (no framework) that also serves the static files. Static files are served with `Cache-Control: no-store`, so the browser never keeps a stale `index.html` / `studio.js`. All JSON responses use the same shapes below; planner failures return HTTP 400 / 502 / 504 with `error_code` / `reason` / `next_steps`.

### GET

| Endpoint | Returns |
| --- | --- |
| `/api/health` | `{ok, planner_configured, planner_provider, planner_source, planner_model, planner_error}` |
| `/api/jobs/<id>` | `{job_id, kind, status, log, result, error, progress}` — 404 `no such job` |
| `/api/jobs` | Latest 20 jobs as `{job_id, kind, status}` |
| `/api/planner-config` | Masked planner config (no keys) |
| `/api/fish-config` | Masked Fish config (no keys) |
| `/api/projects` | `{projects: [...]}` ordered by last update, each with `counts` |
| `/api/projects/<id>` | Project data plus `counts` (`stills` / `segments` / `film` / `audio` / `other`) — 404 if unknown |
| `/api/projects/<id>/assets` | `{stills, segments, film, audio, other}`, each entry `{path, name, size, duration, mtime}` |
| `/api/files?dir=out` | `{files: [{path, size}]}` under the given directory |
| `/api/narration/config` | Saved narration config from `work/narration.json`, or `{segments: [], audio: null}` |

### POST

| Endpoint | Body / notes | Returns |
| --- | --- | --- |
| `/api/fish-config` | `{fish_api_key}` — empty means "keep the saved key"; only the key is stored, the voice is per-project | Masked Fish config |
| `/api/planner-config` | `{provider}` (`gemini-key` / `adc` / `openai`) plus the provider's fields; empty key means "keep the saved key"; OpenAI Base URL must start with `http://` or `https://` | Masked planner config |
| `/api/planner-test` | No body — really calls the model once with a short test text | `{ok, provider, model, model_scenes, total_scenes}`, or a planner error |
| `/api/fish-test` | No body — one very short free trial dubbing, saves no audio | Test result, or `error` |
| `/api/jobs` | `{kind, params}`; `kind` must be one of `stills`, `render`, `seg-film`, `film`, `text-film`, `narration`, `text-film-scenes`, `narration-scenes`, `fish-tts` | `{job_id}`; the job runs in a background thread via `job_runner` |
| `/api/projects` | `{name}` | The created project |
| `/api/projects/<id>` | Partial update; only these fields may change: `name`, `theme`, `font`, `aspect`, `fps`, `mode`, `showcaseSource`, `showcaseStyleOverrides`, `showcaseSegLen`, `showcaseMaxRounds`, `script`, `segLen`, `segCount`, `card`, `music`, `segments`, `audio`, `narration`, `scenes`, `filmParts`, `fishVoiceId`, `dubSource` (`id`, `folder`, `created` are immutable) | The saved project |
| `/api/generate-script` | `{topic, scenes}` | `{provider, model, scenes_requested, scenes, script, chars}` |
| `/api/plan-visuals` | `{rounds\|segments, mode}` — `mode` is `model` or `local` | Planned scenes; model-mode failure returns `error_code` / `reason` / `next_steps` |
| `/api/upload` | `multipart/form-data` with a file part and optional `project_id` (stored in that project's `audio/`, otherwise `work/`). Accepted extensions: `.wav` `.mp3` `.m4a` `.aac` `.ogg` `.flac` | Upload result with the stored path |
| `/api/analyze` | `{audio}` (project-relative path) | `{duration, speech}` — speech segments from FFmpeg `silencedetect` (`noise=-35dB`, `d=0.35`) |
| `/api/audio/timestamps` | `{audio, project_id}` | `{duration, segments, timestamps, speech}`; writes `timestamps.json` into the project's `audio/` |
| `/api/narration/config` | Narration config JSON | `{ok, path: "work/narration.json"}` |

## 14. Command-Line Tools

All commands run from the `local-video-studio` directory. The Render panel in Studio generates the matching command set automatically for the current style, theme, aspect ratio, and frame rate.

```bash
# 1) Stills first
node tools/render-segment.mjs --page 'styles/01-flat-science.html?theme=coral-noir' --still 0.2,0.8,1.4,2.0,2.6 --outdir out/stills
# 2) Render a 3-second clip
node tools/render-segment.mjs --page 'styles/01-flat-science.html?theme=coral-noir' --out out/01.mp4 --duration 3
# 3) Verify frame counts (frames per segment = duration x fps)
./tools/qa-check.sh out 30
# 4) Full music arrangement (change --seg-count / --seg-len / --duration when the film changes)
python3 tools/synth_audio.py --full --duration 61 --seg-len 3 --seg-count 11 --out audio/film-music.wav
# 5) Concatenate + 2-pass encode (write segments.txt first, one line per segment like: file 'out/01.mp4')
./tools/concat-and-encode.sh segments.txt audio/mix.wav out/final.mp4
```

`tools/render-segment.mjs` — frame-by-frame rendering: Playwright calls `renderFrame(t)`, screenshots JPEGs (quality 95) over CDP, and pipes them to FFmpeg. Options: `--page <path-or-url>` (relative paths get `?seg=1&t0=&speed=&dur=` appended), `--out <file.mp4>` (required unless `--still`), `--duration <sec>` (default 3), `--t0 <sec>` (scene offset, default 0), `--speed <x>` (default 1), `--fps <n>` (default 30), `--root <dir>` (static root, default cwd), `--port <n>` (static server port, default 0 = ephemeral), `--crf <n>` (libx264 CRF, default 16), `--preset <name>` (default medium), `--quality <n>` (JPEG quality, default 95), `--still <t1,t2,...>` (render still JPEGs instead of video), `--outdir <dir>` (stills directory, default `out/stills`), `--headed` (show the browser for debugging), `--timeout <ms>` (ready timeout, default 120000).

`tools/synth_audio.py` — the music synthesis toolkit (numpy/scipy). Options: `--full` (render the full film arrangement instead of the 8 s demo), `--duration <sec>` (default 61), `--seg-len <sec>` (2–6, default 3), `--seg-count <n>` (default 11), `--seg-durations <csv>` (comma-separated style durations for text-driven films), `--drums-only` (with `--full`: drums + sub bass only, no melodic content), `--bpm <n>` (80–140, clamped, default 120), `--key <Am|C|Dm|Em|F|G>` (default Am), `--mood <energetic|light|steady>` (default light), `--out <file>`.

`tools/qa-check.sh` — checks frame counts, encoding, and dimensions for a directory of segments at a given fps. `tools/concat-and-encode.sh` — concatenates the segments, mixes in the audio, and 2-pass encodes the final film.

`tools/assemble-episode.py` is a standalone episode assembler, separate from the Studio UI: it reads one episode's `scenes.json`, full narration audio, and `timestamps.json`, normalizes whiteboard, screen-recording, and locally rendered demo clips to 1920×1080, 30 fps, then concatenates them, lays the narration over, and generates ASS subtitles from the timestamps. It writes back into the episode directory: `final.mp4`, `subtitles.ass`, `assembly-report.json`, and `check-frames/`. Narration is the master clock: when the total scene duration disagrees with the narration, the last scene is frozen longer or trimmed to the narration length, and the report warns about it.

```bash
python3 tools/assemble-episode.py <episode-dir> [--scenes scenes.json] [--narration narration.mp3]
  [--timestamps timestamps.json] [--output final.mp4] [--subtitles subtitles.ass]
  [--no-burn-subtitles] [--report assembly-report.json] [--check-dir check-frames]
  [--work-dir .assemble] [--font "Noto Sans CJK SC"] [--font-size 54]
```

`tools/test-assemble-episode.py` holds its tests.

## 15. Directory Structure

```
local-video-studio/
  index.html / studio.js / studio.css   Studio home page, logic, styles
  server.py / start.sh / start.bat / start.ps1   Local server + start scripts (with dependency checks)
  planner-config.json                  Storyboard config (generated on this machine, not in the repo)
  fish-config.json                     Fish key, global (generated on this machine, not in the repo; voice is not in it)
  big-card.html                        Big card, 4 layouts
  styles/                              11 styles, one standalone page each
  pages/                               Opening / flash cut / ending / text-style wrapper pages
  tools/                               Render, music, concat, QA scripts + episode assembler
  vendor/                              Local Three.js and KaTeX (no CDN)
  projects/                            One folder per project (generated on this machine)
  docs/screenshots/                   README screenshots
  out/ / work/                         Render output / working files (generated, not in the repo)
  requirements.txt                     google-genai / numpy / scipy
  package.json                         playwright ^1.65.2, private: true
```

`.gitignore` already excludes `planner-config.json`, `fish-config.json`, `.venv/`, `node_modules/`, `projects/`, `out/`, `work/`, `*.mp4`, and `*.wav`. `package.json` is marked `"private": true`.

## 16. Upstream and Installation

This project is rebuilt and extended from upstream [Moessif/code-video-showcase](https://github.com/moessif/code-video-showcase) (MIT), with thanks to Mixx.ftr for the original prompts. Your own storyboards, copy, and finished films are yours.

What actually came from upstream, and what did not:

- `vendor/` holds only local third-party libraries — Three.js 0.187.0 and KaTeX 0.16.11, packed from npm and copied in locally. They are not the upstream project itself, and no page loads them from a CDN. Note: Three.js 0.187's `three.module.js` is only a re-export shell; the real implementation lives in `three.core.js` in the same directory — both files must stay, or the page 404s. KaTeX keeps only `woff2` fonts, the only kind Chromium requests.
- `tools/` holds four files verbatim from upstream (MIT): `render-segment.mjs`, `qa-check.sh`, `concat-and-encode.sh`, and `synth_audio.py`. They are vendored here so v2 can render on its own without digging through the upstream repo. (One small change: `qa-check.sh` now takes the fps you pass instead of hardcoding 30.) Everything else — `styles/`, `pages/`, the Studio code, and the episode assembler — was rebuilt and extended on top of upstream.
- The repository is self-contained for rendering: you do **not** need to download the whole upstream project alongside it. To read the upstream original, visit https://github.com/moessif/code-video-showcase — cloning it is reference only, not an install step:

```bash
git clone https://github.com/moessif/code-video-showcase.git   # reference only, not required to install or run v2
```

The repository does not use git submodules.

## 17. Troubleshooting

**Startup reports something missing?**
Read the `bash start.sh` self-check output first — it lists each missing item and how to install it. `node` / `ffmpeg` / Playwright missing stops startup; `google-genai` / `numpy` / `scipy` missing only warns (the storyboard model falls back to a direct REST call, music falls back to drums only) and does not block rendering.

**macOS reports an SSL certificate error (`CERTIFICATE_VERIFY_FAILED`)?**
Python from python.org on macOS often ships without CA certificates. The server has a built-in certificate fallback (certifi → system certificate bundle → Homebrew OpenSSL bundle); if it still fails, install certifi (`pip install certifi`). Once certifi is installed in the dedicated environment built by `bash start.sh`, the same fallback applies.

**pip reports that `google-cloud-aiplatform` requires `google-genai<3.0`?**
You installed `requirements.txt` into an environment that already has `google-cloud-aiplatform 2.10.0` (usually the v1 `.venv`). This project does not use the `google-cloud-aiplatform` package at all (it only uses the `google-genai` SDK), so the conflict is only a warning and does not affect runtime. The clean fix: do not install into that environment — delete the v2 directory's `.venv/` and re-run `bash start.sh` so it creates a fresh dedicated environment; a clean environment installs `pip install -r requirements.txt` without this warning. Do not downgrade `google-genai` below 3.0 to silence the warning — that breaks the SDK calls the storyboard planner uses.

**Storyboards keep using local rules and never the model?**
Check the status line in Studio's Settings: it states directly whether the key is missing, ADC credentials cannot be found, or the model returned a 401. Click "Test storyboard model connection" to confirm. Note: scenes the model could not spec still fall back to local rules, and the status bar states how many fell back.

**Rendering is slow?**
Normal. WebGL styles (03 / 10) run at about 1 fps under SwiftShader, so a 61-second film takes roughly fifteen to twenty minutes; 2D styles run at about 2 fps. Render a 3-second clip to confirm the picture first, then render the whole film.

**Fonts?**
Rendering must use local OFL fonts, never a CDN. Create a `fonts/` folder, put the font files there, and reference them with `@font-face` in the page. Without installed fonts, the system fonts are the fallback (PingFang, Hiragino, Kaiti, SF Mono) — the preview will not show tofu blocks, but install the fonts and pass `document.fonts.check()` before a final render.

**A job fails or stalls?**
Open `GET /api/jobs/<id>` (or the job log in the Render panel): `status` is `running`, `done`, or `error`, and `error` plus the tail of `log` state what went wrong. A render job that errors partway leaves the segments it already finished in the project's `segments/` folder.

## 18. Development Notes

- `server.py` is Python standard library only (`ThreadingHTTPServer`, no framework). The port comes from `AVT_PORT` (default 4600). Project data is plain JSON on disk; there is no database.
- The render contract is `window.renderFrame(t)`: a pure function of time in seconds. Every style page must implement it, and the preview and the renderer call the same function. Determinism is a hard rule: no CSS animations, no `requestAnimationFrame`, no `Date.now`, no `Math.random` in style pages (the QA checklist greps for them), so the same `t` always produces the same frame.
- Studio state: theme, font, aspect, fps, mode, script, scenes, and music live in the project (`project.json` / `scenes.json`); the fixed-template length and round count (`segLen` / `segCount`) live in browser local storage (`avt-film`) and are global across projects; the narration config in `work/narration.json` is only a scratch copy — the project's own `audio/` files are the source of truth.
- The Fish voice ID is per project (`fishVoiceId`); the Fish API key is global (`fish-config.json`). The dubbing source (`dubSource`: `local` or `fish`) is also per project.
- The planner never silently falls back: model mode returns a structured planner error, and per-scene local fallback is marked `source: "fallback"` in the response.
- Static files are served with `Cache-Control: no-store`, so editing `studio.js` or a style page takes effect on refresh.

## 19. License

This project is open source under the **MIT** license. It is based on upstream [Moessif/code-video-showcase](https://github.com/moessif/code-video-showcase) (MIT); the upstream MIT license applies to the vendored files, and this project is likewise MIT. Your own storyboards, copy, and finished films belong to you.
