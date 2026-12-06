#!/usr/bin/env python3
"""server.py — Local Video Studio 本地服务（只用 Python 标准库，零依赖）。

原来 Studio 是纯静态页，只能复制命令到终端跑。有了这个服务，页面里的
“一键出静帧 / 渲 3 秒 / 出成片 / 口播渲染”直接在后台跑 node + FFmpeg，
跑完把静帧、mp4 送回页面里看。

用法（在 auto-video-tool-v2 目录里）：
    python3 server.py            # 占 4600 端口，同时也当静态服务器用
    # 原来那句 python3 -m http.server 4600 就可以停了，换成这一句

然后浏览器打开 http://127.0.0.1:4600/ ，渲染面板会显示“本地服务已连接”。

接口：
    GET  /api/health                  -> {"ok": true}
    POST /api/jobs                    -> {"job_id": ...}，后台跑
    GET  /api/jobs/<id>               -> {"status","log","result","error"}
    POST /api/upload                  -> multipart file，存到 work/，返回路径
    POST /api/analyze                 -> {"audio": "work/x.wav"}，silencedetect 切句
    POST /api/plan-visuals            -> 大模型把文本/口播规划成 visual 画面规格
                                         body.mode: "model"（默认，调外部模型，失败
                                         直接报错、不回落）或 "local"（只用本地规则，
                                         不发任何外部请求）。失败返回 error_code /
                                         reason / next_steps，不静默回落
    POST /api/jobs (kind=text-film-scenes|narration-scenes)
                                       -> 只重渲 params.indices 指定的场次，覆盖
                                         同名分段文件；其余场次不动
    GET  /api/planner-config          -> 分镜配置摘要（Key 只返回有没有，绝不返回 Key 本身）
    POST /api/planner-config          -> 保存分镜配置到 planner-config.json（0600 权限）
    POST /api/planner-test            -> 用一段测试文本真的调一次模型，验证接通
    GET  /api/fish-config             -> Fish Key 配置摘要（Key 只返回有没有，绝不返回 Key 本身；音色按项目，不在这里）
    POST /api/fish-config             -> 保存 Fish Key 到 fish-config.json（0600 权限，只存 Key）
    POST /api/fish-test                -> 只做一次很短的试配音，验证 Fish 配音能不能接通；不保存音频
    POST /api/jobs (kind=fish-tts)    -> Fish Audio 配音：draft 免费试听 / publish 付费正式，
                                         生成 narration.mp3 + timestamps.json + report.json
                                         到项目 audio/，校验时间戳 + ffprobe 实测音频
    GET  /api/narration/config        -> work/narration.json
    POST /api/narration/config        -> {"segments": [...]}，写 work/narration.json
    GET  /api/files?dir=out           -> 列出某个目录里的文件
    其它路径按静态文件 serving（out/ 里的 mp4、jpg 也能直接打开）

只绑 127.0.0.1，命令用 argv 列表跑，不走 shell；上传只收音频文件，
路径不许出项目目录。
"""
import json
import mimetypes
import os
import re
import shutil
import ssl
import subprocess
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote, quote
from urllib import request as urlrequest
from urllib.error import URLError, HTTPError

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("AVT_PORT", "4600"))
WORK = os.path.join(ROOT, "work")
OUT = os.path.join(ROOT, "out")
os.makedirs(WORK, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

ALLOWED_AUDIO = {".wav", ".mp3", ".m4a", ".aac", ".ogg", ".flac"}
PROJECTS_ROOT = os.path.join(ROOT, "projects")
os.makedirs(PROJECTS_ROOT, exist_ok=True)
JOBS = {}

# ---------- 项目 ----------
# 一个项目 = projects/<时间戳[-名字]>/ 文件夹，里面分格子：
#   project.json  设置（主题/画幅/帧率/大字卡/分段/录音）
#   stills/       静帧
#   segments/     每段的成片（大字卡 + 风格段）
#   film/         最终成片
#   audio/        录音
def project_slug(name):
    stamp = time.strftime("%Y-%m-%d-%H%M")
    base = re.sub(r"[^A-Za-z0-9\u4e00-\u9fa5_-]+", "-", (name or "").strip())[:24].strip("-")
    return stamp + ("-" + base if base else "")


def project_dir(pid):
    return safe_join(PROJECTS_ROOT, pid)


def project_dirs(pid):
    """返回 (stills, segments, film, audio) 四个格子的绝对路径；没给项目就回落到老 out/。"""
    if not pid:
        return (os.path.join(OUT, "stills"), OUT, OUT, WORK)
    d = project_dir(pid)
    return (os.path.join(d, "stills"), os.path.join(d, "segments"),
            os.path.join(d, "film"), os.path.join(d, "audio"))


def list_projects():
    """项目列表，按最后更新倒序：updated 取 project.json 的修改时间
    （每次保存项目都会重写它，所以就是最后一次改这个项目的时间），
    读不到就回落到 created。顶栏「最近项目」直接取前 5 个。"""
    out = []
    if not os.path.isdir(PROJECTS_ROOT):
        return out
    for pid in sorted(os.listdir(PROJECTS_ROOT), reverse=True):
        cfg = os.path.join(PROJECTS_ROOT, pid, "project.json")
        if not os.path.isfile(cfg):
            continue
        try:
            data = json.load(open(cfg))
        except Exception:
            continue
        try:
            data["updated"] = time.strftime(
                "%Y-%m-%d %H:%M", time.localtime(os.path.getmtime(cfg)))
        except OSError:
            data["updated"] = data.get("created", "")
        data["counts"] = count_assets(pid)
        out.append(data)
    out.sort(key=lambda d: (d.get("updated") or d.get("created") or "",
                            d.get("created") or ""), reverse=True)
    return out


def count_assets(pid):
    stills, segs, film, audio = project_dirs(pid)
    def _n(d, exts):
        if not os.path.isdir(d):
            return 0
        return sum(1 for f in os.listdir(d)
                   if os.path.splitext(f)[1].lower() in exts)
    return {"stills": _n(stills, {".jpg", ".png"}),
            "segments": _n(segs, {".mp4"}),
            "film": _n(film, {".mp4"}),
            "audio": _n(audio, {".mp3", ".wav", ".m4a"}) + _n(film, {".wav"}),
            "other": _n(audio, {".json"}) + _n(film, {".json", ".txt"})}


def load_project(pid):
    cfg = os.path.join(project_dir(pid), "project.json")
    if not os.path.isfile(cfg):
        raise ValueError("no such project: %s" % pid)
    data = json.load(open(cfg))
    scenes_cfg = os.path.join(project_dir(pid), "scenes.json")
    if os.path.isfile(scenes_cfg):
        try:
            sd = json.load(open(scenes_cfg))
            data["scenes"] = sd.get("scenes", []) if isinstance(sd, dict) else sd
        except (OSError, json.JSONDecodeError):
            data.setdefault("scenes", [])
    else:
        data.setdefault("scenes", [])
    return data


def save_project(pid, data):
    cfg = os.path.join(project_dir(pid), "project.json")
    with open(cfg, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    if isinstance(data.get("scenes"), list):
        with open(os.path.join(project_dir(pid), "scenes.json"), "w") as f:
            json.dump({"scenes": data["scenes"]}, f, ensure_ascii=False, indent=2)
    return data


def create_project(name):
    pid = project_slug(name)
    # 同一分钟建两个同名项目就往后加 -2、-3
    base, n = pid, 2
    while os.path.exists(os.path.join(PROJECTS_ROOT, pid)):
        pid = "%s-%d" % (base, n)
        n += 1
    d = os.path.join(PROJECTS_ROOT, pid)
    for sub in ("stills", "segments", "film", "audio"):
        os.makedirs(os.path.join(d, sub), exist_ok=True)
    data = {"id": pid, "name": (name or "").strip() or pid,
            "created": time.strftime("%Y-%m-%d %H:%M"),
            "folder": os.path.relpath(d, ROOT),
            "theme": "coral-noir", "font": "default", "aspect": "16:9", "fps": 30,
            "mode": "narration", "showcaseSource": "text",
            "showcaseStyleOverrides": {}, "showcaseSegLen": 0,
            "showcaseMaxRounds": 0,
            "fishVoiceId": DEFAULT_FISH_VOICE,
            "dubSource": "fish",  # 配音来源：local（自己录音上传）/ fish（Fish Audio 生成），按项目存
            "script": "# 一段话一个画面，空一行就是下一段。\n\n大模型经常一本正经地胡说八道，其实给它配一本外挂知识库就能解决。\n\n纯大模型就像闭卷考试，而 RAG 则是让它带着你的资料去开卷作答。",
            "card": {"line": "想做", "keyword": "产品发布会",
                     "layout": "A", "index": "03"},
            "music": {"bpm": 120, "key": "Am", "mood": "light"},
            "segments": [], "audio": None, "scenes": []}
    return save_project(pid, data)


def _media_duration(fp):
    """ffprobe 读媒体时长（秒），读不到就回 None，不让资产接口挂掉。
    按（路径，大小，修改时间）缓存：同一批文件只探一次，资产接口不至于每次都起几十个 ffprobe。"""
    try:
        st = os.stat(fp)
        key = (fp, st.st_size, st.st_mtime)
    except OSError:
        return None
    if key in _DUR_CACHE:
        return _DUR_CACHE[key]
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                            "format=duration", "-of", "csv=p=0", fp],
                           capture_output=True, text=True, timeout=5)
        dur = float(r.stdout.strip())
    except Exception:
        dur = None
    _DUR_CACHE[key] = dur
    return dur


_DUR_CACHE = {}


def list_assets(pid):
    stills, segs, film, audio = project_dirs(pid)

    def _list(d, exts):
        items = []
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if os.path.splitext(f)[1].lower() not in exts:
                    continue
                fp = os.path.join(d, f)
                dur = (_media_duration(fp) if os.path.splitext(f)[1].lower()
                       in {".mp4", ".mp3", ".wav", ".m4a"} else None)
                items.append({"path": os.path.relpath(fp, ROOT),
                              "name": f, "size": os.path.getsize(fp),
                              "duration": dur,
                              "mtime": time.strftime("%Y-%m-%d %H:%M",
                                                    time.localtime(os.path.getmtime(fp)))})
        return items

    return {"stills": _list(stills, {".jpg", ".png"}),
            "segments": _list(segs, {".mp4"}),
            "film": _list(film, {".mp4"}),
            "audio": _list(audio, {".mp3", ".wav", ".m4a"}) + _list(film, {".wav"}),
            "other": _list(audio, {".json"}) + _list(film, {".json", ".txt"})}
JOBS_LOCK = threading.Lock()

# 61 秒展示片：开场 8s + 11 轮（1 秒大字卡 + 3 秒风格段）+ “还有更多？”1s 卡
# + 闪切 2s + 结尾 6s；总长 = 8 + N×(1+S) + 1 + 2 + 6，默认 61 秒
STYLES = [
    ("01", "01-flat-science.html", "扁平科普", "为什么会有四季？"),
    ("02", "02-math.html", "数学动画", "傅里叶级数"),
    ("03", "03-product-launch.html", "极简发布会", "更轻。更快。更聪明。"),
    ("04", "04-whiteboard.html", "手绘白板", "如何用 AI 做一支视频？"),
    ("05", "05-cyber-glitch.html", "赛博故障", "未来 · 已编译"),
    ("06", "06-ink-wash.html", "水墨国风", "山水之间"),
    ("07", "07-data-viz.html", "数据可视化", "播放量竞速"),
    ("08", "08-8bit.html", "8-bit 像素", "STAGE CLEAR!"),
    ("09", "09-code-screencast.html", "代码录屏", "t = 当前时间"),
    ("10", "10-clay-3d.html", "Three.js 3D", "3D 质感"),
    ("11", "11-vertical-short.html", "竖屏短视频", "用代码做视频有多快？"),
]
LAYOUTS = ["A", "B", "C", "D"]


def safe_join(base, *parts):
    p = os.path.abspath(os.path.join(base, *parts))
    if p != base and not p.startswith(base + os.sep):
        raise ValueError("path escapes project root")
    return p


def page_url(path, **params):
    """拼页面 URL；文本参数必须编码，&、#、空格不能把 query 拆坏。"""
    if not params:
        return path
    return path + "?" + "&".join(
        "%s=%s" % (quote(str(k), safe=""), quote(str(v), safe=""))
        for k, v in params.items() if v is not None)


def run_cmd(job, argv, cwd=ROOT, on_frame=None, on_still=None):
    """跑一条命令，stdout/stderr 逐行进 job['log']，返回 exit code。

    顺手从日志里抠进度：render-segment 每 30 帧打一行
    "[frame] i/N t=... elapsed=...s"，出静帧每张打一行 "[still] ..."，
    回调把进度写进 job['progress']，页面里的进度条就靠它。"""
    job["log"].append("$ " + " ".join(argv))
    proc = subprocess.Popen(argv, cwd=cwd, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in proc.stdout:
        line = line.rstrip("\n")
        if not line:
            continue
        job["log"].append(line)
        m = re.match(r"\[frame\] (\d+)/(\d+)", line)
        if m and on_frame:
            on_frame(int(m.group(1)), int(m.group(2)))
        if line.startswith("[still] ") and on_still:
            on_still()
    proc.wait()
    return proc.returncode


def set_progress(job, done, total, label=""):
    job["progress"] = {"done": int(done), "total": int(total),
                       "label": label}


def render_segment(job, page, out, duration, fps=30, on_frame=None):
    argv = ["node", "tools/render-segment.mjs", "--page", page,
            "--out", out, "--duration", str(duration), "--fps", str(fps)]
    return run_cmd(job, argv, on_frame=on_frame)


def render_card(job, line, keyword, index, layout, theme, out, on_frame=None, font="default"):
    page = page_url("big-card.html", layout=layout, line=line,
                    keyword=keyword, index=index, theme=theme, font=font)
    return render_segment(job, page, out, 1, on_frame=on_frame)


def concat_videos(job, files, out, audio=None):
    # ffmpeg concat demuxer 的 file 行：路径里的反斜杠是转义符，单引号会
    # 断行。Windows 上 abspath 是 C:\...，必须先转成正斜杠、再转义单引号，
    # 否则拼接在 Windows 原生运行时失败（macOS/Linux 上本来就是正斜杠，
    # 转了也没影响）。
    lst = os.path.join(os.path.dirname(out) or OUT, "segments.txt")
    with open(lst, "w") as f:
        for fp in files:
            p = os.path.abspath(fp).replace("\\", "/").replace("'", "'\\''")
            f.write("file '%s'\n" % p)
    tmp = os.path.join(OUT, "concat-tmp.mp4")
    rc = run_cmd(job, ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                       "-f", "concat", "-safe", "0", "-i", lst,
                       "-c", "copy", tmp])
    if rc != 0:
        return rc
    if audio and os.path.exists(audio):
        rc = run_cmd(job, ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                           "-i", tmp, "-i", audio, "-c:v", "copy",
                           "-c:a", "aac", "-b:a", "192k", "-shortest", out])
    else:
        # shutil.move 而不是 os.replace：out 万一在另一个分区/挂载点
        #（比如 Windows 上项目在 C:、输出指到 D:），os.replace 会报
        # Invalid cross-device link，shutil.move 会自动退化成复制。
        shutil.move(tmp, out)
        rc = 0
    if os.path.exists(tmp) and rc == 0 and audio:
        os.remove(tmp)
    return rc


