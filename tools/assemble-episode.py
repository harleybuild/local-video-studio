#!/usr/bin/env python3
"""Assemble one episode from scenes.json, narration audio and timestamps.

This is deliberately a thin command-line assembler, not a timeline editor.
Whiteboard, generated-video and screen-recording assets are normalized to
silent 1920x1080/30fps scene clips. Animation scenes may instead define their
style and visual nodes in scenes.json; those are rendered locally first.
Clips are concatenated in scene order and combined with the full narration
and ASS subtitles derived from timestamps.

Action alignment MVP boundary:
  * actions[].at is validated against its scene and reported.
  * actions[].source_at may be recorded for a future warp implementation,
    but it is NOT applied by this version.  The report says so explicitly.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

WIDTH = 1920
HEIGHT = 1080
FPS = 30
SUPPORTED_TYPES = {"whiteboard", "generated_video", "screen_recording", "animation"}
STYLE_RE = re.compile(r"^\d\d-[a-z0-9-]+\.html$")
VISUAL_ICONS = {"chat", "database", "search", "chip", "answer", "generic"}
NARRATION_CANDIDATES = (
    "narration.mp3",
    "narration.wav",
    "narration.m4a",
    "narration.aac",
    "narration.flac",
    "narration.ogg",
)


class AssemblyError(RuntimeError):
    pass


@dataclass
class Scene:
    index: int
    scene_id: Any
    text: str
    start: float
    end: float
    type: str
    asset: Path | None
    source_in: float
    actions: list[dict[str, Any]]
    style: str = "01-flat-science.html"
    theme: str = "coral-noir"
    font: str = "default"
    title: str = ""
    line: str = ""
    keyword: str = ""
    visual: dict[str, Any] | None = None
    animation: dict[str, Any] | None = None
    frames: int = 0
    asset_duration: float = 0.0
    freeze_pad_seconds: float = 0.0
    normalized_path: Path | None = None

    @property
    def duration(self) -> float:
        return self.end - self.start


def run(cmd: list[str], *, cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    proc = subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if proc.returncode != 0:
        rendered = " ".join(cmd)
        raise AssemblyError(
            f"command failed ({proc.returncode}): {rendered}\n{proc.stderr.strip()}"
        )
    return proc


def require_tools() -> None:
    missing = [name for name in ("ffmpeg", "ffprobe") if shutil.which(name) is None]
    if missing:
        raise AssemblyError(f"missing required tool(s): {', '.join(missing)}")


def probe(path: Path) -> dict[str, Any]:
    proc = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames",
            "-of",
            "json",
            str(path),
        ]
    )
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise AssemblyError(f"ffprobe returned invalid JSON for {path}") from exc


def media_duration(path: Path, label: str) -> float:
    data = probe(path)
    try:
        duration = float(data["format"]["duration"])
    except (KeyError, TypeError, ValueError) as exc:
        raise AssemblyError(f"cannot determine duration of {label}: {path}") from exc
    if not math.isfinite(duration) or duration <= 0:
        raise AssemblyError(f"invalid duration for {label}: {path}")
    return duration


def has_stream(path: Path, codec_type: str) -> bool:
    return any(
        stream.get("codec_type") == codec_type
        for stream in probe(path).get("streams", [])
    )


def load_json(path: Path, label: str) -> Any:
    if not path.is_file():
        raise AssemblyError(f"{label} not found: {path}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise AssemblyError(f"cannot read {label} JSON {path}: {exc}") from exc


def as_float(value: Any, label: str) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise AssemblyError(f"{label} must be a number") from exc
    if not math.isfinite(number):
        raise AssemblyError(f"{label} must be finite")
    return number


def resolve_episode_path(episode: Path, value: Any, label: str) -> Path:
    if not isinstance(value, str) or not value.strip():
        raise AssemblyError(f"{label} must be a non-empty path string")
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = episode / path
    return path.resolve()


def parse_visual(raw: Any, scene_id: Any, duration: float) -> dict[str, Any]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise AssemblyError(f"scene {scene_id} visual must be an object")
    raw_nodes = raw.get("nodes", [])
    if not isinstance(raw_nodes, list) or len(raw_nodes) > 5:
        raise AssemblyError(f"scene {scene_id} visual.nodes must be a list of at most 5 nodes")
    nodes: list[dict[str, Any]] = []
    for node_index, node in enumerate(raw_nodes, start=1):
        if not isinstance(node, dict):
            raise AssemblyError(f"scene {scene_id} visual node {node_index} must be an object")
        icon = str(node.get("icon") or "generic")
        if icon not in VISUAL_ICONS:
            raise AssemblyError(
                f"scene {scene_id} visual node {node_index} icon must be one of "
                f"{sorted(VISUAL_ICONS)}; got {icon!r}"
            )
        label = str(node.get("label") or "").strip()
        if not label:
            raise AssemblyError(f"scene {scene_id} visual node {node_index} label is required")
        checked: dict[str, Any] = {
            "icon": icon,
            "label": label[:12],
            "sub": str(node.get("sub") or "").strip()[:16],
        }
        if "at" in node and node["at"] is not None:
            at = as_float(node["at"], f"scene {scene_id} visual node {node_index} at")
            if at < 0 or at > duration:
                raise AssemblyError(
                    f"scene {scene_id} visual node {node_index} at={at:.3f} "
                    f"is outside scene duration 0..{duration:.3f}"
                )
            checked["at"] = at
        if "value" in node and node["value"] is not None:
            checked["value"] = as_float(
                node["value"], f"scene {scene_id} visual node {node_index} value"
            )
        nodes.append(checked)
    layout = str(raw.get("layout") or "flow")
    if layout not in {"flow", "compare", "hub", "timeline", "stack", "bars"}:
        raise AssemblyError(f"scene {scene_id} visual.layout is invalid: {layout!r}")
    raw_edges = raw.get("edges") or []
    if not isinstance(raw_edges, list) or len(raw_edges) > 12:
        raise AssemblyError(f"scene {scene_id} visual.edges must be a list of at most 12 edges")
    edges: list[dict[str, Any]] = []
    for edge_index, edge in enumerate(raw_edges, start=1):
        if not isinstance(edge, dict):
            raise AssemblyError(f"scene {scene_id} visual edge {edge_index} must be an object")
        try:
            frm, to = int(edge.get("from")), int(edge.get("to"))
        except (TypeError, ValueError) as exc:
            raise AssemblyError(
                f"scene {scene_id} visual edge {edge_index} from/to must be node indexes"
            ) from exc
        if not (0 <= frm < len(nodes) and 0 <= to < len(nodes)) or frm == to:
            raise AssemblyError(
                f"scene {scene_id} visual edge {edge_index} indexes out of range"
            )
        edges.append({"from": frm, "to": to, "label": str(edge.get("label") or "").strip()[:12]})
    return {
        "kind": str(raw.get("kind") or "generic")[:32],
        "layout": layout,
        "title": str(raw.get("title") or "").strip()[:24],
        "keyword": str(raw.get("keyword") or "").strip()[:16],
        "nodes": nodes,
        "edges": edges,
    }


def parse_scenes(raw: Any, episode: Path) -> list[Scene]:
    if isinstance(raw, dict):
        raw_scenes = raw.get("scenes")
    else:
        raw_scenes = raw
    if not isinstance(raw_scenes, list) or not raw_scenes:
        raise AssemblyError("scenes.json must contain a non-empty scene list")

    scenes: list[Scene] = []
    for index, item in enumerate(raw_scenes, start=1):
        if not isinstance(item, dict):
            raise AssemblyError(f"scene {index} must be an object")
        scene_id = item.get("scene", index)
        start = as_float(item.get("start"), f"scene {scene_id} start")
        end = as_float(item.get("end"), f"scene {scene_id} end")
        if start < 0 or end <= start:
            raise AssemblyError(
                f"scene {scene_id} must satisfy 0 <= start < end; got {start}..{end}"
            )
        scene_type = item.get("type")
        if scene_type not in SUPPORTED_TYPES:
            raise AssemblyError(
                f"scene {scene_id} type must be one of {sorted(SUPPORTED_TYPES)}; "
                f"got {scene_type!r}"
            )
        animation = item.get("animation") or {}
        if not isinstance(animation, dict):
            raise AssemblyError(f"scene {scene_id} animation must be an object")
        visual = parse_visual(item.get("visual"), scene_id, end - start)
        style = str(item.get("style") or animation.get("style") or "01-flat-science.html")
        if scene_type == "animation" and not STYLE_RE.match(style):
            raise AssemblyError(f"scene {scene_id} style is invalid: {style!r}")
        asset_value = item.get("asset")
        if asset_value:
            asset = resolve_episode_path(episode, asset_value, f"scene {scene_id} asset")
            if not asset.is_file():
                raise AssemblyError(f"scene {scene_id} asset not found: {asset}")
        elif scene_type == "animation":
            asset = None
            style_path = Path(__file__).resolve().parent.parent / "styles" / style
            if not style_path.is_file():
                raise AssemblyError(f"scene {scene_id} style not found: {style}")
            if not visual.get("nodes") and not str(item.get("text", "")).strip():
                raise AssemblyError(
                    f"scene {scene_id} animation needs visual.nodes or text"
                )
        else:
            asset = resolve_episode_path(episode, asset_value, f"scene {scene_id} asset")
            if not asset.is_file():
                raise AssemblyError(f"scene {scene_id} asset not found: {asset}")
        source_in = as_float(item.get("source_in", 0.0), f"scene {scene_id} source_in")
        if source_in < 0:
            raise AssemblyError(f"scene {scene_id} source_in must be >= 0")

        actions = item.get("actions", [])
        if actions is None:
            actions = []
        if not isinstance(actions, list):
            raise AssemblyError(f"scene {scene_id} actions must be a list")
        checked_actions: list[dict[str, Any]] = []
        for action_index, action in enumerate(actions, start=1):
            if not isinstance(action, dict):
                raise AssemblyError(
                    f"scene {scene_id} action {action_index} must be an object"
                )
            if "at" not in action:
                raise AssemblyError(
                    f"scene {scene_id} action {action_index} is missing at"
                )
            at = as_float(
                action["at"], f"scene {scene_id} action {action_index} at"
            )
            # Allow a tiny representation epsilon, but not a real range error.
            if at < start - 1e-6 or at > end + 1e-6:
                raise AssemblyError(
                    f"scene {scene_id} action {action.get('action', action_index)!r} "
                    f"at={at:.3f} is outside scene range {start:.3f}..{end:.3f}"
                )
            checked = dict(action)
            checked["at"] = min(max(at, start), end)
            if "source_at" in checked:
                source_at = as_float(
                    checked["source_at"],
                    f"scene {scene_id} action {action_index} source_at",
                )
                if source_at < 0:
                    raise AssemblyError(
                        f"scene {scene_id} action {action_index} source_at must be >= 0"
                    )
                checked["source_at"] = source_at
            checked_actions.append(checked)

        scenes.append(
            Scene(
                index=index,
                scene_id=scene_id,
                text=str(item.get("text", "")),
                start=start,
                end=end,
                type=scene_type,
                asset=asset,
                source_in=source_in,
                actions=checked_actions,
                style=style,
                theme=str(item.get("theme") or animation.get("theme") or "coral-noir"),
                font=str(item.get("font") or animation.get("font") or "default"),
                title=str(item.get("title") or visual.get("title") or ""),
                line=str(item.get("line") or visual.get("title") or item.get("title") or ""),
                keyword=str(item.get("keyword") or visual.get("keyword") or ""),
                visual=visual,
                animation=animation,
            )
        )

    scenes.sort(key=lambda scene: scene.start)
    for previous, current in zip(scenes, scenes[1:]):
        if current.start < previous.end - 1e-6:
            raise AssemblyError(
                f"scenes overlap: scene {previous.scene_id} ends at {previous.end:.3f}, "
                f"scene {current.scene_id} starts at {current.start:.3f}"
            )
    return scenes


def frame_at(seconds: float) -> int:
    return int(round(seconds * FPS))


def assign_frames(
    scenes: list[Scene], narration_duration: float
) -> tuple[list[tuple[str, int, Scene | None]], list[str]]:
    """Return timeline pieces: (kind, frames, scene-or-None-for-black)."""
    warnings: list[str] = []
    total_frames = max(1, frame_at(narration_duration))
    timeline_end = scenes[-1].end
    if abs(timeline_end - narration_duration) > 1.0 / FPS:
        if timeline_end < narration_duration:
            warnings.append(
                "scenes end before narration; the last scene is freeze-extended "
                f"by {narration_duration - timeline_end:.3f}s"
            )
        else:
            warnings.append(
                "scenes end after narration; the assembled video is trimmed to "
                f"the narration duration ({narration_duration:.3f}s)"
            )

    pieces: list[tuple[str, int, Scene | None]] = []
    cursor_frame = 0
    for scene in scenes:
        start_frame = min(total_frames, frame_at(scene.start))
        end_frame = min(total_frames, frame_at(scene.end))
        if scene is scenes[-1]:
            # Narration is the master clock.  Extend or trim only the tail.
            end_frame = total_frames
        if start_frame > cursor_frame:
            pieces.append(("black_gap", start_frame - cursor_frame, None))
            warnings.append(
                f"gap before scene {scene.scene_id} filled with black frames"
            )
        scene.frames = max(0, end_frame - start_frame)
        if scene.frames == 0:
            warnings.append(
                f"scene {scene.scene_id} has no frames after narration-duration trimming"
            )
        else:
            pieces.append(("scene", scene.frames, scene))
        cursor_frame = max(cursor_frame, end_frame)

    if cursor_frame < total_frames:
        pieces.append(("black_gap", total_frames - cursor_frame, None))
    return pieces, warnings


def render_animation_scene(scene: Scene, output: Path) -> None:
    """Render an animation scene from its scenes.json visual specification."""
    tool_root = Path(__file__).resolve().parent.parent
    node = shutil.which("node")
    if not node:
        raise AssemblyError("node is required to render animation scenes")
    duration = scene.frames / FPS
    visual = scene.visual or {}
    title = scene.keyword or visual.get("keyword") or scene.title or "动画场景"
    line = scene.line or visual.get("title") or scene.title or title
    params = {
        "style": scene.style,
        "theme": scene.theme,
        "font": scene.font,
        "text": scene.text,
        "title": title,
        "line": line,
        "index": f"{scene.index:02d}",
        "duration": f"{duration:.6f}",
        "visual": json.dumps(visual, ensure_ascii=False),
        "caption": "0",
    }
    page = "pages/text-style.html?" + urlencode(params)
    output.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            node,
            str(tool_root / "tools" / "render-segment.mjs"),
            "--page",
            page,
            "--out",
            str(output),
            "--duration",
            f"{duration:.6f}",
            "--fps",
            str(FPS),
            "--root",
            str(tool_root),
        ],
        cwd=tool_root,
    )
    scene.asset = output
    scene.source_in = 0.0


def normalize_scene(scene: Scene, output: Path) -> None:
    if scene.asset is None:
        raise AssemblyError(f"scene {scene.scene_id} has no asset to normalize")
    scene.asset_duration = media_duration(scene.asset, f"scene {scene.scene_id} asset")
    if not has_stream(scene.asset, "video"):
        raise AssemblyError(f"scene {scene.scene_id} asset has no video stream: {scene.asset}")
    if scene.source_in >= scene.asset_duration:
        raise AssemblyError(
            f"scene {scene.scene_id} source_in={scene.source_in:.3f} is at or beyond "
            f"asset duration {scene.asset_duration:.3f}: {scene.asset}"
        )
    available = scene.asset_duration - scene.source_in
    target_seconds = scene.frames / FPS
    scene.freeze_pad_seconds = max(0.0, target_seconds - available)

    # tpad clones the final frame when the source runs out; trim then makes
    # the result frame-exact.  Scale/pad preserves the whole source image.
    video_filter = ",".join(
        [
            f"fps={FPS}",
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease",
            f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2:black",
            "setsar=1",
            f"tpad=stop_mode=clone:stop_duration={target_seconds + 1:.6f}",
            f"trim=end_frame={scene.frames}",
            f"setpts=N/({FPS}*TB)",
            "format=yuv420p",
        ]
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{scene.source_in:.6f}",
            "-i",
            str(scene.asset),
            "-vf",
            video_filter,
            "-frames:v",
            str(scene.frames),
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-r",
            str(FPS),
            "-video_track_timescale",
            str(FPS),
            str(output),
        ]
    )
    scene.normalized_path = output


def normalize_black(frames: int, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"color=c=black:s={WIDTH}x{HEIGHT}:r={FPS}",
            "-frames:v",
            str(frames),
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-video_track_timescale",
            str(FPS),
            str(output),
        ]
    )


def parse_timestamps(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, dict):
        segments = raw.get("segments")
        if segments is None:
            segments = raw.get("timestamps")
    else:
        segments = raw
    if not isinstance(segments, list) or not segments:
        raise AssemblyError(
            "timestamps.json must contain a non-empty segments list "
            "({text,start,end} items)"
        )

    parsed: list[dict[str, Any]] = []
    for index, item in enumerate(segments, start=1):
        if not isinstance(item, dict):
            raise AssemblyError(f"timestamp segment {index} must be an object")
        text = item.get("text", item.get("word", item.get("char", "")))
        start = as_float(
            item.get("start", item.get("start_time")),
            f"timestamp segment {index} start",
        )
        end = as_float(
            item.get("end", item.get("end_time")), f"timestamp segment {index} end"
        )
        if start < 0 or end <= start:
            raise AssemblyError(
                f"timestamp segment {index} must satisfy 0 <= start < end"
            )
        parsed.append({"text": str(text), "start": start, "end": end})
    parsed.sort(key=lambda segment: segment["start"])
    return parsed


def subtitle_cues(segments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Group per-character Fish segments into readable sentence cues."""
    cues: list[dict[str, Any]] = []
    current: list[dict[str, Any]] = []
    sentence_end = set("。！？!?；;")
    soft_end = set("，,、：:")

    def flush() -> None:
        if not current:
            return
        text = "".join(segment["text"] for segment in current).strip()
        if text:
            cues.append(
                {
                    "text": text,
                    "start": current[0]["start"],
                    "end": current[-1]["end"],
                }
            )
        current.clear()

    for index, segment in enumerate(segments):
        current.append(segment)
        text = "".join(item["text"] for item in current).strip()
        next_segment = segments[index + 1] if index + 1 < len(segments) else None
        gap = (
            next_segment["start"] - segment["end"] if next_segment is not None else 0.0
        )
        last_char = segment["text"].strip()[-1:] 
        if last_char in sentence_end:
            flush()
        elif gap > 0.7:
            flush()
        elif len(text) >= 20 and (last_char in soft_end or gap > 0.25):
            flush()
        elif len(text) >= 28:
            flush()
    flush()

    # Avoid zero-length/overlapping cues after grouping and rounding.
    for index, cue in enumerate(cues):
        if cue["end"] <= cue["start"]:
            cue["end"] = cue["start"] + 0.3
        if index + 1 < len(cues) and cue["end"] > cues[index + 1]["start"]:
            cue["end"] = max(cue["start"] + 0.1, cues[index + 1]["start"])
    return cues


