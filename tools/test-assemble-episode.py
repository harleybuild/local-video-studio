#!/usr/bin/env python3
"""Self-contained smoke test for tools/assemble-episode.py.

Generates an animation scene from a visual specification plus screen-recording
and generated-video assets, a 6-second narration tone and per-character timestamps,
then runs the assembler and verifies the result with ffprobe and pixels.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


def run(cmd: list[str], *, expect_success: bool = True) -> subprocess.CompletedProcess[str]:
    proc = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if expect_success and proc.returncode != 0:
        raise RuntimeError(
            f"command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr}"
        )
    return proc


def make_asset(path: Path, color: str, label: str, duration: float, size: str) -> None:
    # Text sits in the middle so bottom-region white pixels in the final
    # frames can be attributed to burned subtitles.
    drawtext = (
        "drawtext=font='Noto Sans CJK SC':"
        f"text='{label}':fontsize=72:fontcolor=white:"
        "x=(w-text_w)/2:y=(h-text_h)/2"
    )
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
            f"color=c={color}:s={size}:r=24:d={duration}",
            "-vf",
            drawtext,
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ]
    )


def probe(path: Path) -> dict:
    proc = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-count_frames",
            "-show_entries",
            "format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate,nb_read_frames",
            "-of",
            "json",
            str(path),
        ]
    )
    return json.loads(proc.stdout)


def extract_ppm(video: Path, at: float, output: Path) -> tuple[int, int, bytes]:
    run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            str(at),
            "-i",
            str(video),
            "-frames:v",
            "1",
            "-vf",
            "scale=480:270",
            str(output),
        ]
    )
    data = output.read_bytes()
    # Parse a binary P6 PPM header (whitespace/comments, then raster).
    tokens: list[bytes] = []
    pos = 0
    while len(tokens) < 4:
        while pos < len(data) and data[pos : pos + 1].isspace():
            pos += 1
        if data[pos : pos + 1] == b"#":
            while pos < len(data) and data[pos : pos + 1] not in b"\r\n":
                pos += 1
            continue
        start = pos
        while pos < len(data) and not data[pos : pos + 1].isspace():
            pos += 1
        tokens.append(data[start:pos])
    pos += 1  # single whitespace after maxval
    if tokens[0] != b"P6":
        raise RuntimeError(f"unexpected PPM magic in {output}: {tokens[0]!r}")
    width, height = int(tokens[1]), int(tokens[2])
    return width, height, data[pos : pos + width * height * 3]


def pixel_stats(width: int, height: int, raster: bytes) -> dict:
    def avg(x0: int, x1: int, y0: int, y1: int) -> tuple[float, float, float]:
        totals = [0, 0, 0]
        count = 0
        for y in range(y0, y1):
            row = y * width * 3
            for x in range(x0, x1):
                offset = row + x * 3
                totals[0] += raster[offset]
                totals[1] += raster[offset + 1]
                totals[2] += raster[offset + 2]
                count += 1
        return tuple(total / count for total in totals)  # type: ignore[return-value]

    # Corner patch avoids the centred label text.
    corner = avg(5, 45, 5, 45)
    # Count near-white pixels in the subtitle band.
    white = 0
    band_pixels = 0
    for y in range(int(height * 0.82), height - 4):
        row = y * width * 3
        for x in range(int(width * 0.15), int(width * 0.85)):
            offset = row + x * 3
            band_pixels += 1
            if raster[offset] > 210 and raster[offset + 1] > 210 and raster[offset + 2] > 210:
                white += 1
    return {
        "corner_rgb": [round(value, 1) for value in corner],
        "subtitle_band_white_pixels": white,
        "subtitle_band_pixels": band_pixels,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--workdir",
        type=Path,
        default=Path("/tmp/auto-video-assemble-test"),
        help="test episode directory (recreated)",
    )
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    episode = args.workdir.resolve()
    if episode.exists():
        shutil.rmtree(episode)
    (episode / "assets").mkdir(parents=True)
    (episode / "segments").mkdir()

    # Scene 2 asset is longer and starts at source_in=0.5.
    make_asset(episode / "assets/screen-recording.mp4", "green", "SCREEN", 3.0, "1600x900")
    # Scene 3 asset is shorter than its slot too.
    make_asset(episode / "assets/demo.mp4", "red", "DEMO", 1.0, "960x540")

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
            "sine=frequency=440:sample_rate=48000:duration=6",
            "-c:a",
            "pcm_s16le",
            str(episode / "narration.wav"),
        ]
    )

    sentences = ["第一场是白板演示。", "第二场是录屏操作。", "第三场是生成视频。"]
    segments = []
    for scene_index, sentence in enumerate(sentences):
        start = scene_index * 2.0
        step = 2.0 / len(sentence)
        for char_index, char in enumerate(sentence):
            segments.append(
                {
                    "text": char,
                    "start": round(start + char_index * step, 6),
                    "end": round(start + (char_index + 1) * step, 6),
                }
            )
    (episode / "timestamps.json").write_text(
        json.dumps({"duration": 6.0, "segments": segments}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    scenes = [
        {
            "scene": 1,
            "text": sentences[0],
            "start": 0.0,
            "end": 2.0,
            "type": "animation",
            "style": "01-flat-science.html",
            "theme": "coral-noir",
            "visual": {
                "kind": "rag",
                "title": "RAG 怎么工作",
                "keyword": "带着资料作答",
                "nodes": [
                    {"icon": "chat", "label": "用户问题", "sub": "先提问", "at": 0.0},
                    {"icon": "database", "label": "知识库", "sub": "你的资料", "at": 0.35},
                    {"icon": "search", "label": "检索片段", "sub": "找相关内容", "at": 0.7},
                    {"icon": "chip", "label": "大模型", "sub": "结合上下文", "at": 1.05},
                    {"icon": "answer", "label": "生成回答", "sub": "带着依据", "at": 1.4},
                ],
            },
        },
        {
            "scene": 2,
            "text": sentences[1],
            "start": 2.0,
            "end": 4.0,
            "type": "screen_recording",
            "asset": "assets/screen-recording.mp4",
            "source_in": 0.5,
            "actions": [
                {"action": "show_recording", "cue_word": "录屏", "at": 2.8, "source_at": 1.3},
                {"action": "show_operation", "cue_word": "操作", "at": 3.5},
            ],
        },
        {
            "scene": 3,
            "text": sentences[2],
            "start": 4.0,
            "end": 6.0,
            "type": "generated_video",
            "asset": "assets/demo.mp4",
            "source_in": 0.0,
        },
    ]
    (episode / "scenes.json").write_text(
        json.dumps(scenes, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    assembler = here / "assemble-episode.py"
    run([sys.executable, str(assembler), str(episode)])

    final = episode / "final.mp4"
    report = json.loads((episode / "assembly-report.json").read_text(encoding="utf-8"))
    final_probe = probe(final)
    narration_probe = probe(episode / "narration.wav")
    video = next(s for s in final_probe["streams"] if s["codec_type"] == "video")
    audio = next(s for s in final_probe["streams"] if s["codec_type"] == "audio")
    final_duration = float(final_probe["format"]["duration"])
    narration_duration = float(narration_probe["format"]["duration"])

    checks = {
        "width_1920": video["width"] == 1920,
        "height_1080": video["height"] == 1080,
        "fps_30": video["avg_frame_rate"] == "30/1",
        "frames_180": int(video["nb_read_frames"]) == 180,
        "duration_matches_narration": abs(final_duration - narration_duration) <= 1 / 30 + 0.02,
        "audio_present": audio["codec_name"] == "aac",
        "subtitles_written": (episode / "subtitles.ass").is_file(),
        "contact_sheet_written": (episode / "check-frames/contact-sheet.jpg").is_file(),
        "actions_reported": len(report["actions"]) == 2
        and report["actions"][0]["target_at"] == 2.8
        and report["actions"][0]["source_at_applied"] is False,
        "animation_visual_reported": report["scenes"][0]["type"] == "animation"
        and len(report["scenes"][0]["visual"]["nodes"]) == 5,
        "freeze_pad_scene_3": report["scenes"][2]["freeze_pad_seconds"] > 0.5,
    }

    frame_stats = {}
    expected_dominant = {3: 1, 5: 0}  # green, red channel index
    for at, channel in expected_dominant.items():
        width, height, raster = extract_ppm(
            final, float(at), episode / f"check-{at}s.ppm"
        )
        stats = pixel_stats(width, height, raster)
        frame_stats[f"{at}s"] = stats
        rgb = stats["corner_rgb"]
        checks[f"scene_color_at_{at}s"] = rgb[channel] == max(rgb) and rgb[channel] > 80
        checks[f"subtitle_visible_at_{at}s"] = stats["subtitle_band_white_pixels"] > 100

    # Invalid action times must be rejected before assembly.
    bad_scenes = json.loads(json.dumps(scenes))
    bad_scenes[1]["actions"][0]["at"] = 4.5
    (episode / "scenes-bad.json").write_text(
        json.dumps(bad_scenes, ensure_ascii=False), encoding="utf-8"
    )
    bad = run(
        [
            sys.executable,
            str(assembler),
            str(episode),
            "--scenes",
            "scenes-bad.json",
            "--output",
            "bad-final.mp4",
        ],
        expect_success=False,
    )
    checks["invalid_action_rejected"] = bad.returncode != 0 and "outside scene range" in bad.stderr

    evidence = {
        "episode": str(episode),
        "final": str(final),
        "final_duration": final_duration,
        "narration_duration": narration_duration,
        "video": video,
        "frame_stats": frame_stats,
        "checks": checks,
        "warnings": report["warnings"],
    }
    print(json.dumps(evidence, ensure_ascii=False, indent=2))
    failed = [name for name, passed in checks.items() if not passed]
    if failed:
        print(f"FAILED: {', '.join(failed)}", file=sys.stderr)
        return 1
    print("assemble-episode smoke test: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