def do_stills(job, params):
    page = params.get("page", "styles/01-flat-science.html?theme=coral-noir")
    stills = params.get("stills", [0.2, 0.8, 1.4, 2.0, 2.6])
    outdir = project_dirs(params.get("project_id"))[0]
    os.makedirs(outdir, exist_ok=True)
    total = len(stills)
    done = {"n": 0}

    def _still():
        done["n"] += 1
        set_progress(job, done["n"], total, "出静帧 %d/%d" % (done["n"], total))

    set_progress(job, 0, total, "出静帧 0/%d" % total)
    rc = run_cmd(job, ["node", "tools/render-segment.mjs", "--page", page,
                       "--still", ",".join(str(t) for t in stills),
                       "--outdir", outdir], on_still=_still)
    if rc != 0:
        raise RuntimeError("render-segment stills failed, exit %d" % rc)
    files = sorted(f for f in os.listdir(outdir) if f.endswith(".jpg"))
    job["result"] = {"stills": [os.path.relpath(os.path.join(outdir, f), ROOT)
                                for f in files]}


def do_render(job, params):
    page = params.get("page", "styles/01-flat-science.html?theme=coral-noir")
    _stills, segdir, _film, _audio = project_dirs(params.get("project_id"))
    out = safe_join(segdir, params.get("out", "01.mp4"))
    duration = float(params.get("duration", 3))
    fps = int(params.get("fps", 30))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    total = max(1, round(duration * fps))
    set_progress(job, 0, total, "渲染 0/%d 帧" % total)
    rc = render_segment(job, page, out, duration, fps,
                        on_frame=lambda i, nn: set_progress(
                            job, i, total, "渲染 %d/%d 帧" % (i, total)))
    if rc != 0:
        raise RuntimeError("render failed, exit %d" % rc)
    job["result"] = {"video": os.path.relpath(out, ROOT)}


def do_seg_film(job, params):
    """本段成片：1 秒大字卡 + 当前风格 segLen 秒。"""
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    style = params.get("style", {})
    n = style.get("n", "01")
    name = style.get("name", "扁平科普")
    title = style.get("title", "为什么会有四季？")
    _stills, segdir, filmdir, _audio = project_dirs(params.get("project_id"))
    os.makedirs(segdir, exist_ok=True)
    card = os.path.join(segdir, "%s-card.mp4" % n)
    seg = os.path.join(segdir, "%s.mp4" % n)
    seg_len = float(params.get("segLen", 3))
    seg_frames = max(1, round(seg_len * 30))
    total = 30 + seg_frames  # 大字卡 30 帧 + 风格段
    # 本段的卡用大字卡面板里填的字（没填就回落到风格自带的名字/标题）
    card_cfg = params.get("card") or {}
    line = card_cfg.get("line") or name
    keyword = card_cfg.get("keyword") or title
    layout = card_cfg.get("layout") or LAYOUTS[(int(n) - 1) % 4]
    index = card_cfg.get("index") or n
    rc = render_card(job, line, keyword, index, layout, theme, card,
                     on_frame=lambda i, nn: set_progress(job, i, total, "大字卡 %d/30 帧" % i), font=font)
    if rc != 0:
        raise RuntimeError("card render failed, exit %d" % rc)
    page = "styles/%s?theme=%s&font=%s" % (style.get("file", "01-flat-science.html"), theme, font)
    rc = render_segment(job, page, seg, seg_len,
                        on_frame=lambda i, nn: set_progress(job, 30 + i, total, "风格段 %d/%d 帧" % (i, seg_frames)))
    if rc != 0:
        raise RuntimeError("segment render failed, exit %d" % rc)
    set_progress(job, total, total, "拼接中…")
    out = safe_join(segdir, "film-%s.mp4" % n)
    rc = concat_videos(job, [card, seg], out)
    if rc != 0:
        raise RuntimeError("concat failed, exit %d" % rc)
    job["result"] = {"video": os.path.relpath(out, ROOT)}


MUSIC_KEYS = ("Am", "C", "Dm", "Em", "G", "F")
MUSIC_MOODS = ("light", "steady", "energetic")
DEFAULT_MUSIC = {"bpm": 120, "key": "Am", "mood": "light"}


def normalize_music(raw):
    """校验配乐参数：BPM 夹到 80-140，调性/风格不在列表里就回默认。"""
    raw = raw if isinstance(raw, dict) else {}
    try:
        bpm = int(float(raw.get("bpm", DEFAULT_MUSIC["bpm"])))
    except (TypeError, ValueError):
        bpm = DEFAULT_MUSIC["bpm"]
    bpm = min(140, max(80, bpm))
    key = raw.get("key") or DEFAULT_MUSIC["key"]
    mood = raw.get("mood") or DEFAULT_MUSIC["mood"]
    return {"bpm": bpm, "key": key if key in MUSIC_KEYS else DEFAULT_MUSIC["key"],
            "mood": mood if mood in MUSIC_MOODS else DEFAULT_MUSIC["mood"]}


def build_film_music(job, total, seg_len, seg_count, out_wav, seg_durations=None, music=None):
    """整片配乐：先试完整编曲，失败回落到纯鼓点，再失败就无声（只记日志）。
    返回 wav 路径，或 None。文本展示片每段时长不同，走 seg_durations。
    配乐参数（速度/调性/风格）走 --bpm/--key/--mood，总长仍按段落时长对齐。"""
    m = normalize_music(music)
    extra = []
    if seg_durations:
        extra = ["--seg-durations", ",".join(str(x) for x in seg_durations)]
    extra += ["--bpm", str(m["bpm"]), "--key", m["key"], "--mood", m["mood"]]
    job["log"].append("[music] %d BPM · %s · %s" % (m["bpm"], m["key"], m["mood"]))
    for args, label in (
        (["--full", "--duration", str(total), "--seg-len", str(seg_len),
          "--seg-count", str(seg_count)] + extra, "完整编曲"),
        (["--full", "--drums-only", "--duration", str(total),
          "--seg-len", str(seg_len), "--seg-count", str(seg_count)] + extra, "纯鼓点回退"),
    ):
        rc = run_cmd(job, [sys.executable, "tools/synth_audio.py",
                           "--out", out_wav] + args)
        if rc == 0 and os.path.exists(out_wav) and os.path.getsize(out_wav) > 0:
            job["log"].append("[music] %s OK: %s" % (label, out_wav))
            return out_wav
        job["log"].append("[music] %s 失败，尝试下一档" % label)
    job["log"].append("[music] 配乐失败，成片无声")
    return None


def do_film(job, params):
    """整片：开场 8s + segCount 轮大字卡 + 风格段 + “还有更多？”1s 卡
    + 闪切 2s + 结尾 6s，最后混入完整编曲。
    总长 = 8 + segCount × (1 + segLen) + 1 + 2 + 6 秒；默认 61 秒。"""
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    seg_len = float(params.get("segLen", 3))
    seg_count = max(1, min(len(STYLES), int(params.get("segCount", len(STYLES)))))
    seg_frames = max(1, round(seg_len * 30))
    round_len = 30 + seg_frames
    _stills, segdir, filmdir, _audio = project_dirs(params.get("project_id"))
    os.makedirs(segdir, exist_ok=True)
    os.makedirs(filmdir, exist_ok=True)
    # 结构：开场 8s + N 轮（1s 卡 + segLen 秒风格）+ “还有更多？”1s 卡
    #        + 闪切 2s + 结尾 6s
    OPENING, MORE, FLASH, ENDING = 8, 1, 2, 6
    total_secs = OPENING + seg_count * (1 + seg_len) + MORE + FLASH + ENDING
    total = round(total_secs * 30)
    files = []
    done = {"n": 0}

    def _frame(i, _n, base, label):
        set_progress(job, base + i, total, label)

    # 开场 8s
    opening = os.path.join(segdir, "00-opening.mp4")
    job["log"].append("[film] opening 8s")
    rc = render_segment(job, "pages/00-opening.html?theme=%s&font=%s" % (theme, font),
                        opening, OPENING,
                        on_frame=lambda i, nn: _frame(i, nn, 0, "开场 %d/240 帧" % i))
    if rc != 0:
        raise RuntimeError("opening failed, exit %d" % rc)
    files.append(opening)
    base = OPENING * 30
    for idx, (n, fn, name, title) in enumerate(STYLES[:seg_count], 1):
        card = os.path.join(segdir, "%s-card.mp4" % n)
        seg = os.path.join(segdir, "%s.mp4" % n)
        job["log"].append("[film] %s %s — card" % (n, name))
        rc = render_card(job, name, title, n, LAYOUTS[(int(n) - 1) % 4], theme, card,
                         on_frame=lambda i, nn, b=base, nm=name, r=idx: _frame(i, nn, b, "第 %d/%d 轮 · %s 卡" % (r, seg_count, nm)), font=font)
        if rc != 0:
            raise RuntimeError("card %s failed, exit %d" % (n, rc))
        job["log"].append("[film] %s %s — segment" % (n, name))
        rc = render_segment(job, "styles/%s?theme=%s&font=%s" % (fn, theme, font), seg, seg_len,
                            on_frame=lambda i, nn, b=base + 30, nm=name, r=idx: _frame(i, nn, b, "第 %d/%d 轮 · %s" % (r, seg_count, nm)))
        if rc != 0:
            raise RuntimeError("segment %s failed, exit %d" % (n, rc))
        files += [card, seg]
        base += round_len
    # “还有更多？”1s 卡
    more = os.path.join(segdir, "12-more-card.mp4")
    job["log"].append("[film] more card 1s")
    rc = render_card(job, "还有", "更多？", "12", "C", theme, more,
                     on_frame=lambda i, nn: _frame(i, nn, base, "闪切卡 %d/30 帧" % i), font=font)
    if rc != 0:
        raise RuntimeError("more card failed, exit %d" % rc)
    files.append(more)
    base += 30
    # 闪切 2s
    flash = os.path.join(segdir, "13-flash.mp4")
    job["log"].append("[film] flash 2s")
    rc = render_segment(job, "pages/13-flash.html?theme=%s&font=%s" % (theme, font), flash, FLASH,
                        on_frame=lambda i, nn: _frame(i, nn, base, "闪切 %d/60 帧" % i))
    if rc != 0:
        raise RuntimeError("flash failed, exit %d" % rc)
    files.append(flash)
    base += FLASH * 30
    # 结尾 6s
    ending = os.path.join(segdir, "14-ending.mp4")
    job["log"].append("[film] ending 6s")
    rc = render_segment(job, "pages/14-ending.html?theme=%s&font=%s" % (theme, font), ending, ENDING,
                        on_frame=lambda i, nn: _frame(i, nn, base, "结尾 %d/180 帧" % i))
    if rc != 0:
        raise RuntimeError("ending failed, exit %d" % rc)
    files.append(ending)
    # 完整编曲（失败回落纯鼓点，再失败无声）
    music = build_film_music(job, total_secs, seg_len, seg_count,
                             os.path.join(filmdir, "music.wav"),
                             music=params.get("music"))
    set_progress(job, total, total, "拼接中…")
    out = safe_join(filmdir, "film.mp4")
    rc = concat_videos(job, files, out, audio=music)
    if rc != 0:
        raise RuntimeError("concat failed, exit %d" % rc)
    job["result"] = {"video": os.path.relpath(out, ROOT),
                     **({} if music else {"warning": "配乐生成失败，成片无声；看日志里 [music] 的报错"})}



def normalize_text_rounds(raw_rounds):
    """校验前端从文本拆出的展示片轮次。服务端不盲信时长、风格和文本长度。"""
    if not isinstance(raw_rounds, list) or not raw_rounds:
        raise ValueError("文本为空：先输入一段文字，再生成展示片")
    if len(raw_rounds) > 60:
        raise ValueError("文本拆出了 %d 段，最多先做 60 段，请拆成两个项目" % len(raw_rounds))
    style_files = {fn for _n, fn, _name, _title in STYLES}
    rounds = []
    for i, raw in enumerate(raw_rounds, 1):
        if not isinstance(raw, dict):
            raise ValueError("第 %d 段格式不对" % i)
        text = re.sub(r"\s+", " ", str(raw.get("text") or "")).strip()
        if not text:
            raise ValueError("第 %d 段是空的" % i)
        fn = os.path.basename(str(raw.get("file") or ""))
        if fn not in style_files:
            fn = STYLES[(i - 1) % len(STYLES)][1]
        dur = float(raw.get("dur") or 3)
        dur = max(3.0, min(6.0, round(dur * 2) / 2))
        rounds.append({
            "text": text[:240],
            "line": (str(raw.get("line") or "第 %d 段" % i).strip()[:12] or "第 %d 段" % i),
            "keyword": (str(raw.get("keyword") or raw.get("line") or "文本展示").strip()[:8] or "文本展示"),
            "visual": normalize_visual(raw.get("visual")),
            "file": fn,
            "dur": dur,
        })
    return rounds


def normalize_visual(raw):
    if not isinstance(raw, dict):
        return {}
    nodes = []
    for node in (raw.get("nodes") or [])[:5]:
        if not isinstance(node, dict):
            continue
        icon = str(node.get("icon") or "generic")
        if icon not in {"chat", "database", "search", "chip", "answer", "generic"}:
            icon = "generic"
        label = str(node.get("label") or "").strip()[:10]
        if label:
            checked = {"icon": icon, "label": label,
                       "sub": str(node.get("sub") or "").strip()[:12]}
            try:
                if node.get("at") is not None:
                    checked["at"] = max(0.0, min(60.0, float(node["at"])))
                if node.get("value") is not None:
                    checked["value"] = float(node["value"])
            except (TypeError, ValueError):
                pass
            nodes.append(checked)
    if not nodes:
        return {}
    layout = str(raw.get("layout") or "flow")
    if layout not in {"flow", "compare", "hub", "timeline", "stack", "bars"}:
        layout = "flow"
    edges = []
    for edge in (raw.get("edges") or [])[:12]:
        if not isinstance(edge, dict):
            continue
        try:
            frm, to = int(edge.get("from")), int(edge.get("to"))
        except (TypeError, ValueError):
            continue
        if 0 <= frm < len(nodes) and 0 <= to < len(nodes) and frm != to:
            edges.append({"from": frm, "to": to,
                          "label": str(edge.get("label") or "").strip()[:12]})
    return {"kind": str(raw.get("kind") or "generic")[:24],
            "layout": layout,
            "title": str(raw.get("title") or "").strip()[:16],
            "keyword": str(raw.get("keyword") or "").strip()[:12],
            "nodes": nodes, "edges": edges}




def _ssl_context():
    """macOS 上 python.org 的 Python 常缺 CA 证书，默认上下文验不过 Google。
    依次找 certifi、系统证书包、Homebrew OpenSSL 证书包。"""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        pass
    for cafile in ("/etc/ssl/cert.pem",
                   "/opt/homebrew/etc/openssl@3/cert.pem",
                   "/usr/local/etc/openssl@3/cert.pem",
                   "/opt/homebrew/etc/ca-certificates/cert.pem"):
        if os.path.isfile(cafile):
            return ssl.create_default_context(cafile=cafile)
    return ssl.create_default_context()