def ass_time(seconds: float) -> str:
    centiseconds = int(round(max(0.0, seconds) * 100))
    hours, remainder = divmod(centiseconds, 360000)
    minutes, remainder = divmod(remainder, 6000)
    secs, centis = divmod(remainder, 100)
    return f"{hours}:{minutes:02d}:{secs:02d}.{centis:02d}"


def ass_escape(text: str) -> str:
    return (
        text.replace("\\", r"\\")
        .replace("{", r"\{")
        .replace("}", r"\}")
        .replace("\r", " ")
        .replace("\n", r"\N")
    )


def write_ass(
    cues: list[dict[str, Any]], output: Path, font: str, font_size: int
) -> None:
    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {WIDTH}",
        f"PlayResY: {HEIGHT}",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        (
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, "
            "OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, "
            "ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
            "Alignment, MarginL, MarginR, MarginV, Encoding"
        ),
        (
            f"Style: Default,{font},{font_size},&H00FFFFFF,&H0000FFFF,"
            "&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,4,1,2,90,90,64,1"
        ),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for cue in cues:
        lines.append(
            "Dialogue: 0,"
            f"{ass_time(cue['start'])},{ass_time(cue['end'])},"
            f"Default,,0,0,0,,{ass_escape(cue['text'])}"
        )
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(lines) + "\n", encoding="utf-8")


