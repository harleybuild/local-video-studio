#!/usr/bin/env python3
"""synth_audio.py — numpy/scipy sound-design toolkit for the code-rendered video.

Everything is synthesized (no samples). This template is a *toolkit + runnable demo*:
`python synth_audio.py --out audio/demo.wav` writes an 8 s 120 BPM demo so you can
verify your environment; extend `build_arrangement()` to the full 61 s timeline.

Reference design (120 BPM, A minor):
  intro 0-8s   : low pad, typing clicks, sub boom at 4.55, kick crescendo, 8th hats,
                 snare roll 6.5-7.95, riser from 5.3, reverse crash at 7.45
  cards        : beat1 kick+tom, beat2 kick+clap+sub+whoosh, reverse crash; music at 6%
  styles       : 6-beat groove + per-style instrument (marimba, epiano, bells, ...)
  ending       : pad + piano/bell, fade out after 60.4
Mix: kick sidechain (55% duck), 2.2 s synthetic reverb, tanh soft clip, normalize -0.6 dBFS.

Frequency restraint (important): metallic accents (FM bells / plucks / bright stabs /
coin FX / high-octave arpeggios) are for 2-3 key moments only. Never use them as a bed,
never one ding per stat/number, never 16th-note high arpeggios. Stats and numeric sections
use low drums (sub + tom + kick + clap). See references/audio-recipes.md section 7.
"""
from __future__ import annotations

import argparse
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
BPM = 120
BEAT = 60.0 / BPM          # 0.5 s
BAR = 4 * BEAT             # 2.0 s

# ----------------------------------------------------------------------------- utils
def t_axis(dur: float) -> np.ndarray:
    return np.arange(int(round(dur * SR)), dtype=np.float64) / SR


def place(buf: np.ndarray, x: np.ndarray, start_sec: float, gain: float = 1.0) -> None:
    i = int(round(start_sec * SR))
    if i >= buf.shape[-1]:
        return
    n = min(len(x), buf.shape[-1] - i)
    buf[..., i:i + n] += gain * x[..., :n]


def lowpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, min(cutoff, SR / 2 - 100) / (SR / 2), btype="low", output="sos")
    return signal.sosfilt(sos, x, axis=-1)


def highpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, max(cutoff, 20) / (SR / 2), btype="high", output="sos")
    return signal.sosfilt(sos, x, axis=-1)


def bandpass(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, [lo / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], btype="band", output="sos")
    return signal.sosfilt(sos, x, axis=-1)


def adsr(n: int, a: float = 0.005, d: float = 0.08, s: float = 0.6, r: float = 0.12) -> np.ndarray:
    a_n, d_n, r_n = (max(1, int(v * SR)) for v in (a, d, r))
    s_n = max(1, n - a_n - d_n - r_n)
    env = np.concatenate([
        np.linspace(0, 1, a_n, endpoint=False),
        np.linspace(1, s, d_n, endpoint=False),
        np.full(s_n, s),
        np.linspace(s, 0, r_n),
    ])
    return env[:n] if len(env) >= n else np.pad(env, (0, n - len(env)))


def exp_decay(t: np.ndarray, k: float) -> np.ndarray:
    return np.exp(-k * t)


def noise(n: int, seed: int = 7) -> np.ndarray:
    return np.random.default_rng(seed).standard_normal(n)


def note_freq(name: str) -> float:
    """'A3' / 'C#4' / 'Bb2' -> Hz."""
    names = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
             "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}
    pitch = names[name[:-1]]
    octave = int(name[-1])
    return 440.0 * (2 ** ((pitch - 9) / 12 + (octave - 4)))