PLANNER_CONFIG_FILE = os.path.join(ROOT, "planner-config.json")


def load_planner_file():
    """读界面保存的分镜配置（planner-config.json）。Key 只存在这一个文件里，
    绝不写进日志、绝不随接口返回（GET 只返回 has_key）。"""
    try:
        with open(PLANNER_CONFIG_FILE) as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _normalize_provider(raw):
    """把早期版本写进 planner-config.json 的旧值归一化到现在的
    三选一：gemini-key / adc / openai。旧版存的是 "gemini"（没有
    "-key" 后缀），不归一化的话 _planner_config() 会认不出、
    静默回落到环境变量，界面也找不到对应的单选框，看起来就像
    “保存完重开又切回默认”。未知值返回 ""。"""
    p = str(raw or "").strip().lower()
    if p in {"gemini", "gemini-key", "gemini_api_key", "gemini-api-key"}:
        return "gemini-key"
    if p in {"adc", "google_adc", "vertex", "google-adc"}:
        return "adc"
    if p in {"openai", "openai-compatible", "openai_compatible"}:
        return "openai"
    return ""


def save_planner_file(data):
    # 原子写：先写临时文件再 replace，避免 ThreadingHTTPServer 下
    # 另一个线程在截断写盘的瞬间读到空文件、把已保存的配置当成没配。
    tmp = PLANNER_CONFIG_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, PLANNER_CONFIG_FILE)
    try:
        os.chmod(PLANNER_CONFIG_FILE, 0o600)
    except OSError:
        pass
    return data


def mask_planner_config():
    """给界面看的配置摘要：模型名、Base URL 照常，Key 只给有没有。"""
    cfg = _planner_config()
    file_cfg = load_planner_file()
    # 已保存的配置优先：只返回前端有单选框的三个值，旧版 "gemini" 已在
    # _planner_config 里归一化，这里再兜底一次，绝不返回界面不认的值。
    provider = _normalize_provider(file_cfg.get("provider")) if file_cfg else ""
    if not provider:
        provider = "openai" if cfg["provider"] == "openai" else "gemini-key"
    return {
        "provider": provider,
        "source": cfg["source"],
        "configured": cfg["configured"],
        "error": cfg.get("error"),
        "gemini_model": cfg["model"] if cfg["provider"] == "gemini" else (file_cfg.get("gemini_model") or "gemini-4-hydrogen"),
        "gemini_api_key_set": bool(cfg.get("api_key")),
        "openai_model": cfg["model"] if cfg["provider"] == "openai" else (file_cfg.get("openai_model") or ""),
        "openai_base_url": cfg.get("openai_base_url") or file_cfg.get("openai_base_url") or "https://api.openai.com/v1",
        "openai_api_key_set": bool(cfg.get("openai_api_key")),
    }


def _adc_path():
    return os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip() or os.path.expanduser(
        "~/.config/gcloud/application_default_credentials.json")


# ---------- Fish Audio 配音 ----------
# 助手脚本（可选，FISH_TTS_HELPER 环境变量可指定自己的脚本路径）走本地已登记的 Fish 连接；没有那个脚本时，
# 改走 fish-config.json / FISH_API_KEY 里贴的 Fish Key 直连。
# Key 是全局的（fish-config.json，只存 Key）；音色是按项目的
# （project.json 的 fishVoiceId，默认 18 技术教程男声）。
FISH_CONFIG_FILE = os.path.join(ROOT, "fish-config.json")
FISH_HELPER = os.environ.get(
    "FISH_TTS_HELPER",
    os.path.join(ROOT, "tools", "fish_tts_timestamps.py"))
FISH_ENDPOINT = "https://api.fish.audio/v1/tts/stream/with-timestamp"
DEFAULT_FISH_VOICE = "2384964f6e6e4ea2a23b6c66a285c15f"  # 18 技术教程男声（默认频道音色）
FISH_MODELS = {"draft": "s3-pro-free", "publish": "s3-pro"}
FISH_MAX_CHARS = 10000


def load_fish_file():
    """读界面保存的配音配置（fish-config.json）。Key 只存在这一个文件里，
    绝不写进日志、绝不随接口返回（GET 只返回 has_key）。"""
    try:
        with open(FISH_CONFIG_FILE) as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_fish_file(data):
    with open(FISH_CONFIG_FILE, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    try:
        os.chmod(FISH_CONFIG_FILE, 0o600)
    except OSError:
        pass
    return data


def _fish_config():
    """配音配置（2026-12-06 改：Key 是全局的，音色是按项目的）。
    Key 优先级：fish-config.json > 环境变量。fish-config.json 里只存
    fish_api_key，不再存音色；音色存在各项目 project.json 的 fishVoiceId
    里（默认 18 技术教程男声），调用方通过 fish-tts 的 reference_id
    参数传进来；没传时才用 FISH_REFERENCE_ID 环境变量 / 默认音色兜底。
    Key 有两条路：① 本机配了 Fish Key（直连 API）；
    ② 没配 Key 但助手脚本在（走本地已登记的 Fish 连接）。
    两条都没有时 configured=False，调用方直接报人话错，不静默失败。"""
    file_cfg = load_fish_file()
    key = str(file_cfg.get("fish_api_key") or "").strip()
    if not key:
        key = os.environ.get("FISH_API_KEY", "").strip()
    reference_id = (os.environ.get("FISH_REFERENCE_ID", "").strip()
                    or DEFAULT_FISH_VOICE)
    helper = os.path.isfile(FISH_HELPER)
    if key:
        source = "ui" if file_cfg.get("fish_api_key") else "env"
    elif helper:
        source = "helper"
    else:
        source = "none"
    configured = bool(key) or helper
    return {"reference_id": reference_id, "api_key": key, "source": source,
            "helper": FISH_HELPER if helper else None, "configured": configured,
            "error": None if configured else
            "还没配 Fish 配音：去顶栏「模型设置」→「Fish Audio」里粘贴 Fish API Key 再保存；"
            "本机还需要配好 Fish 助手脚本或同样贴 Key。"}


def mask_fish_config():
    """给界面看的配音配置摘要：Key 只给有没有。音色是按项目的，不在这里
    返回各项目的音色；reference_id 只表示全局兜底的默认音色。"""
    cfg = _fish_config()
    return {"reference_id": DEFAULT_FISH_VOICE,
            "default_reference_id": DEFAULT_FISH_VOICE,
            "has_key": bool(cfg["api_key"]),
            "source": cfg["source"],
            "configured": cfg["configured"],
            "helper_available": bool(cfg["helper"]),
            "error": cfg.get("error")}


def classify_fish_error_text(msg):
    """把助手脚本 / Fish 的报错翻译成人话。不猜 Key 内容、不把 Key 写进原因。
    匹配不上就返回 None，调用方原样截断展示。"""
    if not msg:
        return None
    low = msg.lower()
    if ("401" in msg or "403" in msg or "api key not valid" in low
            or "invalid api key" in low or "unauthenticated" in low):
        return ("Fish 拒绝了这次调用：Key 无效或没权限（401/403）。"
                "检查「模型设置」里的 Fish Key 是不是粘贴完整、有没有多出空格，"
                "Key 有没有过期或被吊销。")
    if "429" in msg or "rate limit" in low or "too many requests" in low:
        return "Fish 限流了（429）：这次没生成任何配音，等几分钟再试一次。"
    if "timeout" in low or "timed out" in low:
        return "Fish 配音超时：网络慢或文本太长，这次没生成任何配音；缩短文本再试一次。"
    if ("urlerror" in low or "connection" in low or "dns" in low
            or "network" in low or "ssl" in low or "name or service not known" in low):
        return "连不上 Fish Audio：网络不通或域名解析失败，这次没生成任何配音。"
    if "dynamiccredentialerror" in low or "authd" in low or "surrogate" in low:
        return ("本地已登记的 Fish 连接没接通（凭证服务异常）：先确认本地 Fish 连接还在，"
                "再试一次；也可以改贴自己的 Fish Key。")
    if "no audio" in low:
        return "Fish 返回了响应但没有音频：文本可能全是标点或服务没出声，换一段带实词的文本再试。"
    if "no timestamp" in low or "no segments" in low:
        return "Fish 出了音频但没有逐字时间戳：这次配音没法当主时钟用，换一段文本再试一次。"
    return None


def _fish_sse_events(resp):
    """读 SSE 流，只收 data: 行里的 JSON（和助手脚本同一套解析规则）。"""
    events = []
    buf = []

    def flush():
        if not buf:
            return
        payload = "\n".join(buf).strip()
        buf.clear()
        if not payload or payload == "[DONE]":
            return
        try:
            parsed = json.loads(payload)
        except json.JSONDecodeError:
            return
        if isinstance(parsed, dict):
            events.append(parsed)

    for raw in resp:
        line = raw.decode("utf-8", "replace").rstrip("\r\n")
        if line == "":
            flush()
        elif line.startswith("data:"):
            buf.append(line[5:].lstrip())
        elif line.startswith("{"):
            buf.append(line)
            flush()
    flush()
    return events


def _fish_merge_events(events):
    """把 SSE 事件拼成音频 + 逐字时间戳：每个 chunk 取最新的 alignment 快照，
    段时间加上 chunk_audio_offset_sec（和助手脚本同一套合并规则）。"""
    import base64
    audio = bytearray()
    snapshots = {}
    for event in events:
        encoded = event.get("audio_base64")
        if encoded:
            try:
                audio.extend(base64.b64decode(encoded))
            except Exception:
                pass
        alignment = event.get("alignment")
        if not isinstance(alignment, dict):
            continue
        try:
            chunk_seq = int(event.get("chunk_seq", 0))
        except (TypeError, ValueError):
            chunk_seq = 0
        try:
            offset = float(event.get("chunk_audio_offset_sec") or 0.0)
        except (TypeError, ValueError):
            offset = 0.0
        snapshots[chunk_seq] = {"offset": offset, "alignment": alignment}
    segments = []
    api_duration = None
    chunk_summaries = []
    for chunk_seq in sorted(snapshots):
        snap = snapshots[chunk_seq]
        offset = snap["offset"]
        alignment = snap["alignment"]
        chunk_segments = []
        for segment in alignment.get("segments") or []:
            if not isinstance(segment, dict):
                continue
            try:
                start = float(segment["start"]) + offset
                end = float(segment["end"]) + offset
            except (KeyError, TypeError, ValueError):
                continue
            item = {"text": str(segment.get("text", "")), "start": start, "end": end}
            chunk_segments.append(item)
            segments.append(item)
        raw_duration = alignment.get("audio_duration")
        try:
            chunk_duration = float(raw_duration) if raw_duration is not None else None
        except (TypeError, ValueError):
            chunk_duration = None
        if chunk_duration is not None:
            cand = offset + chunk_duration
            api_duration = cand if api_duration is None else max(api_duration, cand)
        chunk_summaries.append({
            "chunk_seq": chunk_seq, "chunk_audio_offset_sec": offset,
            "audio_duration": chunk_duration, "segments": len(chunk_segments),
            "last_segment_end": max((s["end"] for s in chunk_segments), default=None)})
    if snapshots:
        last = snapshots[max(snapshots)]["alignment"]
        if last.get("audio_duration") is None and not (last.get("segments") or []):
            api_duration = None
    return bytes(audio), segments, api_duration, chunk_summaries


def _fish_build_report(text, segments, api_duration, *, purpose, model,
                       reference_id, event_count, audio_bytes, chunks,
                       http_status=200):
    """report.json 的字段和助手脚本一致，校验只认这一套。"""
    starts = [float(s["start"]) for s in segments]
    ends = [float(s["end"]) for s in segments]
    gaps = [segments[i + 1]["start"] - segments[i]["end"]
            for i in range(len(segments) - 1)]
    return {
        "input_chars": len(text),
        "input_utf8_bytes": len(text.encode("utf-8")),
        "purpose": purpose, "model": model, "reference_id": reference_id,
        "sse_events": event_count, "chunks": chunks, "audio_bytes": audio_bytes,
        "segments": len(segments), "api_duration": api_duration,
        "duration_reported": api_duration,
        "last_segment_end": max(ends) if ends else None,
        "monotonic_starts": starts == sorted(starts),
        "monotonic_ends": ends == sorted(ends),
        "negative_or_zero_segments": sum(1 for s in segments if s["end"] <= s["start"]),
        "gaps_over_1s": sum(1 for g in gaps if g > 1.0),
        "max_gap_s": max(gaps) if gaps else None,
        "http_status": http_status,
    }


def _fish_tts_direct(job, text, reference_id, purpose, out_dir, api_key):
    """Mac 路径：Fish Key 直连 API。Key 只出现在内存里的请求头，
    不写日志、不进 argv、不落盘。"""
    model = FISH_MODELS[purpose]
    body = json.dumps({"text": text, "reference_id": reference_id, "format": "mp3"},
                      ensure_ascii=False).encode("utf-8")
    req = urlrequest.Request(FISH_ENDPOINT, data=body, method="POST",
                             headers={"Content-Type": "application/json",
                                      "Accept": "text/event-stream",
                                      "model": model,
                                      "Authorization": "Bearer " + api_key})
    job["log"].append("[fish] 直连 api.fish.audio · %s · %d 字" % (model, len(text)))
    try:
        with urlrequest.urlopen(req, timeout=600, context=_ssl_context()) as resp:
            status = resp.status
            events = _fish_sse_events(resp)
    except HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")[:300]
        human = classify_fish_error_text("HTTP %s %s" % (e.code, detail))
        raise ValueError(human or "Fish Audio HTTP %s：%s" % (e.code, detail))
    except TimeoutError:
        raise ValueError("Fish 配音 600 秒没回应：网络慢或文本太长，缩短文本再试一次。")
    except URLError as e:
        raise ValueError("连不上 Fish Audio：%s" % e)
    audio, segments, api_duration, chunks = _fish_merge_events(events)
    if not audio:
        raise ValueError("Fish 返回了 %d 个事件但没有音频：文本可能全是标点或服务没出声，"
                         "换一段带实词的文本再试。" % len(events))
    report = _fish_build_report(text, segments, api_duration, purpose=purpose,
                                model=model, reference_id=reference_id,
                                event_count=len(events), audio_bytes=len(audio),
                                chunks=chunks, http_status=status)
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "narration.mp3"), "wb") as f:
        f.write(audio)
    with open(os.path.join(out_dir, "timestamps.json"), "w") as f:
        json.dump({"duration": api_duration, "segments": segments},
                  f, ensure_ascii=False, indent=2)
    with open(os.path.join(out_dir, "report.json"), "w") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return report