def ffmpeg_filter_path(path: Path) -> str:
    # The ass filter value is parsed twice by FFmpeg; escape the characters
    # that are special in filter arguments.
    value = str(path)
    return (
        value.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("[", "\\[")
        .replace("]", "\\]")
        .replace(",", "\\,")
        .replace(";", "\\;")
    )


def concat_and_mux(
    segment_paths: list[Path],
    narration: Path,
    subtitles: Path,
    output: Path,
    narration_duration: float,
    burn_subtitles: bool,
    work_dir: Path,
) -> None:
    concat_list = work_dir / "concat.txt"
    concat_list.write_text(
        "".join(
            "file '" + str(path).replace("'", "'\\''") + "'\n"
            for path in segment_paths
        ),
        encoding="utf-8",
    )
    temp_output = output.with_name(output.stem + ".tmp" + output.suffix)
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(concat_list),
        "-i",
        str(narration),
    ]
    if burn_subtitles:
        cmd += ["-vf", f"ass={ffmpeg_filter_path(subtitles)}"]
    cmd += [
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-t",
        f"{narration_duration:.6f}",
        "-movflags",
        "+faststart",
        str(temp_output),
    ]
    output.parent.mkdir(parents=True, exist_ok=True)
    run(cmd)
    temp_output.replace(output)