CHORDS = {
    "Am": ["A3", "C4", "E4"], "C": ["C4", "E4", "G4"], "F": ["F3", "A3", "C4"],
    "G": ["G3", "B3", "D4"], "Dm": ["D4", "F4", "A4"], "Em": ["E4", "G4", "B4"],
    "E": ["E4", "G#4", "B4"],  # harmonic-minor V of Am (segment 7 ends on E)
    "Bb": ["Bb3", "D4", "F4"], "Gm": ["G3", "Bb3", "D4"],
    "D": ["D4", "F#4", "A4"], "A": ["A3", "C#4", "E4"], "Bm": ["B3", "D4", "F#4"],
}
CHORD_TABLE = [("Am", "F"), ("C", "G"), ("F", "G"), ("C", "F"), ("Am", "G"), ("Am", "Em"),
               ("Dm", "E"), ("C", "G"), ("Dm", "G"), ("F", "G"), ("Am", "F")]

# Per-key chord progressions (11 style rounds each). Keys are chosen in the
# Studio music panel; the synth transposes the whole arrangement by picking
# the table for the key instead of re-using the A-minor table.
KEYS = {
    "Am": {"label": "A小调", "table": CHORD_TABLE, "intro": ("Am", "F"), "ending": ("Am", "F")},
    "C": {"label": "C大调", "table": [("C", "G"), ("Am", "F"), ("F", "G"), ("C", "F"),
                                      ("Am", "G"), ("F", "C"), ("Dm", "G"), ("C", "G"),
                                      ("Am", "F"), ("F", "G"), ("C", "Am")],
          "intro": ("C", "G"), "ending": ("C", "F")},
    "Dm": {"label": "D小调", "table": [("Dm", "Bb"), ("F", "C"), ("Gm", "Dm"), ("Bb", "F"),
                                       ("Dm", "C"), ("F", "Bb"), ("Gm", "C"), ("Dm", "Bb"),
                                       ("F", "C"), ("Gm", "Dm"), ("Dm", "F")],
           "intro": ("Dm", "Bb"), "ending": ("Dm", "Bb")},
    "Em": {"label": "E小调", "table": [("Em", "C"), ("G", "D"), ("Am", "Em"), ("C", "G"),
                                       ("Em", "D"), ("G", "C"), ("Am", "D"), ("Em", "C"),
                                       ("G", "D"), ("Am", "Em"), ("Em", "G")],
           "intro": ("Em", "C"), "ending": ("Em", "C")},
    "G": {"label": "G大调", "table": [("G", "D"), ("Em", "C"), ("C", "D"), ("G", "Em"),
                                      ("Am", "D"), ("C", "G"), ("Em", "D"), ("G", "C"),
                                      ("Am", "C"), ("D", "G"), ("G", "Em")],
          "intro": ("G", "D"), "ending": ("G", "C")},
    "F": {"label": "F大调", "table": [("F", "C"), ("Dm", "Bb"), ("Bb", "F"), ("F", "Dm"),
                                      ("Gm", "C"), ("Bb", "F"), ("Dm", "C"), ("F", "Bb"),
                                      ("Gm", "F"), ("C", "F"), ("F", "Dm")],
          "intro": ("F", "C"), "ending": ("F", "Bb")},
}

# Mood presets: gains and hat density. "light" is the original mix.
MOODS = {
    "light": {"label": "轻快", "drum": 0.9, "music": 0.8, "lead": 0.10, "hat": 0.18, "extra_hats": False},
    "steady": {"label": "沉稳", "drum": 0.8, "music": 0.7, "lead": 0.08, "hat": 0.12, "extra_hats": False},
    "energetic": {"label": "激昂", "drum": 1.0, "music": 0.9, "lead": 0.13, "hat": 0.22, "extra_hats": True},
}

# Active arrangement parameters, set by configure() at the start of a build.
# Helpers read BEAT/BAR/CHORD_TABLE/_MOOD as module globals so the existing
# groove code follows BPM/key/mood without being rewritten per call.
_MOOD = MOODS["light"]
_KEY = "Am"


def configure(bpm: float = 120.0, key: str = "Am", mood: str = "light") -> None:
    """Set BPM (clamped 80-140), key and mood for the next build."""
    global BPM, BEAT, BAR, CHORD_TABLE, _MOOD, _KEY
    BPM = min(140.0, max(80.0, float(bpm)))
    BEAT = 60.0 / BPM
    BAR = 4 * BEAT
    _KEY = key if key in KEYS else "Am"
    CHORD_TABLE = KEYS[_KEY]["table"]
    _MOOD = MOODS[mood if mood in MOODS else "light"]