def _fish_test():
    """Fish 配音连接测试：只做一次很短的试配音（4 个字，免费 s3-pro-free），
    验证 Fish 配音能不能接通；音频只放内存 / 临时目录，不保存、不记日志。
    Key 只出现在内存里的请求头里，不写日志、不进报错、不随接口返回。"""
    cfg = _fish_config()
    if not cfg["configured"]:
        raise ValueError(cfg.get("error") or
                         "还没配 Fish 配音：去顶栏「模型设置」→「Fish Audio」里粘贴 Fish API Key 再保存。")
    text = "测试连接"
    model = FISH_MODELS["draft"]
    reference_id = cfg["reference_id"]
    if cfg["api_key"]:
        # 直连：和 _fish_tts_direct 同一套请求，只是不落盘
        body = json.dumps({"text": text, "reference_id": reference_id, "format": "mp3"},
                          ensure_ascii=False).encode("utf-8")
        req = urlrequest.Request(FISH_ENDPOINT, data=body, method="POST",
                                 headers={"Content-Type": "application/json",
                                          "Accept": "text/event-stream",
                                          "model": model,
                                          "Authorization": "Bearer " + cfg["api_key"]})
        try:
            with urlrequest.urlopen(req, timeout=60, context=_ssl_context()) as resp:
                events = _fish_sse_events(resp)
        except HTTPError as e:
            detail = e.read().decode("utf-8", "ignore")[:300]
            human = classify_fish_error_text("HTTP %s %s" % (e.code, detail))
            raise ValueError(human or "Fish 配音测试失败：Fish Audio HTTP %s" % e.code)
        except TimeoutError:
            raise ValueError("Fish 配音测试超时：60 秒没回应，网络慢或 Fish 忙，稍后再试一次。")
        except URLError as e:
            raise ValueError("连不上 Fish Audio：%s" % e)
        audio, segments, api_duration, _chunks = _fish_merge_events(events)
        if not audio:
            raise ValueError("Fish 返回了响应但没有音频：这次测试没法确认配音能接通，稍后再试一次。")
        return {"ok": True, "source": "key", "model": model,
                "reference_id": reference_id,
                "segments": len(segments), "audio_bytes": len(audio),
                "duration": api_duration}
    # 没配 Key 但助手脚本在：走本地已登记的 Fish 连接，输出进临时目录，测完就删
    import shutil
    import tempfile
    helper = cfg["helper"]
    tmp = tempfile.mkdtemp(prefix="fish-test-", dir=WORK)
    fd, text_path = tempfile.mkstemp(prefix="fish-test-text-", suffix=".txt", dir=WORK)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        argv = [sys.executable, helper, "--text-file", text_path,
                "--reference-id", reference_id, "--purpose", "draft",
                "--timeout", "100", "--out-dir", tmp]
        try:
            proc = subprocess.run(argv, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except subprocess.TimeoutExpired:
            raise ValueError("Fish 配音测试超时：120 秒没回应，网络慢或 Fish 忙，稍后再试一次。")
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "").strip()
            human = classify_fish_error_text(err)
            raise ValueError(human or "Fish 配音测试失败：%s" % err[:300])
        try:
            report = json.load(open(os.path.join(tmp, "report.json")))
        except (OSError, json.JSONDecodeError):
            raise ValueError("Fish 配音跑完了，但没返回可用的结果，这次测试没法确认接通，稍后再试一次。")
        if not report.get("audio_bytes"):
            raise ValueError("Fish 返回了响应但没有音频：这次测试没法确认配音能接通，稍后再试一次。")
        return {"ok": True, "source": "helper", "model": model,
                "reference_id": reference_id,
                "segments": report.get("segments"), "audio_bytes": report.get("audio_bytes"),
                "duration": report.get("api_duration")}
    finally:
        try:
            os.remove(text_path)
        except OSError:
            pass
        shutil.rmtree(tmp, ignore_errors=True)