def extract_frame(video: Path, at: float, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{max(0.0, at):.6f}",
            "-i",
            str(video),
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(output),
        ]
    )


def make_contact_sheet(frames: list[Path], output: Path) -> Path | None:
    if not frames:
        return None
    cols = min(4, len(frames))
    rows = math.ceil(len(frames) / cols)
    # Build one input per frame and tile them; this avoids depending on PIL.
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for frame in frames:
        cmd += ["-i", str(frame)]
    scale_parts = [
        f"[{index}:v]scale=480:270:force_original_aspect_ratio=decrease,"
        f"pad=480:270:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v{index}]"
        for index in range(len(frames))
    ]
    scaled_labels = "".join(f"[v{index}]" for index in range(len(frames)))
    filter_graph = ";".join(scale_parts) + ";" + (
        f"{scaled_labels}concat=n={len(frames)}:v=1:a=0,"
        f"tile={cols}x{rows}:margin=0:padding=0[init];"
        f"color=c=black:s={cols * 480}x{rows * 270}[bg];"
        "[bg][init]overlay=0:0[out]"
    )
    cmd += ["-filter_complex", filter_graph, "-map", "[out]", "-frames:v", "1", str(output)]
    run(cmd)
    return output


def find_narration(episode: Path, requested: str | None) -> Path:
    if requested:
        path = resolve_episode_path(episode, requested, "narration")
        if not path.is_file():
            raise AssemblyError(f"narration audio not found: {path}")
        return path
    for name in NARRATION_CANDIDATES:
        path = episode / name
        if path.is_file():
            return path.resolve()
    raise AssemblyError(
        "narration audio not found; expected one of "
        + ", ".join(NARRATION_CANDIDATES)
        + " or pass --narration"
    )