# ----------------------------------------------------------------------------- instruments
def kick(dur: float = 0.5, f0: float = 50, f1: float = 200, decay: float = 8) -> np.ndarray:
    t = t_axis(dur)
    freq = f0 + f1 * np.exp(-t * 30)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    x = np.sin(phase) * exp_decay(t, decay)
    return np.tanh(x * 1.4)


def snare(dur: float = 0.25, seed: int = 3) -> np.ndarray:
    t = t_axis(dur)
    tone = np.sin(2 * np.pi * 180 * t) * exp_decay(t, 22) * 0.5
    n = noise(len(t), seed) * exp_decay(t, 18) * 0.8
    return highpass(tone + n, 900)


def clap(dur: float = 0.25, seed: int = 11) -> np.ndarray:
    t = t_axis(dur)
    n = noise(len(t), seed)
    out = np.zeros_like(t)
    for delay in (0.0, 0.011, 0.023):
        shifted = np.zeros_like(t)
        i = int(delay * SR)
        shifted[i:] = n[:len(t) - i]
        out += shifted * exp_decay(t, 40)
    return bandpass(out, 900, 5000)


def tom(dur: float = 0.3, f0: float = 170, f1: float = 75) -> np.ndarray:
    t = t_axis(dur)
    freq = f1 + (f0 - f1) * np.exp(-t * 22)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * exp_decay(t, 9) * 0.7


def hat(dur: float = 0.07, seed: int = 5, open_: bool = False) -> np.ndarray:
    t = t_axis(dur if not open_ else 0.35)
    n = noise(len(t), seed)
    return highpass(n * exp_decay(t, 12 if open_ else 55), 7000)


def crash(dur: float = 2.2, seed: int = 21) -> np.ndarray:
    t = t_axis(dur)
    n = noise(len(t), seed)
    return highpass(n * exp_decay(t, 2.5), 4000) * 0.7


def sub_boom(dur: float = 0.9) -> np.ndarray:
    t = t_axis(dur)
    return np.sin(2 * np.pi * 45 * t) * exp_decay(t, 3.2)


def riser(dur: float = 2.0, seed: int = 9) -> np.ndarray:
    t = t_axis(dur)
    n = noise(len(t), seed)
    env = np.linspace(0, 1, len(t)) ** 2
    # sweep the band centre upwards
    out = np.zeros_like(n)
    for i in range(0, len(n), 4096):
        seg = n[i:i + 4096]
        centre = 400 + 6000 * (i / len(n))
        out[i:i + len(seg)] = bandpass(seg, centre * 0.7, centre * 1.4)
    return out * env * 0.5


def reverse_crash(dur: float = 1.2, seed: int = 31) -> np.ndarray:
    return crash(dur, seed)[::-1]


def whoosh(dur: float = 0.5, seed: int = 41) -> np.ndarray:
    t = t_axis(dur)
    n = noise(len(t), seed)
    out = np.zeros_like(n)
    for i in range(0, len(n), 1024):
        seg = n[i:i + 1024]
        k = i / len(n)
        out[i:i + len(seg)] = lowpass(highpass(seg, 300 + 3000 * k), 1200 + 6000 * k)
    env = np.sin(np.linspace(0, np.pi, len(t))) ** 2
    return out * env * 0.45


def pluck(freq: float, dur: float = 0.8, harmonics: int = 8, decay: float = 5) -> np.ndarray:
    t = t_axis(dur)
    x = np.zeros_like(t)
    for n in range(1, harmonics + 1):
        x += (1.0 / n) * np.sin(2 * np.pi * freq * n * t) * exp_decay(t, decay * (0.4 + 0.35 * n))
    return x * 0.5


def epiano(freq: float, dur: float = 0.6, index: float = 1.6, ratio: float = 2.0) -> np.ndarray:
    t = t_axis(dur)
    mod = np.sin(2 * np.pi * freq * ratio * t) * index * exp_decay(t, 3.5)
    return np.sin(2 * np.pi * freq * t + mod) * adsr(len(t), 0.003, 0.2, 0.35, 0.2)