def _fish_tts_helper(job, text, reference_id, purpose, out_dir):
    """本地路径：调助手脚本，走本地已登记的 Fish 连接（由脚本换凭证，Key 不落地）。
    文本走临时文件，不进 argv；助手脚本的 stdout 只取 report.json，不记整段日志。"""
    import tempfile
    helper = _fish_config()["helper"]
    fd, text_path = tempfile.mkstemp(prefix="fish-text-", suffix=".txt", dir=WORK)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        argv = [sys.executable, helper, "--text-file", text_path,
                "--reference-id", reference_id, "--purpose", purpose,
                "--out-dir", out_dir]
        job["log"].append("[fish] 助手脚本 · %s · %d 字" % (FISH_MODELS[purpose], len(text)))
        proc = subprocess.run(argv, cwd=ROOT, capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        raise ValueError("Fish 配音 600 秒没回应：网络慢或文本太长，缩短文本再试一次。")
    finally:
        try:
            os.remove(text_path)
        except OSError:
            pass
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()
        human = classify_fish_error_text(err)
        raise ValueError(human or "Fish 配音失败：%s" % err[:300])
    try:
        return json.load(open(os.path.join(out_dir, "report.json")))
    except (OSError, json.JSONDecodeError) as e:
        raise ValueError("Fish 配音跑完了，但 report.json 读不出来：%s" % e)


def _validate_fish_output(job, out_dir):
    """校验 report.json + timestamps.json + ffprobe：段数、单调性、时长。
    零时长片段是 Fish 的已知毛病（2026-12-05 验证的 740 段长音频里就有 1 段），
    直接从 timestamps.json 里去掉，不让它坏了整段配音；去不掉、剩不下才报错。
    任何一项不对都直接报错，不静默用。返回 (report, ffprobe 实测秒数, 可用段数)。"""
    audio_path = os.path.join(out_dir, "narration.mp3")
    ts_path = os.path.join(out_dir, "timestamps.json")
    try:
        report = json.load(open(os.path.join(out_dir, "report.json")))
    except (OSError, json.JSONDecodeError) as e:
        raise ValueError("配音校验失败：report.json 读不出来（%s），这次配音不能用。" % e)
    if not os.path.isfile(audio_path) or os.path.getsize(audio_path) == 0:
        raise ValueError("配音校验失败：没生成音频文件，这次配音不能用。")
    try:
        ts_data = json.load(open(ts_path))
        segments = ts_data.get("segments") or []
    except (OSError, json.JSONDecodeError) as e:
        raise ValueError("配音校验失败：timestamps.json 读不出来（%s），这次配音不能用。" % e)
    # 零时长 / 负时长片段直接去掉（Fish 偶发，不值得为此废掉整段配音）
    kept = [s for s in segments
            if isinstance(s, dict) and float(s.get("end", 0)) > float(s.get("start", 0))]
    dropped = len(segments) - len(kept)
    if dropped:
        with open(ts_path, "w") as f:
            json.dump({"duration": ts_data.get("duration"), "segments": kept},
                      f, ensure_ascii=False, indent=2)
        job["log"].append("[fish] 去掉 %d 段零时长片段，剩 %d 段可用"
                          % (dropped, len(kept)))
    problems = []
    if not kept:
        problems.append("没有可用的逐字时间戳（0 段）")
    starts = [float(s["start"]) for s in kept]
    ends = [float(s["end"]) for s in kept]
    if kept and (starts != sorted(starts) or ends != sorted(ends)):
        problems.append("时间戳不是单调递增的")
    if report.get("api_duration") is None and report.get("last_segment_end") is None:
        problems.append("API 没给总时长，尾巴可能没对上时间")
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", audio_path], capture_output=True, text=True)
    try:
        measured = float(probe.stdout.strip() or 0)
    except ValueError:
        measured = 0.0
    if measured <= 0:
        problems.append("ffprobe 读不到音频时长")
    ref = (max(ends) if ends else 0) or report.get("last_segment_end") or report.get("api_duration") or 0
    if measured > 0 and ref > 0 and abs(measured - ref) > 2.0:
        problems.append("音频实测 %.1f 秒，但时间戳只到 %.1f 秒，尾巴可能没对上"
                        % (measured, ref))
    if problems:
        raise ValueError("配音校验没过，这次配音不能用：%s。再试一次，换一段文本也行。"
                         % "；".join(problems))
    job["log"].append("[fish] 校验通过：%d 段 · 音频 %.1f 秒 · 时间戳到 %.1f 秒"
                      % (len(kept), measured, ref))
    return report, measured, len(kept)


def do_fish_tts(job, params):
    """Fish 配音：draft 走免费 s3-pro-free（试听/样片），publish 走付费 s3-pro
    （正式发布，调用即扣费——界面在调用前弹确认框）。
    生成 narration.mp3 + timestamps.json + report.json 到项目 audio/，
    校验 report.json（段数、单调性、时长）+ ffprobe 实测音频；
    失败直接报错，不静默。成功后把音频记进 project.json 的 audio，
    口播片生成时自动混入。"""
    purpose = str(params.get("purpose") or "draft").strip()
    if purpose not in FISH_MODELS:
        raise ValueError("purpose 必须是 draft（免费试听）或 publish（正式付费）")
    text = re.sub(r"[ \t]+", " ", str(params.get("text") or "")).strip()
    if not text:
        raise ValueError("配音文本是空的：先在上面写几句口播，一段话一个画面。")
    if len(text) > FISH_MAX_CHARS:
        raise ValueError("配音文本 %d 字，太长了：一次最多 %d 字，拆短再试。"
                         % (len(text), FISH_MAX_CHARS))
    cfg = _fish_config()
    if not cfg["configured"]:
        raise ValueError(cfg.get("error") or "Fish 配音还没配置。")
    # 音色优先级：本次请求带的 reference_id（界面按项目填的）>
    # 项目 project.json 的 fishVoiceId > 环境变量 > 默认音色。
    reference_id = str(params.get("reference_id") or "").strip()
    if not reference_id and params.get("project_id"):
        try:
            reference_id = str(load_project(params["project_id"]).get("fishVoiceId") or "").strip()
        except ValueError:
            pass
    reference_id = reference_id or cfg["reference_id"] or DEFAULT_FISH_VOICE
    _stills, _segs, _film, audio_dir = project_dirs(params.get("project_id"))
    os.makedirs(audio_dir, exist_ok=True)
    job["log"].append("[fish] %s · %s · %d 字 · 音色 %s"
                      % ("试听（免费）" if purpose == "draft" else "正式（付费 s3-pro）",
                         FISH_MODELS[purpose], len(text), reference_id))
    if cfg.get("api_key"):
        report = _fish_tts_direct(job, text, reference_id, purpose, audio_dir, cfg["api_key"])
    else:
        report = _fish_tts_helper(job, text, reference_id, purpose, audio_dir)
    report, measured, kept_segments = _validate_fish_output(job, audio_dir)
    audio_rel = os.path.relpath(os.path.join(audio_dir, "narration.mp3"), ROOT)
    ts_rel = os.path.relpath(os.path.join(audio_dir, "timestamps.json"), ROOT)
    pid = params.get("project_id")
    if pid:
        try:
            data = load_project(pid)
            data["audio"] = audio_rel
            data["narration"] = {"duration": round(measured, 2),
                                 "segments": kept_segments,
                                 "model": report["model"],
                                 "purpose": purpose,
                                 "reference_id": reference_id,
                                 "updated": time.strftime("%Y-%m-%d %H:%M")}
            save_project(pid, data)
        except ValueError:
            pass
    job["result"] = {"audio": audio_rel, "timestamps": ts_rel,
                     "duration": round(measured, 2), "segments": kept_segments,
                     "model": report["model"], "purpose": purpose,
                     "reference_id": reference_id}


def _planner_config():
    """分镜模型配置。优先级：界面保存的 planner-config.json > 环境变量。
    三选一：gemini-key（Gemini API Key）、adc（Google ADC / Vertex）、
    openai（OpenAI 兼容接口）。没配好时 configured=False 并给人话 error，
    调用方不要静默回落，要把这句话原样显示给用户。"""
    file_cfg = load_planner_file()
    if file_cfg:
        provider = _normalize_provider(file_cfg.get("provider"))
        if provider == "gemini-key":
            key = str(file_cfg.get("gemini_api_key") or "").strip()
            model = str(file_cfg.get("gemini_model") or "").strip() or "gemini-4-hydrogen"
            return {"provider": "gemini", "model": model, "configured": bool(key),
                    "api_key": key, "adc_path": _adc_path(), "source": "ui",
                    "error": None if key else "已选「Gemini API Key」，但 Key 还没填：去 AI Studio（https://aistudio.google.com/apikey）拿一个，粘贴到「设置」里再保存。"}
        if provider == "adc":
            has_adc = os.path.isfile(_adc_path())
            model = str(file_cfg.get("gemini_model") or "").strip() or "gemini-4-hydrogen"
            return {"provider": "gemini", "model": model, "configured": has_adc,
                    "api_key": "", "adc_path": _adc_path(), "source": "ui",
                    "error": None if has_adc else "已选「Google ADC」，但本机没找到 ADC 凭证：先在终端跑 gcloud auth application-default login，再回来点「测试分镜模型连接」。"}
        if provider == "openai":
            model = str(file_cfg.get("openai_model") or "").strip()
            return {"provider": "openai", "model": model,
                    "configured": bool(model),
                    "openai_api_key": str(file_cfg.get("openai_api_key") or "").strip(),
                    "openai_base_url": str(file_cfg.get("openai_base_url") or "").strip() or "https://api.openai.com/v1",
                    "source": "ui",
                    "error": None if model else "已选「OpenAI 兼容接口」，但模型名还没填：在「设置」里填上模型名（本地 Ollama/LM Studio 也可以）。"}
    key = os.environ.get("GEMINI_API_KEY", "").strip() or os.environ.get("GOOGLE_API_KEY", "").strip()
    adc = _adc_path(); has_adc = os.path.isfile(adc)
    provider = os.environ.get("AVT_PLANNER_PROVIDER", "").strip().lower()
    if provider not in {"gemini", "openai"}:
        provider = "gemini" if (key or has_adc) else "openai"
    if provider == "gemini":
        model = (os.environ.get("AVT_GEMINI_MODEL", "").strip()
                 or os.environ.get("GEMINI_MODEL", "").strip() or "gemini-4-hydrogen")
        return {"provider": provider, "model": model, "configured": bool(key or has_adc),
                "api_key": key, "adc_path": adc, "source": "env",
                "error": None if (key or has_adc) else "还没配置分镜模型：在「模型设置」里选一种接入方式（Gemini API Key 最简单），或设置 GEMINI_API_KEY 环境变量。"}
    model = os.environ.get("AVT_PLANNER_MODEL", "").strip()
    return {"provider": provider, "model": model, "configured": bool(model),
            "openai_api_key": os.environ.get("AVT_PLANNER_API_KEY", "").strip(),
            "openai_base_url": os.environ.get("AVT_PLANNER_BASE_URL", "https://api.openai.com/v1").strip() or "https://api.openai.com/v1",
            "source": "env",
            "error": None if model else "还没配置分镜模型：在「模型设置」里选一种接入方式，或设置 AVT_PLANNER_MODEL 环境变量。"}


def _adc_token_project(adc_path):
    token = os.environ.get("GOOGLE_OAUTH_ACCESS_TOKEN", "").strip()
    project = os.environ.get("GOOGLE_CLOUD_PROJECT", "").strip() or os.environ.get("GCLOUD_PROJECT", "").strip()
    if token:
        return token, project
    try:
        creds = json.load(open(adc_path))
    except (OSError, json.JSONDecodeError) as e:
        raise ValueError("读取 Google ADC 失败：%s" % e)
    project = project or creds.get("quota_project_id") or creds.get("project_id") or ""
    if creds.get("type") != "authorized_user":
        raise ValueError("当前 ADC 不是 authorized_user；请重新 gcloud auth application-default login，或设置 GEMINI_API_KEY")
    from urllib.parse import urlencode
    form = urlencode({"client_id": creds.get("client_id", ""), "client_secret": creds.get("client_secret", ""),
                      "refresh_token": creds.get("refresh_token", ""), "grant_type": "refresh_token"}).encode()
    req = urlrequest.Request("https://oauth2.googleapis.com/token", data=form,
                             headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    try:
        with urlrequest.urlopen(req, timeout=30, context=_ssl_context()) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        raise ValueError("刷新 Google ADC token 失败：%s" % e)
    if not data.get("access_token"):
        raise ValueError("Google ADC 没有返回 access_token")
    return data["access_token"], project



def _gemini_json_schema():
    node = {"type": "object", "properties": {
        "icon": {"type": "string"}, "label": {"type": "string"}, "sub": {"type": "string"},
        "at": {"type": "number"}, "value": {"type": "number"}}, "required": ["icon", "label"]}
    edge = {"type": "object", "properties": {
        "from": {"type": "integer"}, "to": {"type": "integer"}, "label": {"type": "string"}},
        "required": ["from", "to"]}
    visual = {"type": "object", "properties": {
        "kind": {"type": "string"}, "layout": {"type": "string"}, "title": {"type": "string"},
        "keyword": {"type": "string"}, "nodes": {"type": "array", "items": node},
        "edges": {"type": "array", "items": edge}},
        "required": ["kind", "layout", "title", "keyword", "nodes"]}
    return {"type": "object", "properties": {"scenes": {"type": "array", "items": {
        "type": "object", "properties": {"index": {"type": "integer"},
        "style": {"type": "string"}, "visual": visual},
        "required": ["index", "style", "visual"]}}}, "required": ["scenes"]}


def _call_gemini_sdk(config, system, user, schema=None):
    """v1 的接法：google-genai SDK + Structured Outputs。
    认证顺序和 v1 src/planner.py 一致：API Key 走 Gemini Developer API，
    否则 Vertex AI + ADC（google.auth.default()）。SDK 自带 certifi，
    不会踩 macOS Python 缺 CA 证书的坑。没装 SDK 时抛 ImportError，
    由调用方回落到 REST。schema=None 时不绑 Structured Outputs，
    直接要一段纯文本（脚本生成用）。"""
    from google import genai  # ImportError -> REST 回落
    use_vertex = (os.environ.get("GOOGLE_GENAI_USE_VERTEXAI", "").lower() in ("1", "true", "yes")
                  or os.environ.get("GOOGLE_GENAI_USE_ENTERPRISE", "").lower() in ("1", "true", "yes"))
    if config.get("api_key") and not use_vertex:
        # 界面填的 Key 直接传给 SDK，不走环境变量（陌生用户本机不一定设了 env）
        client = genai.Client(api_key=config["api_key"])
    else:
        project = (os.environ.get("GOOGLE_CLOUD_PROJECT", "").strip()
                   or os.environ.get("GCLOUD_PROJECT", "").strip())
        location = os.environ.get("GOOGLE_CLOUD_LOCATION", "global").strip() or "global"
        if not project:
            import google.auth
            credentials, adc_project = google.auth.default()
            project = adc_project or getattr(credentials, "quota_project_id", None)
        if not project:
            raise ValueError("已检测到 ADC 凭证，但未找到 Google Cloud Project ID；"
                             "请设置 GOOGLE_CLOUD_PROJECT")
        client = genai.Client(vertexai=True, project=project, location=location)
    kwargs = {"model": config["model"], "system_instruction": system,
              "input": json.dumps(user, ensure_ascii=False) if isinstance(user, dict) else str(user)}
    if schema is not None:
        kwargs["response_format"] = {"type": "text", "mime_type": "application/json",
                                     "schema": schema}
    interaction = client.interactions.create(**kwargs)
    text = getattr(interaction, "output_text", None)
    if not text:
        raise ValueError("Gemini API 未返回有效的文本输出。")
    return text


def _call_gemini(config, system, user):
    try:
        return _call_gemini_sdk(config, system, user, schema=_gemini_json_schema())
    except ImportError:
        pass  # 没装 google-genai 才走下面的 REST（启动命令见 README）
    node = {"type": "OBJECT", "properties": {
        "icon": {"type": "STRING"}, "label": {"type": "STRING"}, "sub": {"type": "STRING"},
        "at": {"type": "NUMBER"}, "value": {"type": "NUMBER"}}, "required": ["icon", "label"]}
    edge = {"type": "OBJECT", "properties": {
        "from": {"type": "INTEGER"}, "to": {"type": "INTEGER"}, "label": {"type": "STRING"}},
        "required": ["from", "to"]}
    visual = {"type": "OBJECT", "properties": {
        "kind": {"type": "STRING"}, "layout": {"type": "STRING"}, "title": {"type": "STRING"},
        "keyword": {"type": "STRING"}, "nodes": {"type": "ARRAY", "items": node},
        "edges": {"type": "ARRAY", "items": edge}},
        "required": ["kind", "layout", "title", "keyword", "nodes"]}
    schema = {"type": "OBJECT", "properties": {"scenes": {"type": "ARRAY", "items": {
        "type": "OBJECT", "properties": {"index": {"type": "INTEGER"}, "style": {"type": "STRING"},
        "visual": visual}, "required": ["index", "style", "visual"]}}}, "required": ["scenes"]}
    payload = {"systemInstruction": {"parts": [{"text": system}]},
               "contents": [{"role": "user", "parts": [{"text": json.dumps(user, ensure_ascii=False)}]}],
               "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json",
                                    "responseSchema": schema}}
    headers = {"Content-Type": "application/json"}; model = config["model"]
    if config.get("api_key"):
        url = "https://generativelanguage.googleapis.com/v1beta/models/" + quote(model, safe="") + ":generateContent"
        headers["x-goog-api-key"] = config["api_key"]
    else:
        token, project = _adc_token_project(config["adc_path"])
        if not project:
            raise ValueError("已找到 Google ADC，但没有项目 ID；请设置 GOOGLE_CLOUD_PROJECT")
        loc = os.environ.get("GOOGLE_CLOUD_LOCATION", "global").strip() or "global"
        host = "aiplatform.googleapis.com" if loc == "global" else loc + "-aiplatform.googleapis.com"
        url = ("https://" + host + "/v1/projects/" + quote(project, safe="") + "/locations/"
               + quote(loc, safe="") + "/publishers/google/models/" + quote(model, safe="") + ":generateContent")
        headers["Authorization"] = "Bearer " + token
    req = urlrequest.Request(url, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                             headers=headers, method="POST")
    try:
        with urlrequest.urlopen(req, timeout=30, context=_ssl_context()) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as e:
        raise ValueError("Gemini 分镜请求失败 HTTP %s：%s" % (e.code, e.read().decode("utf-8", "ignore")[:500]))
    except TimeoutError:
        raise ValueError("Gemini 分镜请求 30 秒没回应：网络慢或模型忙，稍后再试一次。")
    except (URLError, json.JSONDecodeError) as e:
        raise ValueError("Gemini 分镜请求失败：%s" % e)
    try:
        return "".join(str(x.get("text") or "") for x in data["candidates"][0]["content"]["parts"])
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError("Gemini 没有返回结构化分镜：%s" % e)


def _call_gemini_text(config, system, user_text):
    """纯文本调用（脚本生成用）：SDK 优先，没装 SDK 走 REST。
    不绑 responseMimeType / responseSchema，要的就是一段自然文本。"""
    try:
        return _call_gemini_sdk(config, system, user_text)
    except ImportError:
        pass  # 没装 google-genai 才走下面的 REST
    payload = {"systemInstruction": {"parts": [{"text": system}]},
               "contents": [{"role": "user", "parts": [{"text": user_text}]}],
               "generationConfig": {"temperature": 0.7}}
    headers = {"Content-Type": "application/json"}; model = config["model"]
    if config.get("api_key"):
        url = "https://generativelanguage.googleapis.com/v1beta/models/" + quote(model, safe="") + ":generateContent"
        headers["x-goog-api-key"] = config["api_key"]
    else:
        token, project = _adc_token_project(config["adc_path"])
        if not project:
            raise ValueError("已找到 Google ADC，但没有项目 ID；请设置 GOOGLE_CLOUD_PROJECT")
        loc = os.environ.get("GOOGLE_CLOUD_LOCATION", "global").strip() or "global"
        host = "aiplatform.googleapis.com" if loc == "global" else loc + "-aiplatform.googleapis.com"
        url = ("https://" + host + "/v1/projects/" + quote(project, safe="") + "/locations/"
               + quote(loc, safe="") + "/publishers/google/models/" + quote(model, safe="") + ":generateContent")
        headers["Authorization"] = "Bearer " + token
    req = urlrequest.Request(url, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                             headers=headers, method="POST")
    try:
        with urlrequest.urlopen(req, timeout=30, context=_ssl_context()) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as e:
        raise ValueError("Gemini 写脚本请求失败 HTTP %s：%s" % (e.code, e.read().decode("utf-8", "ignore")[:500]))
    except TimeoutError:
        raise ValueError("Gemini 写脚本请求 30 秒没回应：网络慢或模型忙，稍后再试一次。")
    except (URLError, json.JSONDecodeError) as e:
        raise ValueError("Gemini 写脚本请求失败：%s" % e)
    try:
        return "".join(str(x.get("text") or "") for x in data["candidates"][0]["content"]["parts"])
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError("Gemini 没有返回写脚本文本：%s" % e)


def _call_model_text(config, system, user_text):
    """走已配置的分镜模型要一段纯文本（脚本）。失败一律抛 PlannerError，
    带 error_code / reason / next_steps，调用方原样展示，绝不静默回落。"""
    try:
        if config["provider"] == "gemini":
            return _call_gemini_text(config, system, user_text)
        payload = {"model": config["model"], "temperature": 0.7,
                   "messages": [{"role": "system", "content": system},
                                {"role": "user", "content": user_text}]}
        base = (config.get("openai_base_url")
                or os.environ.get("AVT_PLANNER_BASE_URL", "https://api.openai.com/v1")).strip().rstrip("/")
        url = base if base.endswith("/chat/completions") else base + "/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = (config.get("openai_api_key")
                   or os.environ.get("AVT_PLANNER_API_KEY", "").strip())
        if api_key:
            headers["Authorization"] = "Bearer " + api_key
        req = urlrequest.Request(url, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                                 headers=headers, method="POST")
        try:
            with urlrequest.urlopen(req, timeout=30, context=_ssl_context()) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as e:
            body = e.read().decode("utf-8", "ignore")[:300]
            if e.code == 401:
                raise ValueError("写脚本模型返回 401：Key 无效或没权限，检查「模型设置」里的 Key 和 Base URL 再试。")
            raise ValueError("写脚本模型请求失败 HTTP %s：%s" % (e.code, body))
        except TimeoutError:
            raise ValueError("写脚本模型请求 30 秒没回应：网络慢或模型忙，稍后再试一次。")
        except (URLError, json.JSONDecodeError) as e:
            raise ValueError("写脚本模型请求失败：%s" % e)
        try:
            content = data["choices"][0]["message"]["content"]
            if isinstance(content, list):
                content = "".join(str(x.get("text") or "") for x in content if isinstance(x, dict))
            return content
        except (KeyError, IndexError, TypeError) as e:
            raise ValueError("写脚本模型没有返回合法内容：%s" % e)
    except PlannerError:
        raise
    except ValueError as e:
        _raise_planner(e, config["provider"])


def generate_script(topic, scenes_count):
    """按主题让分镜模型写脚本：每段对应一个分镜。
    scenes_count 为 None/0 表示由模型按主题定（4~8 场）；否则要求正好 N 段，
    模型多给了就截到 N 段，少给了就按实际段数返回并在结果里写明。"""
    topic = re.sub(r"\s+", " ", str(topic or "")).strip()
    if len(topic) < 2 or len(topic) > 200:
        raise ValueError("主题要写 2~200 个字：想讲什么，一句话说清就行。")
    if scenes_count in (None, "", 0):
        scenes_count = None
    else:
        try:
            scenes_count = int(scenes_count)
        except (TypeError, ValueError):
            raise ValueError("分镜场数要填 1~20 的数字，留空就是由模型按主题定。")
        if scenes_count < 1 or scenes_count > 20:
            raise ValueError("分镜场数要填 1~20，留空就是由模型按主题定。")
    config = _planner_config()
    if not config["configured"]:
        _raise_planner(ValueError(config.get("error")
                                  or "分镜模型还没配置：在「模型设置」里选一种接入方式。"),
                       config["provider"])
    system = (
        "你是短视频脚本写手，给中文科技博主写脚本。只输出脚本正文，不要解释、"
        "不要标题、不要序号、不要开场白。"
        "风格：口语化，像对着观众直接说话，句子短，长短交错；第一段必须是钩子，"
        "用反问、数字对撞或反常识结论开头，3 秒内抓住人；后面每段只讲一个信息点，"
        "每段 40~90 字；段与段之间空一行分开。"
        "红线：只用主题里给出的数字和事实，不要编造数字、价格、速度、时间；"
        "主题里没有数字就别硬编，用对比和问题钩人；不要总结升华，不要排比句，"
        "不要“总而言之”“综上所述”这类收尾。"
    )
    if scenes_count:
        user_text = ("主题：%s\n分镜数：正好 %d 场，每段对应一场，"
                     "只输出这 %d 段脚本，段与段之间空一行。"
                     % (topic, scenes_count, scenes_count))
    else:
        user_text = ("主题：%s\n分镜数：由你按主题定，4~8 场，每段对应一场，"
                     "只输出脚本，段与段之间空一行。" % topic)
    content = _call_model_text(config, system, user_text)
    text = re.sub(r"^```(?:\w+)?\s*|\s*```$", "", str(content or "").strip())
    paras = []
    for block in re.split(r"\n\s*\n", text):
        line = re.sub(r"^\s*(?:[#>*\-•]+\s*|\d+[.、）)]\s*|第[一二三四五六七八九十\d]+段[：:．.]?\s*)", "", block.strip())
        line = re.sub(r"\s+", " ", line).strip()
        if len(line) >= 8:
            paras.append(line)
    if len(paras) < 2:
        _raise_planner(ValueError("分镜模型返回的稿子只有 %d 段，写不出脚本："
                                  "换个更具体的主题再试一次。" % len(paras)),
                       config["provider"])
    if scenes_count and len(paras) > scenes_count:
        paras = paras[:scenes_count]
    script = "\n\n".join(paras)
    return {"provider": config["provider"], "model": config["model"],
            "scenes_requested": scenes_count, "scenes": paras,
            "script": script, "chars": len(re.sub(r"\s", "", script))}