def output_path(episode: Path, requested: str, label: str) -> Path:
    return resolve_episode_path(episode, requested, label)


def assemble(args: argparse.Namespace) -> dict[str, Any]:
    require_tools()
    episode = Path(args.episode).expanduser().resolve()
    if not episode.is_dir():
        raise AssemblyError(f"episode directory not found: {episode}")

    scenes_path = resolve_episode_path(episode, args.scenes, "scenes")
    timestamps_path = resolve_episode_path(episode, args.timestamps, "timestamps")
    narration = find_narration(episode, args.narration)
    final_output = output_path(episode, args.output, "output")
    subtitles_output = output_path(episode, args.subtitles, "subtitles")
    report_output = output_path(episode, args.report, "report")
    check_dir = output_path(episode, args.check_dir, "check-dir")
    work_dir = output_path(episode, args.work_dir, "work-dir")

    scenes = parse_scenes(load_json(scenes_path, "scenes"), episode)
    timestamp_segments = parse_timestamps(load_json(timestamps_path, "timestamps"))
    narration_duration = media_duration(narration, "narration")
    if not has_stream(narration, "audio"):
        raise AssemblyError(f"narration has no audio stream: {narration}")

    pieces, warnings = assign_frames(scenes, narration_duration)
    work_dir.mkdir(parents=True, exist_ok=True)
    segment_dir = work_dir / "segments"
    segment_paths: list[Path] = []

    for piece_index, (kind, frames, scene) in enumerate(pieces, start=1):
        if kind == "scene" and scene is not None:
            segment_path = segment_dir / f"{piece_index:03d}-scene-{scene.scene_id}.mp4"
            if scene.type == "animation" and scene.asset is None:
                rendered_path = work_dir / "rendered" / f"{piece_index:03d}-scene-{scene.scene_id}.mp4"
                render_animation_scene(scene, rendered_path)
            normalize_scene(scene, segment_path)
        else:
            segment_path = segment_dir / f"{piece_index:03d}-black-gap.mp4"
            normalize_black(frames, segment_path)
        segment_paths.append(segment_path)

    cues = subtitle_cues(timestamp_segments)
    write_ass(cues, subtitles_output, args.font, args.font_size)
    concat_and_mux(
        segment_paths,
        narration,
        subtitles_output,
        final_output,
        narration_duration,
        burn_subtitles=not args.no_burn_subtitles,
        work_dir=work_dir,
    )

    # Check frames: one near each scene midpoint and one at each action.
    check_frames: list[dict[str, Any]] = []
    frame_paths: list[Path] = []
    max_frame_time = max(0.0, narration_duration - 1.0 / FPS)
    for scene in scenes:
        if scene.frames <= 0:
            continue
        midpoint = min(max_frame_time, (scene.start + min(scene.end, narration_duration)) / 2)
        frame_path = check_dir / f"scene-{scene.scene_id}-midpoint.jpg"
        extract_frame(final_output, midpoint, frame_path)
        frame_paths.append(frame_path)
        check_frames.append(
            {
                "kind": "scene_midpoint",
                "scene": scene.scene_id,
                "at": round(midpoint, 6),
                "path": str(frame_path),
            }
        )
        for action_index, action in enumerate(scene.actions, start=1):
            at = min(max_frame_time, float(action["at"]))
            action_frame = (
                check_dir
                / f"scene-{scene.scene_id}-action-{action_index}-{action.get('action', 'action')}.jpg"
            )
            # Keep the generated filename filesystem-friendly.
            safe_name = "".join(
                char if char.isalnum() or char in "-_." else "-"
                for char in action_frame.name
            )
            action_frame = check_dir / safe_name
            extract_frame(final_output, at, action_frame)
            frame_paths.append(action_frame)
            check_frames.append(
                {
                    "kind": "action",
                    "scene": scene.scene_id,
                    "action": action.get("action"),
                    "cue_word": action.get("cue_word"),
                    "at": round(float(action["at"]), 6),
                    "path": str(action_frame),
                }
            )

    contact_sheet = make_contact_sheet(frame_paths, check_dir / "contact-sheet.jpg")
    final_probe = probe(final_output)
    video_stream = next(
        (
            stream
            for stream in final_probe.get("streams", [])
            if stream.get("codec_type") == "video"
        ),
        {},
    )
    final_duration = media_duration(final_output, "final output")

    action_report: list[dict[str, Any]] = []
    source_at_recorded = False
    for scene in scenes:
        for action in scene.actions:
            if "source_at" in action:
                source_at_recorded = True
            action_report.append(
                {
                    "scene": scene.scene_id,
                    "action": action.get("action"),
                    "cue_word": action.get("cue_word"),
                    "target_at": action["at"],
                    "offset_from_scene_start": round(action["at"] - scene.start, 6),
                    "source_at": action.get("source_at"),
                    "source_at_applied": False,
                }
            )
    if source_at_recorded:
        warnings.append(
            "actions[].source_at was recorded but not applied: existing-recording "
            "node speed-warping is not implemented in this MVP"
        )

    report = {
        "episode": str(episode),
        "inputs": {
            "scenes": str(scenes_path),
            "narration": str(narration),
            "timestamps": str(timestamps_path),
        },
        "output": str(final_output),
        "subtitles": str(subtitles_output),
        "subtitles_burned": not args.no_burn_subtitles,
        "narration_duration": narration_duration,
        "final_duration": final_duration,
        "duration_delta": round(final_duration - narration_duration, 6),
        "video": {
            "width": video_stream.get("width"),
            "height": video_stream.get("height"),
            "codec": video_stream.get("codec_name"),
            "r_frame_rate": video_stream.get("r_frame_rate"),
            "avg_frame_rate": video_stream.get("avg_frame_rate"),
            "nb_frames": video_stream.get("nb_frames"),
        },
        "scenes": [
            {
                "scene": scene.scene_id,
                "type": scene.type,
                "text": scene.text,
                "start": scene.start,
                "end": scene.end,
                "frames": scene.frames,
                "asset": str(scene.asset) if scene.asset else None,
                "style": scene.style if scene.type == "animation" else None,
                "visual": scene.visual,
                "animation": scene.animation,
                "asset_duration": scene.asset_duration,
                "source_in": scene.source_in,
                "freeze_pad_seconds": round(scene.freeze_pad_seconds, 6),
                "normalized_segment": str(scene.normalized_path)
                if scene.normalized_path
                else None,
            }
            for scene in scenes
        ],
        "actions": action_report,
        "subtitle_cues": cues,
        "check_frames": check_frames,
        "contact_sheet": str(contact_sheet) if contact_sheet else None,
        "warnings": warnings,
        "limitations": [
            "Existing-recording action-node speed-warping is not implemented; "
            "source_at is validated/recorded only.",
            "No background-music mixing or transitions in this MVP.",
            "Assets are letterboxed/padded to 1920x1080 rather than cropped.",
        ],
    }
    report_output.parent.mkdir(parents=True, exist_ok=True)
    report_output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Assemble scenes.json + narration + timestamps.json into final.mp4 "
            "(1920x1080, 30fps, ASS subtitles)."
        )
    )
    parser.add_argument("episode", help="episode directory")
    parser.add_argument("--scenes", default="scenes.json", help="scenes JSON path")
    parser.add_argument(
        "--narration",
        default=None,
        help="narration audio path (default: narration.mp3/wav/m4a/... in episode)",
    )
    parser.add_argument(
        "--timestamps", default="timestamps.json", help="timestamps JSON path"
    )
    parser.add_argument("--output", default="final.mp4", help="final MP4 path")
    parser.add_argument(
        "--subtitles", default="subtitles.ass", help="ASS subtitle output path"
    )
    parser.add_argument(
        "--no-burn-subtitles",
        action="store_true",
        help="write subtitles.ass but do not burn it into final.mp4",
    )
    parser.add_argument(
        "--report", default="assembly-report.json", help="check report JSON path"
    )
    parser.add_argument(
        "--check-dir", default="check-frames", help="check-frame output directory"
    )
    parser.add_argument(
        "--work-dir",
        default=".assemble",
        help="normalized segment work directory",
    )
    parser.add_argument(
        "--font", default="Noto Sans CJK SC", help="ASS subtitle font family"
    )
    parser.add_argument("--font-size", type=int, default=54, help="ASS font size")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.font_size <= 0:
        parser.error("--font-size must be positive")
    try:
        report = assemble(args)
    except AssemblyError as exc:
        print(f"assemble-episode: {exc}", file=sys.stderr)
        return 1
    print(f"wrote {report['output']}")
    print(f"wrote {report['subtitles']}")
    print(f"check frames: {report['contact_sheet']}")
    for warning in report["warnings"]:
        print(f"warning: {warning}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