def bell(freq: float, dur: float = 1.4, ratio: float = 2.76) -> np.ndarray:
    t = t_axis(dur)
    mod = np.sin(2 * np.pi * freq * ratio * t) * 2.0 * exp_decay(t, 2.0)
    return np.sin(2 * np.pi * freq * t + mod) * exp_decay(t, 1.6)


def supersaw(freq: float, dur: float = 0.5, voices: int = 5, detune: float = 0.12) -> np.ndarray:
    t = t_axis(dur)
    x = np.zeros_like(t)
    for v in range(voices):
        f = freq * (1 + detune * (v - (voices - 1) / 2))
        saw = 2 * ((f * t) % 1.0) - 1
        x += saw
    return lowpass(x / voices, 4500) * adsr(len(t), 0.01, 0.1, 0.8, 0.15)


def square_lead(freq: float, dur: float = 0.2) -> np.ndarray:
    t = t_axis(dur)
    return np.sign(np.sin(2 * np.pi * freq * t)) * exp_decay(t, 8) * 0.3


def triangle_lead(freq: float, dur: float = 0.2) -> np.ndarray:
    t = t_axis(dur)
    return (2 / np.pi) * np.arcsin(np.sin(2 * np.pi * freq * t)) * exp_decay(t, 6) * 0.4


def eight08(freq: float, dur: float = 0.9) -> np.ndarray:
    t = t_axis(dur)
    x = np.sin(2 * np.pi * freq * t) * exp_decay(t, 2.5)
    return np.tanh(x * 2.2) * 0.6


def flute(freq: float, dur: float = 0.8) -> np.ndarray:
    t = t_axis(dur)
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5 * t)
    x = np.sin(2 * np.pi * freq * vib * t) + 0.18 * np.sin(2 * np.pi * 3 * freq * t)
    breath = bandpass(noise(len(t), 13), 1200, 3200) * 0.08
    return (x * 0.5 + breath) * adsr(len(t), 0.03, 0.1, 0.7, 0.2)


# ----------------------------------------------------------------------------- mix utilities
def make_ir(dur: float = 2.2, seed: int = 77) -> np.ndarray:
    t = t_axis(dur)
    n = len(t)
    rng = np.random.default_rng(seed)
    ir = np.zeros((2, n))
    for ch in range(2):
        ir[ch] = rng.standard_normal(n) * exp_decay(t, 3.2)
        ir[ch] = lowpass(ir[ch], 9000)
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    return ir


def reverb_stereo(x: np.ndarray, ir: np.ndarray, wet: float = 0.22) -> np.ndarray:
    """x: mono (n,) -> stereo (2,n)."""
    if x.ndim == 2:
        x = x.mean(axis=0)
    out = np.vstack([
        signal.fftconvolve(x, ir[ch])[:len(x)] for ch in range(2)
    ])
    dry = np.vstack([x, x])
    return dry * (1 - wet) + out * wet


def kick_sidechain(n: int, kicks: list[float], depth: float = 0.55) -> np.ndarray:
    env = np.ones(n)
    a = int(0.005 * SR)
    r = int(0.12 * SR)
    for k in kicks:
        i = int(round(k * SR))
        if i >= n:
            continue
        seg = np.exp(-np.arange(min(n - i, a + r)) / (0.05 * SR))
        env[i:i + len(seg)] *= 1 - depth * seg
    return env


def master(x: np.ndarray, peak_db: float = -0.6, drive: float = 1.1) -> np.ndarray:
    x = np.tanh(x * drive)
    peak = np.max(np.abs(x)) or 1.0
    target = 10 ** (peak_db / 20)
    return x / peak * target