class PlannerError(ValueError):
    """分镜模型调用失败：带错误码、人话原因和下一步，界面原样展示。

    约定：model 模式下任何失败都抛这个错，绝不静默回落本地规则；
    只有用户在确认框里明确选了 local 模式，才走本地规则。"""
    def __init__(self, code, reason, next_steps):
        super().__init__(reason)
        self.code = code
        self.reason = reason
        self.next_steps = list(next_steps)


def _planner_next_steps(code):
    common = ["点右栏「设置」→「测试分镜模型连接」，确认模型现在能接通，再点一键生成重试。"]
    if code == "planner_not_configured":
        return ["去右栏「设置」选一种接入方式：Gemini API Key 最简单（去 Google AI Studio 领个免费 Key 粘进来），或换 Google ADC；",
                "不想配模型也可以：在一键生成的确认框里选「只用本地规则生成」。"]
    if code == "planner_auth_failed":
        return ["检查「设置」里的 Key：是不是粘贴完整、有没有多出空格或换行，Key 有没有过期或被吊销；",
                "换 ADC：在终端跑 gcloud auth application-default login，重新登录后再试；",
                "OpenAI 兼容接口还要检查 Base URL 对不对（本地 Ollama / LM Studio 的地址和端口）。"] + common
    if code == "planner_timeout":
        return ["等一会儿再点重试，模型可能只是一时忙；",
                "检查本机网络（能不能打开 generativelanguage.googleapis.com / 你填的 Base URL）；"] + common
    if code == "planner_unavailable":
        return ["服务方限流或不可用：等几分钟再重试；",
                "换 ADC 或换一个模型（比如换个小模型）再试；"] + common
    if code == "planner_network":
        return ["检查本机网络和代理/VPN，再试一次；",
                "换 ADC：在终端跑 gcloud auth application-default login，重新登录后再试；"] + common
    return common


def classify_planner_error(exc, provider=""):
    """把底层异常翻译成 (error_code, 人话原因)。只看异常文本里的信号，
    不猜 Key 内容、不把 Key 写进原因。"""
    msg = str(exc or "")
    low = msg.lower()
    if "还没配置" in msg or "not_configured" in low or "没填" in msg:
        return ("planner_not_configured",
                msg if ("分镜模型" in msg and "还没配置" in msg)
                else "分镜模型还没配置：%s" % msg)
    if ("401" in msg or "403" in msg or "key 无效" in msg or "invalid api key" in low
            or "api key not valid" in low or "permission denied" in low
            or "unauthenticated" in low or "invalid_api_key" in low):
        return ("planner_auth_failed",
                "分镜模型拒绝了这次调用：Key 无效或没权限（%s 收到 401/403）。"
                % ("Gemini" if provider == "gemini" else "模型服务"))
    if ("timeout" in low or "timed out" in low or "30 秒没回应" in msg
            or "deadline exceeded" in low):
        return ("planner_timeout",
                "分镜模型 30 秒没回应：网络慢或模型忙，这次没生成任何分镜。")
    if ("429" in msg or "503" in msg or "502" in msg or "500" in msg
            or "overloaded" in low or "unavailable" in low
            or "service unavailable" in low or "rate limit" in low
            or "resource_exhausted" in low):
        code = re.search(r"\b(429|500|502|503)\b", msg)
        return ("planner_unavailable",
                "分镜模型服务不可用%s：这次没生成任何分镜。"
                % ("（HTTP %s）" % code.group(1) if code else ""))
    if ("urlerror" in low or "connection" in low or "dns" in low
            or "network" in low or "ssl" in low or "certificate" in low
            or "name or service not known" in low):
        return ("planner_network",
                "连不上分镜模型服务：网络不通或域名解析失败（%s），这次没生成任何分镜。"
                % msg[:120])
    if "没有返回合法 json" in msg or "没有返回结构化" in msg or "json" in low:
        return ("planner_bad_response",
                "分镜模型返回了看不懂的内容（不是合法 JSON），这次没生成任何分镜。")
    return ("planner_error", "分镜模型调用失败：%s" % msg[:200])


def _raise_planner(exc, provider=""):
    code, reason = classify_planner_error(exc, provider)
    raise PlannerError(code, reason, _planner_next_steps(code))


def plan_visuals(raw_rounds, mode="model"):
    """分镜规划，分 model / local 两种模式，调用方必须显式传 mode。

    mode="model"：调已配置的外部模型；未配置、Key 无效、超时、服务不可用
        时一律抛 PlannerError（带 error_code / reason / next_steps），
        绝不自动回落本地规则。模型对个别场没给出可用规格时，那一场才
        用本地规则兜底，并在返回里按 source="fallback" 逐场标明，不静默。
    mode="local"：不发任何外部请求，全部场次按本地规则排，
        返回的 scenes 里 source 一律是 "local"。"""
    if mode not in ("model", "local"):
        raise ValueError("mode 必须是 model 或 local")
    if not isinstance(raw_rounds, list) or not raw_rounds or len(raw_rounds) > 60:
        raise ValueError("rounds 必须是 1..60 段的列表")
    rounds = []
    for i, raw in enumerate(raw_rounds, 1):
        if not isinstance(raw, dict):
            raise ValueError("第 %d 段格式不对" % i)
        text = re.sub(r"\s+", " ", str(raw.get("text") or "")).strip()[:600]
        if not text:
            raise ValueError("第 %d 段是空的" % i)
        rounds.append({
            "index": i, "text": text,
            "duration": max(0.8, min(60.0, float(raw.get("dur") or raw.get("duration") or 3))),
            "current_style": os.path.basename(str(raw.get("file") or "")),
            "style_locked": bool(raw.get("overridden")),
            "fallback_visual": normalize_visual(raw.get("visual")),
        })
    style_files = [fn for _n, fn, _name, _title in STYLES]
    if mode == "local":
        # 本地规则：不调模型，每场直接用前端算好的 fallback visual
        scenes = []
        for i, source in enumerate(rounds, 1):
            style = source["current_style"]
            if style not in style_files:
                style = style_files[(i - 1) % len(style_files)]
            scenes.append({"index": i, "style": style,
                           "visual": source["fallback_visual"],
                           "source": "local"})
        return {"configured": True, "provider": "local", "model": "本地规则",
                "mode": "local", "scenes": scenes}
    config = _planner_config(); model = config["model"]
    if not config["configured"]:
        # 没配好就直接报错，别静默回落本地规则：界面要把这句话原样显示出来
        _raise_planner(ValueError(config.get("error")
                                  or "分镜模型还没配置：在「模型设置」里选一种接入方式。"),
                       config["provider"])
    style_files = [fn for _n, fn, _name, _title in STYLES]
    system = (
        "你是短视频分镜规划器。只输出 JSON，不要解释。"
        "根据每段口播的真实语义设计动画，不要套无关母题，不要编造原文没有的数字或事实。"
        "每段选一个 style、一个 layout，提炼 2..5 个 nodes 和必要 edges。"
        "每一场只画这一段独有的信息点：讲问题就画问题，讲比喻/对比就画对比，讲机制才画流程。"
        "相邻两场禁止用同一组 nodes 换个标题重画；同一主题也要换角度、换 layout 或换节点。"
        "node.label 最多 8 个汉字，sub 最多 10 个汉字；at 是相对本段开始的秒数，"
        "按概念在口播中出现的先后排。value 只在原文有明确数值时填写。"
        "style_locked=true 时必须保留 current_style。"
    )
    user = {
        "allowed_styles": style_files,
        "allowed_layouts": ["flow", "compare", "hub", "timeline", "stack", "bars"],
        "allowed_icons": ["chat", "database", "search", "chip", "answer", "generic"],
        "output_schema": {"scenes": [{
            "index": 1, "style": style_files[0],
            "visual": {"kind": "generic", "layout": "flow", "title": "标题",
                       "keyword": "关键词",
                       "nodes": [{"icon": "chat", "label": "节点", "sub": "说明", "at": 0}],
                       "edges": [{"from": 0, "to": 1, "label": "关系"}]},
        }]},
        # fallback_visual 只留在服务端兜底，不给模型看，免得它照抄本地规则的节点
        "rounds": [{k: v for k, v in r.items() if k != "fallback_visual"} for r in rounds],
    }
    if config["provider"] == "gemini":
        try:
            content = _call_gemini(config, system, user)
        except PlannerError:
            raise
        except ValueError as e:
            _raise_planner(e, config["provider"])
    else:
        payload = {"model": model, "temperature": 0.2, "response_format": {"type": "json_object"},
                   "messages": [{"role": "system", "content": system},
                                {"role": "user", "content": json.dumps(user, ensure_ascii=False)}]}
        base = (config.get("openai_base_url")
                or os.environ.get("AVT_PLANNER_BASE_URL", "https://api.openai.com/v1")).strip().rstrip("/")
        url = base if base.endswith("/chat/completions") else base + "/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = (config.get("openai_api_key")
                   or os.environ.get("AVT_PLANNER_API_KEY", "").strip())
        if api_key:
            headers["Authorization"] = "Bearer " + api_key
        req = urlrequest.Request(url, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                                 headers=headers, method="POST")
        try:
            with urlrequest.urlopen(req, timeout=30, context=_ssl_context()) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as e:
            body = e.read().decode("utf-8", "ignore")[:300]
            if e.code == 401:
                _raise_planner(ValueError("分镜模型返回 401：Key 无效或没权限，检查「设置」里的 Key 和 Base URL 再试。"), config["provider"])
            _raise_planner(ValueError("分镜模型请求失败 HTTP %s：%s" % (e.code, body)), config["provider"])
        except TimeoutError:
            _raise_planner(ValueError("分镜模型请求 30 秒没回应：网络慢或模型忙，稍后再试一次。"), config["provider"])
        except (URLError, json.JSONDecodeError) as e:
            _raise_planner(ValueError("分镜模型请求失败：%s" % e), config["provider"])
        try:
            content = data["choices"][0]["message"]["content"]
            if isinstance(content, list):
                content = "".join(str(x.get("text") or "") for x in content if isinstance(x, dict))
        except (KeyError, IndexError, TypeError) as e:
            _raise_planner(ValueError("分镜模型没有返回合法 JSON：%s" % e), config["provider"])
    try:
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", str(content).strip())
        planned = json.loads(content).get("scenes") or []
    except (TypeError, json.JSONDecodeError) as e:
        _raise_planner(ValueError("分镜模型没有返回合法 JSON：%s" % e), config["provider"])
    by_index = {}
    for item in planned:
        if isinstance(item, dict):
            try:
                by_index[int(item.get("index"))] = item
            except (TypeError, ValueError):
                pass
    scenes = []
    for i, source in enumerate(rounds, 1):
        item = by_index.get(i) or (planned[i - 1] if i - 1 < len(planned) else {})
        if not isinstance(item, dict):
            item = {}
        visual = normalize_visual(item.get("visual"))
        source_kind = "model" if visual else "fallback"
        visual = visual or source["fallback_visual"]
        for node in visual.get("nodes", []):
            if "at" in node:
                node["at"] = max(0.0, min(source["duration"], float(node["at"])))
        style = os.path.basename(str(item.get("style") or source["current_style"]))
        if source["style_locked"] or style not in style_files:
            style = source["current_style"] if source["current_style"] in style_files else style_files[0]
        scenes.append({"index": i, "style": style, "visual": visual, "source": source_kind})
    return {"configured": True, "provider": config["provider"], "model": model,
            "mode": "model", "scenes": scenes}


def do_text_film(job, params):
    """文本展示片：默认只渲每段文本的风格段。
    开场/大字卡/回顾/闪切/结尾是可选部件，params.parts 显式打开才加。"""
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    rounds = normalize_text_rounds(params.get("rounds"))
    _stills, segdir, filmdir, _audio = project_dirs(params.get("project_id"))
    segdir = os.path.join(segdir, "text-film")
    os.makedirs(segdir, exist_ok=True)
    os.makedirs(filmdir, exist_ok=True)

    parts = params.get("parts") or {}
    opening_dur = 8 if parts.get("opening") else 0
    card_dur = 1 if parts.get("card") else 0
    more_dur = 1 if parts.get("review") else 0
    flash_dur = 2 if parts.get("flash") else 0
    ending_dur = 6 if parts.get("ending") else 0
    total_secs = (opening_dur + sum(card_dur + r["dur"] for r in rounds)
                  + more_dur + flash_dur + ending_dur)
    total = round(total_secs * 30)
    files = []
    base = 0

    def frame_cb(offset, label):
        return lambda i, _n: set_progress(job, offset + i, total, label)

    title = str(params.get("title") or rounds[0]["keyword"])[:16]
    subtitle = str(params.get("subtitle") or rounds[0]["text"])[:34]
    if opening_dur:
        opening = os.path.join(segdir, "00-opening.mp4")
        rc = render_segment(
            job, page_url("pages/00-opening.html", theme=theme, font=font,
                          title=title, subtitle=subtitle),
            opening, opening_dur, on_frame=frame_cb(base, "开场"))
        if rc != 0:
            raise RuntimeError("opening failed, exit %d" % rc)
        files.append(opening); base += opening_dur * 30

    for idx, rd in enumerate(rounds, 1):
        index = "%02d" % idx
        if card_dur:
            card = os.path.join(segdir, "%s-card.mp4" % index)
            rc = render_card(
                job, rd["line"], rd["keyword"], index,
                LAYOUTS[(idx - 1) % len(LAYOUTS)], theme, card,
                on_frame=frame_cb(base, "第 %d/%d 段 · 大字卡" % (idx, len(rounds))),
                font=font)
            if rc != 0:
                raise RuntimeError("card %s failed, exit %d" % (index, rc))
            files.append(card); base += 30
        seg = os.path.join(segdir, "%s.mp4" % index)
        job["log"].append("[text-film] %s %s / %s — %s" % (
            index, rd["line"], rd["keyword"], rd["text"][:36]))
        page = page_url(
            "pages/text-style.html", style=rd["file"], theme=theme, font=font,
            text=rd["text"], title=rd["keyword"], line=rd["line"], index=index,
            visual=json.dumps(rd.get("visual") or {}, ensure_ascii=False),
            duration=rd["dur"],
            impact=1 if parts.get("impact") else 0)
        rc = render_segment(
            job, page, seg, rd["dur"],
            on_frame=frame_cb(base, "第 %d/%d 段 · %s" % (idx, len(rounds), rd["keyword"])))
        if rc != 0:
            raise RuntimeError("segment %s failed, exit %d" % (index, rc))
        files.append(seg); base += round(rd["dur"] * 30)

    if more_dur:
        more = os.path.join(segdir, "%02d-review-card.mp4" % (len(rounds) + 1))
        rc = render_card(
            job, "最后", "回顾一遍", "%02d" % (len(rounds) + 1), "C", theme, more,
            on_frame=frame_cb(base, "回顾卡"), font=font)
        if rc != 0:
            raise RuntimeError("review card failed, exit %d" % rc)
        files.append(more); base += more_dur * 30
    if flash_dur:
        flash = os.path.join(segdir, "flash.mp4")
        rc = render_segment(
            job, page_url("pages/13-flash.html", theme=theme, font=font,
                          labels=json.dumps([r["keyword"] for r in rounds],
                                            ensure_ascii=False)),
            flash, flash_dur, on_frame=frame_cb(base, "闪切"))
        if rc != 0:
            raise RuntimeError("flash failed, exit %d" % rc)
        files.append(flash); base += flash_dur * 30
    if ending_dur:
        ending = os.path.join(segdir, "ending.mp4")
        rc = render_segment(
            job, page_url("pages/14-ending.html", theme=theme, font=font,
                          line1=str(params.get("endingLine1") or "这就是")[:18],
                          line2=str(params.get("endingLine2") or title)[:18],
                          meta="文本生成 · 本地渲染 · 1920x1080 · 30fps"),
            ending, ending_dur, on_frame=frame_cb(base, "结尾"))
        if rc != 0:
            raise RuntimeError("ending failed, exit %d" % rc)
        files.append(ending)

    music = build_film_music(
        job, total_secs, rounds[0]["dur"], len(rounds),
        os.path.join(filmdir, "text-film-music.wav"),
        seg_durations=[r["dur"] for r in rounds],
        music=params.get("music"))
    set_progress(job, total, total, "拼接中…")
    out = safe_join(filmdir, "text-film.mp4")
    rc = concat_videos(job, files, out, audio=music)
    if rc != 0:
        raise RuntimeError("concat failed, exit %d" % rc)
    job["result"] = {"video": os.path.relpath(out, ROOT),
                     **({} if music else {"warning": "配乐生成失败，成片无声；看日志里 [music] 的报错"})}

def do_narration(job, params):
    """口播片：按分段配置逐段渲染带正文的风格页，拼起来；
    有录音就混进去（-shortest）。"""
    segments = params.get("segments") or []
    if not segments:
        raise ValueError("segments 为空")
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    audio = params.get("audio")
    if audio:
        audio = safe_join(ROOT, audio)
    _stills, segdir, filmdir, _audio = project_dirs(params.get("project_id"))
    segdir = os.path.join(segdir, "narration")
    os.makedirs(segdir, exist_ok=True)
    os.makedirs(filmdir, exist_ok=True)
    files = []
    fps = 30
    total = max(1, sum(round(float(sg.get("dur", 3)) * fps) for sg in segments))
    base = 0
    style_files = {fn for _n, fn, _name, _title in STYLES}
    for i, seg in enumerate(segments, 1):
        fn = os.path.basename(str(seg.get("file") or "01-flat-science.html"))
        if fn not in style_files:
            fn = "01-flat-science.html"
        dur = max(0.8, float(seg.get("dur", 3)))
        text = re.sub(r"\s+", " ", str(seg.get("text") or "")).strip()[:240]
        out = os.path.join(segdir, "seg-%02d.mp4" % i)
        job["log"].append("[narration] %02d %s %.1fs — %s"
                          % (i, fn, dur, text[:20]))
        page = page_url("pages/text-style.html", style=fn, theme=theme,
                        font=font, text=text,
                        title=str(seg.get("title") or text[:12] or "口播"),
                        line=str(seg.get("title") or text[:12] or "口播"),
                        index="%02d" % i, duration=dur,
                        visual=json.dumps(normalize_visual(seg.get("visual")), ensure_ascii=False),
                        impact=1 if params.get("impact") else 0)
        rc = render_segment(job, page, out, dur,
                            on_frame=lambda fi, nn, b=base, k=i: set_progress(
                                job, b + fi, total, "第 %d/%d 段" % (k, len(segments))))
        if rc != 0:
            raise RuntimeError("segment %02d failed, exit %d" % (i, rc))
        base += round(dur * fps)
        files.append(out)
    set_progress(job, total, total, "拼接中…")
    out = safe_join(filmdir, "narration-final.mp4")
    rc = concat_videos(job, files, out, audio=audio)
    if rc != 0:
        raise RuntimeError("concat failed, exit %d" % rc)
    job["result"] = {"video": os.path.relpath(out, ROOT)}


def _scene_indices(params, total):
    """只重渲用的场次号：params.indices 是 1 起的场次号列表，必须落在 1..total 里。
    定位不到的号直接报错，不猜、不渲别的场。"""
    raw = params.get("indices")
    if not isinstance(raw, list) or not raw:
        raise ValueError("indices 为空：先在分镜表/分段里改一场，再点「只重渲改过的那场」")
    indices = []
    for v in raw:
        try:
            n = int(v)
        except (TypeError, ValueError):
            raise ValueError("场次号不对：%r" % (v,))
        if n < 1 or n > total:
            raise ValueError("没有第 %d 场：本期一共 %d 场" % (n, total))
        if n not in indices:
            indices.append(n)
    return sorted(indices)


def do_text_film_scenes(job, params):
    """只重渲改过的场（文本展示片）：只渲 indices 里的那几场，
    写回跟整片同一套文件名（%02d.mp4 / %02d-card.mp4），其余场次的文件
    一个都不碰；不拼整片、不重新做配乐。改完点「全部重渲」才会拼出新整片。"""
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    rounds = normalize_text_rounds(params.get("rounds"))
    indices = _scene_indices(params, len(rounds))
    _stills, segdir, _filmdir, _audio = project_dirs(params.get("project_id"))
    segdir = os.path.join(segdir, "text-film")
    os.makedirs(segdir, exist_ok=True)
    parts = params.get("parts") or {}
    card_dur = 1 if parts.get("card") else 0
    total = sum((30 if card_dur else 0) + round(rounds[i - 1]["dur"] * 30)
                for i in indices)
    videos = []
    base = 0
    for idx in indices:
        rd = rounds[idx - 1]
        index = "%02d" % idx
        if card_dur:
            card = os.path.join(segdir, "%s-card.mp4" % index)
            rc = render_card(
                job, rd["line"], rd["keyword"], index,
                LAYOUTS[(idx - 1) % len(LAYOUTS)], theme, card,
                on_frame=lambda fi, _n, b=base: set_progress(
                    job, b + fi, total, "第 %d 场 · 大字卡" % idx),
                font=font)
            if rc != 0:
                raise RuntimeError("card %s failed, exit %d" % (index, rc))
            base += 30
        seg = os.path.join(segdir, "%s.mp4" % index)
        job["log"].append("[text-film-scenes] 只重渲第 %d 场 %s / %s — %s" % (
            idx, rd["line"], rd["keyword"], rd["text"][:36]))
        page = page_url(
            "pages/text-style.html", style=rd["file"], theme=theme, font=font,
            text=rd["text"], title=rd["keyword"], line=rd["line"], index=index,
            visual=json.dumps(rd.get("visual") or {}, ensure_ascii=False),
            duration=rd["dur"],
            impact=1 if parts.get("impact") else 0)
        rc = render_segment(
            job, page, seg, rd["dur"],
            on_frame=lambda fi, _n, b=base, k=idx: set_progress(
                job, b + fi, total, "第 %d 场 · %s" % (k, rd["keyword"])))
        if rc != 0:
            raise RuntimeError("segment %s failed, exit %d" % (index, rc))
        base += round(rd["dur"] * 30)
        videos.append(os.path.relpath(seg, ROOT))
    set_progress(job, total, total, "完成")
    job["result"] = {"videos": videos, "indices": indices,
                     "rerendered": len(indices),
                     "note": "只重渲了第 %s 场，其余场次没动；点「全部重渲」才会拼出新整片。"
                             % "、".join("第 %d 场" % i for i in indices)}


def do_narration_scenes(job, params):
    """只重渲改过的场（口播片）：只渲 indices 里的那几段，
    写回跟整片同一套文件名（seg-%02d.mp4），其余段不动；不拼整片、不混录音。"""
    segments = params.get("segments") or []
    if not segments:
        raise ValueError("segments 为空")
    indices = _scene_indices(params, len(segments))
    theme = params.get("theme", "coral-noir")
    font = params.get("font", "default")
    _stills, segdir, _filmdir, _audio = project_dirs(params.get("project_id"))
    segdir = os.path.join(segdir, "narration")
    os.makedirs(segdir, exist_ok=True)
    style_files = {fn for _n, fn, _name, _title in STYLES}
    total = sum(round(max(0.8, float(segments[i - 1].get("dur", 3))) * 30)
                for i in indices)
    videos = []
    base = 0
    for idx in indices:
        seg = segments[idx - 1]
        fn = os.path.basename(str(seg.get("file") or "01-flat-science.html"))
        if fn not in style_files:
            fn = "01-flat-science.html"
        dur = max(0.8, float(seg.get("dur", 3)))
        text = re.sub(r"\s+", " ", str(seg.get("text") or "")).strip()[:240]
        out = os.path.join(segdir, "seg-%02d.mp4" % idx)
        job["log"].append("[narration-scenes] 只重渲第 %d 段 %s %.1fs — %s"
                          % (idx, fn, dur, text[:20]))
        page = page_url("pages/text-style.html", style=fn, theme=theme,
                        font=font, text=text,
                        title=str(seg.get("title") or text[:12] or "口播"),
                        line=str(seg.get("title") or text[:12] or "口播"),
                        index="%02d" % idx, duration=dur,
                        visual=json.dumps(normalize_visual(seg.get("visual")), ensure_ascii=False),
                        impact=1 if params.get("impact") else 0)
        rc = render_segment(job, page, out, dur,
                            on_frame=lambda fi, nn, b=base, k=idx: set_progress(
                                job, b + fi, total, "第 %d 段" % k))
        if rc != 0:
            raise RuntimeError("segment %02d failed, exit %d" % (idx, rc))
        base += round(dur * 30)
        videos.append(os.path.relpath(out, ROOT))
    set_progress(job, total, total, "完成")
    job["result"] = {"videos": videos, "indices": indices,
                     "rerendered": len(indices),
                     "note": "只重渲了第 %s 段，其余段没动；点「全部重渲」才会拼出新整片。"
                             % "、".join("第 %d 段" % i for i in indices)}


JOB_KINDS = {"stills": do_stills, "render": do_render,
             "seg-film": do_seg_film, "film": do_film,
             "text-film": do_text_film, "narration": do_narration,
             "text-film-scenes": do_text_film_scenes,
             "narration-scenes": do_narration_scenes,
             "fish-tts": do_fish_tts}


def job_runner(job_id):
    job = JOBS[job_id]
    try:
        JOB_KINDS[job["kind"]](job, job["params"])
        job["status"] = "done"
    except Exception as e:  # noqa: BLE001 - 报错要进日志给页面看
        job["status"] = "error"
        job["error"] = str(e)
        job["log"].append("[error] " + str(e))


def analyze_audio(audio_path):
    """ffprobe 拿总长，ffmpeg silencedetect 切出说话段（沿用 v1 的参数）。"""
    dur_out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", audio_path], capture_output=True, text=True)
    total = float(dur_out.stdout.strip() or 0)
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", audio_path, "-af",
         "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-"],
        capture_output=True, text=True)
    log = proc.stderr
    # 静音可能一直延续到文件尾，那时只有 silence_start、没有 silence_end，
    # 结尾按总时长算（否则尾巴那段静音会被当成说话）。
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    silences = []
    for i, s0 in enumerate(starts):
        s1 = ends[i] if i < len(ends) else total
        silences.append((s0, s1))
    # 说话段 = 两个静音之间的部分，短于 0.2 秒的不要
    speech = []
    prev_end = 0.0
    for s, e in silences:
        if s - prev_end >= 0.2:
            speech.append({"start": round(prev_end, 2),
                           "end": round(s, 2),
                           "dur": round(s - prev_end, 2)})
        prev_end = e
    if total - prev_end >= 0.2:
        speech.append({"start": round(prev_end, 2), "end": round(total, 2),
                       "dur": round(total - prev_end, 2)})
    return {"duration": round(total, 2), "speech": speech}