# ----------------------------------------------------------------------------- demo arrangement
def build_arrangement(bpm: float = 120.0, key: str = "Am", mood: str = "light") -> np.ndarray:
    """8 s demo. The full film timeline lives in build_full_arrangement()."""
    configure(bpm, key, mood)
    dur = 8.0
    n = int(dur * SR)
    music = np.zeros(n)       # mono bus for pads/keys/lead
    drums = np.zeros(n)       # kick/snare/hat
    fx = np.zeros(n)          # risers / impacts / whooshes

    chord_seq = [KEYS[_KEY]["intro"], KEYS[_KEY]["intro"]]  # 2 bars of demo
    kicks: list[float] = []
    for beat_i in range(int(dur / BEAT)):
        tb = beat_i * BEAT
        # drums
        place(drums, kick(), tb, _MOOD["drum"]); kicks.append(tb)
        if beat_i % 4 in (1, 3):
            place(drums, snare(), tb, 0.4)
        if beat_i % 4 == 2:
            place(drums, clap(), tb, 0.28)
        place(drums, hat(), tb, _MOOD["hat"])
        place(drums, hat(open_=True), tb + BEAT / 2, 0.10)
        # bass: root every beat
        bar = int(tb // BAR)
        root = note_freq(CHORDS[chord_seq[bar % len(chord_seq)][0]][0]) / 2
        place(music, eight08(root, 0.45), tb, 0.22)
        # arp 8ths
        chord_name = chord_seq[bar % len(chord_seq)][0]
        tones = [note_freq(x) for x in CHORDS[chord_name]]
        note = tones[beat_i % len(tones)]
        place(music, epiano(note * 2, 0.4), tb, 0.10)
        place(music, epiano(note * 4, 0.3), tb + BEAT / 2, 0.06)

    # pad per bar
    for bar_i in range(int(dur / BAR)):
        first, second = chord_seq[bar_i % len(chord_seq)]
        for chord_name, off in ((first, 0.0), (second, 2 * BEAT)):
            freqs = [note_freq(x) for x in CHORDS[chord_name]]
            t = t_axis(2 * BEAT)
            pad = sum(np.sin(2 * np.pi * f * t) for f in freqs) / len(freqs)
            pad = lowpass(pad, 1800) * adsr(len(t), 0.05, 0.2, 0.8, 0.2)
            place(music, pad, bar_i * BAR + off, 0.12)

    # impacts / riser
    place(fx, sub_boom(), 0.0, 0.8)
    place(fx, reverse_crash(), BEAT)
    place(fx, whoosh(), 2 * BEAT, 0.4)
    place(fx, riser(2.0), dur - 2.0, 0.4)

    sc = kick_sidechain(n, kicks, 0.5)
    music *= sc

    mix = drums * 0.9 + music * 0.8 + fx
    stereo = reverb_stereo(mix, make_ir(), wet=0.18)
    return master(stereo)


# ----------------------------------------------------------------------------- full arrangement
INTRO_DUR = 8.0
CARD_DUR = 1.0
MORE_DUR = 1.0
FLASH_DUR = 2.0
ENDING_DUR = 6.0

# One lead voice per style round, rotating through the existing instruments.
# Metallic voices (bell) appear once only — the restraint rule.
LEAD_ROTATION = ["pluck", "epiano", "flute", "supersaw", "triangle",
                 "pluck", "epiano", "square", "flute", "pluck", "bell"]


def lead_note(kind: str, freq: float, dur: float = 0.4) -> np.ndarray:
    if kind == "pluck":
        return pluck(freq, max(dur, 0.5))
    if kind == "epiano":
        return epiano(freq * 2, dur)
    if kind == "flute":
        return flute(freq * 2, dur)
    if kind == "supersaw":
        return supersaw(freq, dur)
    if kind == "triangle":
        return triangle_lead(freq * 2, dur)
    if kind == "square":
        return square_lead(freq * 2, dur)
    if kind == "bell":
        return bell(freq * 2, 1.2)
    return epiano(freq * 2, dur)


def _pad(chord_name: str, dur: float, cutoff: float = 1800) -> np.ndarray:
    freqs = [note_freq(x) for x in CHORDS[chord_name]]
    t = t_axis(dur)
    pad = sum(np.sin(2 * np.pi * f * t) for f in freqs) / len(freqs)
    return lowpass(pad, cutoff) * adsr(len(t), 0.05, 0.2, 0.8, 0.2)


def _intro(music, drums, bass, fx, kicks, drums_only: bool) -> None:
    # low pad 0-8 s: intro chord pair for the active key (melodic bus only)
    intro_first, intro_second = KEYS[_KEY]["intro"]
    if not drums_only:
        place(music, _pad(intro_first, 4.0, cutoff=1200), 0.0, 0.12)
        place(music, _pad(intro_second, 4.0, cutoff=1200), 4.0, 0.12)
    # typing clicks 0-4.5 s (irregular, deterministic)
    rng = np.random.default_rng(5)
    t_click = 0.05
    while t_click < 4.5:
        place(drums, hat(0.03, seed=int(rng.integers(1, 999))), t_click, 0.12)
        t_click += float(rng.uniform(0.08, 0.22))
    # 8th hats throughout the intro
    for i in range(int(INTRO_DUR / (BEAT / 2))):
        tb = i * BEAT / 2
        place(drums, hat(), tb, 0.12)
        if tb >= 4.0:
            place(drums, hat(open_=True), tb, 0.06)
    # quiet kicks on beats 0-3, crescendo from 4.0 to 7.5
    for beat_i in range(int(INTRO_DUR / BEAT)):
        tb = beat_i * BEAT
        gain = 0.25 if beat_i < 8 else 0.3 + 0.6 * (beat_i - 8) / 7
        place(drums, kick(), tb, gain)
        kicks.append(tb)
    # sub boom at 4.55
    place(bass, sub_boom(0.9), 4.55, 0.8)
    # snare roll 6.5-7.95, 16ths, rising gain
    roll_start, roll_end = 6.5, 7.95
    steps = int((roll_end - roll_start) / 0.125)
    for i in range(steps + 1):
        tb = roll_start + i * 0.125
        place(drums, snare(), tb, 0.12 + 0.33 * (i / max(1, steps)))
    # riser from 5.3 to 8.0, reverse crash landing on the 8.0 downbeat
    place(fx, riser(2.7), 5.3, 0.4)
    place(fx, reverse_crash(0.55), 7.45, 0.5)


def _card_hit(drums, bass, fx, kicks, t0: float) -> None:
    # beat 1: kick + tom
    place(drums, kick(), t0, 1.0)
    kicks.append(t0)
    place(drums, tom(), t0, 0.5)
    # beat 2: kick + clap + sub + whoosh
    place(drums, kick(), t0 + BEAT, 1.0)
    kicks.append(t0 + BEAT)
    place(drums, clap(), t0 + BEAT, 0.35)
    place(bass, sub_boom(0.9), t0 + BEAT, 0.8)
    place(fx, whoosh(0.5), t0 + BEAT, 0.5)
    # reverse crash swelling across the card into the next section
    place(fx, reverse_crash(1.0), t0, 0.45)


def _style_groove(music, drums, bass, kicks, start: float, seg_len: float,
                  chord_pair: tuple[str, str], lead_kind: str, drums_only: bool) -> None:
    beats = int(round(seg_len / BEAT))
    half_beats = beats / 2
    for b in range(beats):
        tb = start + b * BEAT
        kicks.append(tb)
        place(drums, kick(), tb, _MOOD["drum"])
        if b % 4 in (1, 3):
            place(drums, snare(), tb, 0.4)
        if b % 4 == 2:
            place(drums, clap(), tb, 0.28)
        place(drums, hat(), tb, _MOOD["hat"])
        place(drums, hat(open_=True), tb + BEAT / 2, 0.10)
        if _MOOD["extra_hats"] and b % 2 == 1:
            place(drums, hat(open_=True), tb + BEAT / 2, 0.08)
        chord_name = chord_pair[0] if b < half_beats else chord_pair[1]
        tones = [note_freq(x) for x in CHORDS[chord_name]]
        place(bass, eight08(tones[0] / 2, 0.45), tb, 0.22)
        if drums_only:
            continue
        note = tones[b % len(tones)]
        gain = _MOOD["lead"] * 1.2 if lead_kind == "bell" else _MOOD["lead"]
        if lead_kind == "bell":
            # one metallic moment: sparse bell on alternate beats only
            if b % 2 == 0:
                place(music, lead_note(lead_kind, note, 0.4), tb, gain)
        else:
            place(music, lead_note(lead_kind, note, 0.4), tb, gain)
            if lead_kind in ("pluck", "epiano"):
                note2 = tones[(b + 1) % len(tones)]
                place(music, lead_note(lead_kind, note2, 0.3), tb + BEAT / 2, gain * 0.6)
    if not drums_only:
        for half in range(2):
            place(music, _pad(chord_pair[half], seg_len / 2),
                  start + half * seg_len / 2, 0.08 * _MOOD["music"] / 0.8)


def _flash(drums, bass, fx, kicks, t0: float) -> None:
    place(fx, whoosh(0.5), t0, 0.5)
    for i in range(8):  # one hit per 0.25 s cut
        tb = t0 + i * 0.25
        kicks.append(tb)
        place(drums, kick(), tb, 0.9 + 0.1 * (i / 7))
        place(drums, clap(), tb, 0.3)
        place(drums, hat(), tb, 0.15)
        if i % 2 == 0:
            place(bass, eight08(55.0, 0.2), tb, 0.2)
    place(fx, crash(1.5), t0 + FLASH_DUR - 0.1, 0.4)


def _ending(music, drums, fx, t0: float, drums_only: bool) -> None:
    end_first, end_second = KEYS[_KEY]["ending"]
    if not drums_only:
        place(music, _pad(end_first, 3.0, cutoff=1600), t0, 0.10)
        place(music, _pad(end_second, 3.0, cutoff=1600), t0 + 3.0, 0.10)
        tones = [note_freq(x) * 2 for x in CHORDS[end_first]] + [note_freq(x) * 2 for x in CHORDS[end_second]]
        for i, tb in enumerate(np.arange(t0, t0 + 5.0, 0.5)):
            place(music, epiano(tones[i % len(tones)], 0.5), float(tb), 0.10)
        place(music, bell(note_freq("A4") * 2, 1.5), t0, 0.10)
        place(music, bell(note_freq("E5"), 1.5), t0 + 3.0, 0.08)
    # closing impact into the ending, then the bed lets the fade do the work
    place(fx, crash(2.0), t0, 0.25)
    place(drums, kick(), t0, 0.7)


def build_full_arrangement(duration: float = 61.0, seg_len: float = 3.0,
                           seg_count: int = 11, drums_only: bool = False,
                           seg_durations: list[float] | None = None,
                           bpm: float = 120.0, key: str = "Am",
                           mood: str = "light") -> np.ndarray:
    """Full film music: 8 s intro, N x (1 s card + style groove),
    1 s 'more' card, 2 s flash cuts, 6 s ending. Exactly `duration` seconds,
    stereo 48 kHz, peak-normalized to -0.6 dBFS with a 1 s fade to silence.

    Text-driven films pass seg_durations so each groove follows its own
    paragraph length instead of one fixed seg_len. BPM/key/mood come from
    the Studio music panel; total length still follows the segment durations."""
    configure(bpm, key, mood)
    durations = [float(x) for x in seg_durations] if seg_durations else [seg_len] * seg_count
    seg_count = len(durations)
    expected = INTRO_DUR + sum(CARD_DUR + x for x in durations) + MORE_DUR + FLASH_DUR + ENDING_DUR
    if abs(duration - expected) > 1e-6:
        print(f"warning: duration {duration} != timeline {expected} "
              f"(seg-count={seg_count}, seg-len={seg_len}); rendering {duration}s buffer",
              file=sys.stderr)
    n = int(round(duration * SR))
    music = np.zeros(n)       # pads / keys / lead (dropped in drums-only mode)
    drums = np.zeros(n)       # kick / snare / hat / clap / tom
    bass = np.zeros(n)        # sub boom / 808 bass
    fx = np.zeros(n)          # risers / whooshes / crashes
    kicks: list[float] = []
    duck_spans: list[tuple[float, float]] = []

    _intro(music, drums, bass, fx, kicks, drums_only)

    t = INTRO_DUR
    for i, this_seg_len in enumerate(durations):
        _card_hit(drums, bass, fx, kicks, t)
        duck_spans.append((t, t + CARD_DUR))
        t += CARD_DUR
        _style_groove(music, drums, bass, kicks, t, this_seg_len,
                      CHORD_TABLE[i % len(CHORD_TABLE)],
                      LEAD_ROTATION[i % len(LEAD_ROTATION)], drums_only)
        t += this_seg_len

    _card_hit(drums, bass, fx, kicks, t)
    duck_spans.append((t, t + MORE_DUR))
    t += MORE_DUR

    _flash(drums, bass, fx, kicks, t)
    duck_spans.append((t, t + FLASH_DUR))
    t += FLASH_DUR

    _ending(music, drums, fx, t, drums_only)
    t += ENDING_DUR

    # music ducks to ~6% under cards and flash cuts
    duck = np.ones(n)
    for a, b in duck_spans:
        ia, ib = int(round(a * SR)), int(round(b * SR))
        duck[ia:ib] = 0.06
    music *= duck

    sc = kick_sidechain(n, kicks, 0.55)
    music *= sc

    mix = drums * 0.9 + bass * 0.9 + music * _MOOD["music"] + fx
    mix -= mix.mean()
    stereo = reverb_stereo(mix, make_ir(), wet=0.18)
    stereo = master(stereo)
    # fade out over the last ~1 s to silence by the final sample
    fade_n = int(1.0 * SR)
    stereo[:, -fade_n:] *= np.linspace(1.0, 0.0, fade_n)
    return stereo


def main() -> int:
    ap = argparse.ArgumentParser(description="numpy/scipy synth toolkit demo")
    ap.add_argument("--out", default=os.path.join("audio", "demo.wav"))
    ap.add_argument("--full", action="store_true",
                    help="render the full film arrangement instead of the 8 s demo")
    ap.add_argument("--duration", type=float, default=61.0,
                    help="total length in seconds (default 61)")
    ap.add_argument("--seg-len", type=float, default=3.0,
                    help="style segment length in seconds, 2-6 (default 3)")
    ap.add_argument("--seg-count", type=int, default=11,
                    help="number of style rounds (default 11)")
    ap.add_argument("--seg-durations", default="",
                    help="comma-separated style durations for text-driven films")
    ap.add_argument("--drums-only", action="store_true",
                    help="with --full: drums + sub bass only, no melodic content")
    ap.add_argument("--bpm", type=float, default=120.0,
                    help="tempo in BPM, 80-140 (clamped; default 120)")
    ap.add_argument("--key", default="Am", choices=sorted(KEYS),
                    help="key: Am/C/Dm/Em/G/F (default Am)")
    ap.add_argument("--mood", default="light", choices=sorted(MOODS),
                    help="mood: light/steady/energetic (default light)")
    args = ap.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    if args.full:
        seg_durations = [float(x) for x in args.seg_durations.split(",") if x.strip()] or None
        audio = build_full_arrangement(args.duration, args.seg_len,
                                       args.seg_count, args.drums_only,
                                       seg_durations=seg_durations,
                                       bpm=args.bpm, key=args.key, mood=args.mood)
    else:
        audio = build_arrangement(bpm=args.bpm, key=args.key, mood=args.mood)
    wavfile.write(args.out, SR, np.ascontiguousarray(audio.T.astype(np.float32)))
    peak = float(np.max(np.abs(audio)))
    print(f"wrote {args.out}  {audio.shape[1] / SR:.2f}s  {SR} Hz stereo  "
          f"bpm={min(140.0, max(80.0, args.bpm)):.0f} key={args.key} mood={args.mood}  "
          f"peak={peak:.3f} ({20*np.log10(peak):.1f} dBFS)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