def clean_path(raw):
    """URL path 清洗：%E6%B5%8B 这类 percent 编码解回中文；
    curl 直接发原始 UTF-8 字节时，BaseHTTPRequestHandler 会按 latin-1 解码，
    这里再编回 UTF-8。两种情况都处理，ASCII 路径原样不动。"""
    path = unquote(urlparse(raw).path)
    try:
        path = path.encode("iso-8859-1").decode("utf-8")
    except (UnicodeDecodeError, UnicodeEncodeError):
        pass
    return path


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # 安静一点，终端只留渲染日志
        sys.stderr.write("[http] " + fmt % args + "\n")

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not n:
            return {}
        return json.loads(self.rfile.read(n).decode("utf-8") or "{}")

    # ---- 静态文件 ----
    def do_GET(self):
        u = urlparse(self.path)
        path, qs = clean_path(self.path), parse_qs(u.query)
        if path == "/api/health":
            cfg = _planner_config()
            return self.send_json({"ok": True,
                                   "planner_configured": cfg["configured"],
                                   "planner_provider": cfg["provider"],
                                   "planner_source": cfg["source"],
                                   "planner_error": cfg.get("error"),
                                   "planner_model": cfg["model"] or None})
        if path.startswith("/api/jobs/"):
            jid = path.split("/")[-1]
            job = JOBS.get(jid)
            if not job:
                return self.send_json({"error": "no such job"}, 404)
            return self.send_json({k: job[k] for k in
                                   ("job_id", "kind", "status", "log", "result", "error", "progress")})
        if path == "/api/planner-config":
            return self.send_json(mask_planner_config())
        if path == "/api/fish-config":
            return self.send_json(mask_fish_config())
        if path == "/api/jobs":
            with JOBS_LOCK:
                items = sorted(JOBS.values(), key=lambda j: j["created"], reverse=True)[:20]
            return self.send_json([{"job_id": j["job_id"], "kind": j["kind"],
                                    "status": j["status"]} for j in items])
        if path == "/api/narration/config":
            cfg = os.path.join(WORK, "narration.json")
            if os.path.exists(cfg):
                return self.send_json(json.load(open(cfg)))
            return self.send_json({"segments": [], "audio": None})
        if path == "/api/projects":
            return self.send_json({"projects": list_projects()})
        if path.startswith("/api/projects/"):
            parts = [x for x in path.split("/") if x]
            # /api/projects/<id>  或  /api/projects/<id>/assets
            pid = parts[2] if len(parts) > 2 else ""
            if len(parts) == 4 and parts[3] == "assets":
                try:
                    return self.send_json(list_assets(pid))
                except ValueError as e:
                    return self.send_json({"error": str(e)}, 404)
            try:
                data = load_project(pid)
                data["counts"] = count_assets(pid)
                return self.send_json(data)
            except ValueError as e:
                return self.send_json({"error": str(e)}, 404)
        if path == "/api/files":
            d = safe_join(ROOT, qs.get("dir", ["out"])[0])
            files = []
            for root, _, names in os.walk(d):
                for nm in sorted(names):
                    fp = os.path.join(root, nm)
                    files.append({"path": os.path.relpath(fp, ROOT),
                                  "size": os.path.getsize(fp)})
            return self.send_json({"files": files})
        # 静态文件
        rel = path.lstrip("/") or "index.html"
        try:
            fp = safe_join(ROOT, rel)
        except ValueError:
            return self.send_json({"error": "bad path"}, 400)
        if os.path.isdir(fp):
            fp = os.path.join(fp, "index.html")
        if not os.path.isfile(fp):
            return self.send_json({"error": "not found"}, 404)
        ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
        if fp.endswith(".mjs"):
            ctype = "text/javascript"
        data = open(fp, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        # 静态文件不缓存：否则 Chrome 会一直拿旧的 index.html/studio.js，
        # 改了代码刷新也没用（2026-12-05 Studio 标签失灵就是这么来的）。
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        u = urlparse(self.path)
        path = clean_path(self.path)
        if path == "/api/fish-config":
            body = self.read_json()
            prev = load_fish_file()
            # 只存 Key：音色是按项目的，不进 fish-config.json。
            # Key 为空表示“这次不改已保存的 Key”；界面填了新 Key 才覆盖。
            # 旧文件里如果还留着 reference_id，顺手清掉（Key 文件只留 Key）。
            new_key = str(body.get("fish_api_key") or "").strip()
            data = {"fish_api_key": new_key if new_key else prev.get("fish_api_key", "")}
            save_fish_file(data)
            return self.send_json(mask_fish_config())
        if path == "/api/planner-config":
            body = self.read_json()
            provider = _normalize_provider(body.get("provider"))
            if not provider:
                return self.send_json({"error": "接入方式不对：选 Gemini API Key、Google ADC 或 OpenAI 兼容接口"}, 400)
            prev = load_planner_file()
            data = {"provider": provider}
            if provider == "gemini-key":
                data["gemini_model"] = str(body.get("gemini_model") or "gemini-4-hydrogen").strip() or "gemini-4-hydrogen"
                # Key 为空表示“这次不改已保存的 Key”；界面填了新 Key 才覆盖
                new_key = str(body.get("gemini_api_key") or "").strip()
                data["gemini_api_key"] = new_key if new_key else prev.get("gemini_api_key", "")
            elif provider == "adc":
                data["gemini_model"] = str(body.get("gemini_model") or "gemini-4-hydrogen").strip() or "gemini-4-hydrogen"
                data["gemini_api_key"] = prev.get("gemini_api_key", "")
            else:
                data["openai_model"] = str(body.get("openai_model") or "").strip()
                data["openai_base_url"] = str(body.get("openai_base_url") or "https://api.openai.com/v1").strip() or "https://api.openai.com/v1"
                if not data["openai_base_url"].startswith(("http://", "https://")):
                    return self.send_json({"error": "Base URL 要以 http:// 或 https:// 开头"}, 400)
                new_key = str(body.get("openai_api_key") or "").strip()
                data["openai_api_key"] = new_key if new_key else prev.get("openai_api_key", "")
            save_planner_file(data)
            return self.send_json(mask_planner_config())
        if path == "/api/planner-test":
            # 用一段测试文本真的调一次模型（很小的一次调用），成功才算接通
            try:
                result = plan_visuals([{"text": "这是一段测试文本，用来检查分镜模型能不能接通。",
                                        "dur": 3, "file": "04-whiteboard.html"}], mode="model")
            except PlannerError as e:
                status = 504 if e.code == "planner_timeout" else (
                    502 if e.code in ("planner_unavailable", "planner_network") else 400)
                return self.send_json({"error": e.reason, "error_code": e.code,
                                       "reason": e.reason, "next_steps": e.next_steps}, status)
            except ValueError as e:
                return self.send_json({"error": str(e)}, 400)
            n_model = sum(1 for s in result.get("scenes", []) if s.get("source") == "model")
            return self.send_json({"ok": True, "provider": result["provider"],
                                   "model": result["model"],
                                   "model_scenes": n_model,
                                   "total_scenes": len(result.get("scenes", []))})
        if path == "/api/fish-test":
            # 只做一次很短的试配音，验证 Fish 配音能不能接通；不保存任何音频
            try:
                return self.send_json(_fish_test())
            except ValueError as e:
                return self.send_json({"error": str(e)}, 400)
        if path == "/api/jobs":
            body = self.read_json()
            kind = body.get("kind")
            if kind not in JOB_KINDS:
                return self.send_json({"error": "unknown kind: %s" % kind}, 400)
            jid = uuid.uuid4().hex[:12]
            with JOBS_LOCK:
                JOBS[jid] = {"job_id": jid, "kind": kind, "status": "running",
                             "log": [], "result": None, "error": None,
                             "progress": {"done": 0, "total": 0, "label": ""},
                             "params": body.get("params") or {},
                             "created": time.time()}
            threading.Thread(target=job_runner, args=(jid,), daemon=True).start()
            return self.send_json({"job_id": jid})
        if path == "/api/projects":
            body = self.read_json()
            try:
                return self.send_json(create_project(body.get("name") or ""))
            except ValueError as e:
                return self.send_json({"error": str(e)}, 400)
        if path.startswith("/api/projects/"):
            parts = [x for x in path.split("/") if x]
            if len(parts) == 3:
                pid = parts[2]
                body = self.read_json()
                try:
                    data = load_project(pid)
                except ValueError as e:
                    return self.send_json({"error": str(e)}, 404)
                # 只许改这些字段，id、folder、created 不许动
                for k in ("name", "theme", "font", "aspect", "fps", "mode",
                          "showcaseSource", "showcaseStyleOverrides",
                          "showcaseSegLen", "showcaseMaxRounds", "script",
                          "segLen", "segCount", "card", "music", "segments", "audio", "narration", "scenes", "filmParts",
                          "fishVoiceId", "dubSource"):
                    if k in body:
                        data[k] = body[k]
                return self.send_json(save_project(pid, data))
            return self.send_json({"error": "not found"}, 404)
        if path == "/api/generate-script":
            body = self.read_json()
            try:
                return self.send_json(generate_script(
                    body.get("topic") or "", body.get("scenes")))
            except PlannerError as e:
                # 模型不通：明确报错，不静默回落、不给本地拼凑的稿子
                status = 504 if e.code == "planner_timeout" else (
                    502 if e.code in ("planner_unavailable", "planner_network") else 400)
                return self.send_json({"error": e.reason, "error_code": e.code,
                                       "reason": e.reason, "next_steps": e.next_steps}, status)
            except ValueError as e:
                code, reason = classify_planner_error(e)
                return self.send_json({"error": reason, "error_code": code,
                                       "reason": reason,
                                       "next_steps": _planner_next_steps(code)}, 400)
        if path == "/api/plan-visuals":
            body = self.read_json()
            mode = str(body.get("mode") or "model").strip()
            if mode not in ("model", "local"):
                return self.send_json({"error": "mode 必须是 model 或 local",
                                       "error_code": "planner_invalid_input",
                                       "reason": "mode 必须是 model 或 local",
                                       "next_steps": ["刷新页面再点一次一键生成。"]}, 400)
            try:
                return self.send_json(plan_visuals(
                    body.get("rounds") or body.get("segments"), mode=mode))
            except PlannerError as e:
                # model 模式失败：明确报错，不自动回落 local
                status = 504 if e.code == "planner_timeout" else (
                    502 if e.code in ("planner_unavailable", "planner_network") else 400)
                return self.send_json({"error": e.reason, "error_code": e.code,
                                       "reason": e.reason, "next_steps": e.next_steps,
                                       "mode": mode}, status)
            except ValueError as e:
                code, reason = classify_planner_error(e)
                return self.send_json({"error": reason, "error_code": code,
                                       "reason": reason,
                                       "next_steps": _planner_next_steps(code),
                                       "mode": mode}, 400)
        if path == "/api/upload":
            return self.handle_upload()
        if path == "/api/analyze":
            body = self.read_json()
            audio = body.get("audio")
            if not audio:
                return self.send_json({"error": "audio required"}, 400)
            try:
                ap = safe_join(ROOT, audio)
            except ValueError:
                return self.send_json({"error": "bad path"}, 400)
            if not os.path.isfile(ap):
                return self.send_json({"error": "audio not found"}, 404)
            try:
                return self.send_json(analyze_audio(ap))
            except Exception as e:  # noqa: BLE001
                return self.send_json({"error": str(e)}, 500)
        if path == "/api/audio/timestamps":
            # 本地上传录音的时间戳：没有逐字识别，本机只有按静音切出的说话段。
            # 把说话段写成 timestamps.json（每段 {text:"", start, end}），当本地录音
            # 的主时钟用——“按时间戳对齐分段”按它走。想拿逐字时间戳，改走 Fish 生成。
            body = self.read_json()
            audio = body.get("audio")
            if not audio:
                return self.send_json({"error": "audio required"}, 400)
            try:
                ap = safe_join(ROOT, audio)
            except ValueError:
                return self.send_json({"error": "bad path"}, 400)
            if not os.path.isfile(ap):
                return self.send_json({"error": "audio not found"}, 404)
            try:
                result = analyze_audio(ap)
            except Exception as e:  # noqa: BLE001
                return self.send_json({"error": str(e)}, 500)
            segments = [{"text": "", "start": sp["start"], "end": sp["end"]}
                        for sp in result.get("speech") or []]
            ts_data = {"duration": result.get("duration"),
                       "source": "local-upload",
                       "note": "按静音切出的说话段，不是逐字时间戳",
                       "segments": segments}
            pid = str(body.get("project_id") or "").strip()
            if pid:
                try:
                    _s, _g, _f, audio_dir = project_dirs(pid)
                    ts_path = os.path.join(audio_dir, "timestamps.json")
                    with open(ts_path, "w") as f:
                        json.dump(ts_data, f, ensure_ascii=False, indent=2)
                    ts_rel = os.path.relpath(ts_path, ROOT)
                    data = load_project(pid)
                    data["narration"] = {"duration": result.get("duration"),
                                         "segments": len(segments),
                                         "source": "local-upload",
                                         "updated": time.strftime("%Y-%m-%d %H:%M")}
                    save_project(pid, data)
                except ValueError as e:
                    return self.send_json({"error": str(e)}, 400)
            else:
                ts_path = os.path.join(WORK, "timestamps.json")
                with open(ts_path, "w") as f:
                    json.dump(ts_data, f, ensure_ascii=False, indent=2)
                ts_rel = os.path.relpath(ts_path, ROOT)
            return self.send_json({"duration": result.get("duration"),
                                   "segments": len(segments),
                                   "timestamps": ts_rel,
                                   "speech": result.get("speech")})
        if path == "/api/narration/config":
            body = self.read_json()
            cfg = os.path.join(WORK, "narration.json")
            with open(cfg, "w") as f:
                json.dump(body, f, ensure_ascii=False, indent=2)
            return self.send_json({"ok": True, "path": "work/narration.json"})
        return self.send_json({"error": "not found"}, 404)

    def handle_upload(self):
        ctype = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in ctype:
            return self.send_json({"error": "need multipart form-data"}, 400)
        boundary = ctype.split("boundary=")[-1].encode()
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n)
        # 只取第一个带 filename 的 part（part 头里还可能有 Content-Type 行，
        # 所以先找 filename，再找它后面第一个空行当数据开头）
        m = re.search(rb'filename="([^"]+)"', body)
        if not m:
            return self.send_json({"error": "no file part"}, 400)
        name = os.path.basename(m.group(1).decode("utf-8", "ignore"))
        ext = os.path.splitext(name)[1].lower()
        if ext not in ALLOWED_AUDIO:
            return self.send_json({"error": "只收音频：%s" % sorted(ALLOWED_AUDIO)}, 400)
        hdr_end = body.find(b"\r\n\r\n", m.end())
        if hdr_end < 0:
            return self.send_json({"error": "bad multipart body"}, 400)
        start = hdr_end + 4
        end = body.rfind(b"\r\n--" + boundary)
        data = body[start:end if end > start else len(body)]
        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", name) or "recording" + ext
        # 表单里带 project_id 就存进那个项目的 audio/，否则存 work/
        pm = re.search(rb'name="project_id"\r\n\r\n([^\r\n]+)', body)
        if pm:
            pid = pm.group(1).decode("utf-8", "ignore").strip()
            try:
                dest = safe_join(project_dir(pid), "audio", safe_name)
            except ValueError:
                return self.send_json({"error": "bad project"}, 400)
        else:
            dest = safe_join(WORK, safe_name)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        rel = os.path.relpath(dest, ROOT)
        return self.send_json({"ok": True, "path": rel, "name": safe_name,
                               "size": len(data)})


def startup_checks():
    """启动时自检：缺什么、怎么补，直接打印出来，别等用户渲到一半才报错。"""
    import shutil
    print("[check] Python %s" % sys.version.split()[0])
    # 各平台的安装提示不一样：别只给 brew。
    if sys.platform == "win32":
        install_hint = {"node": "装 Node ≥ 20：https://nodejs.org/ 或 winget install OpenJS.NodeJS",
                        "ffmpeg": "装 FFmpeg：winget install Gyan.FFmpeg（自带 ffprobe）",
                        "ffprobe": "装 FFmpeg（自带 ffprobe）：winget install Gyan.FFmpeg"}
    elif sys.platform == "darwin":
        install_hint = {"node": "装 Node ≥ 20：https://nodejs.org/ 或 brew install node",
                        "ffmpeg": "装 FFmpeg：brew install ffmpeg",
                        "ffprobe": "装 FFmpeg（自带 ffprobe）：brew install ffmpeg"}
    else:
        install_hint = {"node": "装 Node ≥ 20：https://nodejs.org/ 或系统包管理器",
                        "ffmpeg": "装 FFmpeg：Debian/Ubuntu 跑 sudo apt install ffmpeg",
                        "ffprobe": "装 FFmpeg（自带 ffprobe）：Debian/Ubuntu 跑 sudo apt install ffmpeg"}
    for name in ("node", "ffmpeg", "ffprobe"):
        print("[check] %-8s %s" % (name, shutil.which(name) or "缺失 → " + install_hint[name]))
    try:
        import google.genai  # noqa: F401
        print("[check] google-genai 已装（Gemini 走 SDK）")
    except ImportError:
        print("[check] google-genai 未装 → Gemini 走 REST 直连；想走 SDK 就 pip install -r requirements.txt（或 bash start.sh 借 v1 的虚拟环境）")
    try:
        import numpy, scipy  # noqa: F401
        print("[check] numpy/scipy 已装（完整编曲可用）")
    except ImportError:
        print("[check] numpy/scipy 缺失 → 配乐会回落纯鼓点；补：pip install -r requirements.txt")
    cfg = _planner_config()
    if cfg["configured"]:
        print("[check] 分镜模型已配置：%s / %s（来源：%s）" % (cfg["provider"], cfg["model"], cfg["source"]))
    else:
        print("[check] 分镜模型未配置：%s" % (cfg.get("error") or "去 Studio「设置」里选一种接入方式"))
    fcfg = _fish_config()
    if fcfg["configured"]:
        print("[check] Fish 配音已接通：%s（来源：%s）· 默认音色 %s"
              % ("已保存的 Key" if fcfg["api_key"] else "本地已登记的连接",
                 fcfg["source"], fcfg["reference_id"]))
    else:
        print("[check] Fish 配音未配置：%s" % (fcfg.get("error") or "去顶栏「模型设置」→「Fish Audio」填 Key"))


if __name__ == "__main__":
    startup_checks()
    print("Local Video Studio server on http://127.0.0.1:%d/  (Ctrl+C 停止)" % PORT)
    print("静态页面 + 渲染接口都在这一个服务上，不用再另开 http.server。")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
