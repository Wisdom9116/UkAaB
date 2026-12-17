#!/usr/bin/env python3
"""
build_video.py — "Womb to Baby" cinematic 2-minute documentary short
=====================================================================
Assembles photorealistic scene stills + narration + synthesized
cinematic sound design into one film using MoviePy 2.x.

Pipeline
--------
1. Color-grades the scene stills (S-curve, split-tone, saturation).
2. Synthesizes an ambient score + heartbeat SFX with numpy (no
   external music files needed).
3. Builds 8 scenes with Ken Burns motion, crossfades, captions,
   letterbox bars and a vignette.
4. Mixes narration per scene over the score and exports H.264/AAC.

Usage (Termux or desktop)
-------------------------
    python build_video.py                       # 720p, fast preset
    python build_video.py --width 1920 --height 1080 --preset medium
    python build_video.py --output my_film.mp4

Scene slots accept either an image (.jpg/.png) or an AI-generated
video clip (.mp4/.mov/.webm) — drop a video file in scenes/ with the
same name to upgrade a scene to full motion.
"""

import argparse
import os
import sys
import wave

import numpy as np
from PIL import Image

from moviepy import (
    AudioFileClip,
    ColorClip,
    CompositeAudioClip,
    CompositeVideoClip,
    ImageClip,
    TextClip,
    VideoFileClip,
)
from moviepy.video.fx import CrossFadeIn, FadeIn, FadeOut

# ----------------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
SCENES_DIR = os.path.join(HERE, "scenes")
AUDIO_DIR = os.path.join(HERE, "audio")
GRADED_DIR = os.path.join(HERE, "scenes_graded")
ASSETS_DIR = os.path.join(HERE, "assets")

CF = 1.0           # crossfade seconds between scenes
PAD_START = 0.4    # narration starts this many seconds after scene start
TAIL = 1.0         # breathing room after narration inside a scene

SCENE_TITLES = [
    "01 · THE JOURNEY",
    "02 · FERTILIZATION",
    "03 · FIRST DIVISION",
    "04 · THE BLASTOCYST",
    "05 · IMPLANTATION",
    "06 · FIRST HEARTBEAT",
    "07 · GROWING LIFE",
    "08 · FIRST BREATH",
]
END_CARD = "FROM ONE CELL — TO ONE LIFE"

FONT_CANDIDATES = [
    # Termux / Android
    "/system/fonts/Roboto-Medium.ttf",
    "/system/fonts/Roboto-Regular.ttf",
    "/system/fonts/Roboto-Light.ttf",
    "/system/fonts/Roboto-Bold.ttf",
    # Linux desktops
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    # macOS
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
]


def find_font():
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            return p
    raise SystemExit(
        "No TTF font found. Install one (Termux: pkg install ttf-dejavu) "
        "or edit FONT_CANDIDATES in build_video.py."
    )


# ----------------------------------------------------------------------------
# 1. Color grading (baked into stills once — zero per-frame cost)
# ----------------------------------------------------------------------------
def grade_array(rgb):
    x = rgb.astype(np.float32) / 255.0
    # gentle S-curve contrast
    x = np.clip((x - 0.5) * 1.14 + 0.5, 0.0, 1.0)
    # split tone: teal shadows, warm highlights
    lum = x.mean(axis=2, keepdims=True)
    shadows = (1.0 - lum) ** 2
    highlights = lum ** 2
    x[..., 0] += 0.040 * highlights[..., 0] - 0.012 * shadows[..., 0]
    x[..., 2] += 0.050 * shadows[..., 0] - 0.014 * highlights[..., 0]
    x[..., 1] += 0.012 * highlights[..., 0]
    # saturation boost
    lum = x.mean(axis=2, keepdims=True)
    x = np.clip(lum + (x - lum) * 1.16, 0.0, 1.0)
    return (x * 255.0).astype(np.uint8)


def grade_scenes():
    os.makedirs(GRADED_DIR, exist_ok=True)
    out = []
    for i in range(1, 9):
        src = None
        for ext in (".jpg", ".jpeg", ".png", ".mp4", ".mov", ".webm"):
            p = os.path.join(SCENES_DIR, f"scene{i:02d}{ext}")
            if os.path.exists(p):
                src = p
                break
        if src is None:
            raise SystemExit(f"Missing scene file: scenes/scene{i:02d}.jpg")
        if src.lower().endswith((".jpg", ".jpeg", ".png")):
            dst = os.path.join(GRADED_DIR, f"scene{i:02d}.jpg")
            if not os.path.exists(dst):
                img = np.array(Image.open(src).convert("RGB"))
                Image.fromarray(grade_array(img)).save(dst, quality=93)
            out.append(dst)
        else:
            out.append(src)  # video scenes pass through ungraded
    return out


# ----------------------------------------------------------------------------
# 2. Sound design: ambient score + heartbeat, baked into one WAV
# ----------------------------------------------------------------------------
def write_wav(path, mono, sr):
    data = np.clip(mono, -1.0, 1.0)
    pcm = (data * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def build_soundscape(path, total, hb_start, hb_end, sr=44100):
    """Slow chordal drone in four sections + embryonic heartbeat."""
    np.random.seed(7)
    n = int((total + 2.0) * sr)
    mix = np.zeros(n, dtype=np.float64)

    roots = [55.00, 43.65, 65.41, 49.00]                      # A1 F1 C2 G1
    tones = [[220.00, 261.63, 329.63],                        # Am
             [174.61, 220.00, 261.63],                        # F
             [196.00, 261.63, 329.63],                        # C/G
             [196.00, 246.94, 293.66]]                        # G

    sec = total / 4.0
    ov = 2.0  # section crossfade overlap
    for si in range(4):
        length = sec + (ov if si < 3 else 2.0)
        m = int(length * sr)
        tt = np.arange(m) / sr
        buf = np.zeros(m)

        freqs = [roots[si], roots[si] * 2] + tones[si]
        amps = [0.55, 0.24, 0.15, 0.12, 0.10]
        for k, (f, a) in enumerate(zip(freqs, amps)):
            lfo = 0.75 + 0.25 * np.sin(2 * np.pi * (0.045 + 0.017 * k) * tt + k * 1.7)
            buf += (a * lfo / 1.7) * (
                np.sin(2 * np.pi * f * tt) + 0.7 * np.sin(2 * np.pi * f * 1.003 * tt)
            )

        # airy filtered noise
        noise = np.convolve(np.random.randn(m), np.ones(48) / 48.0, mode="same")
        buf += 0.045 * noise * (0.6 + 0.4 * np.sin(2 * np.pi * 0.033 * tt))

        env = np.ones(m)
        fin = int((1.5 if si > 0 else 2.0) * sr)
        fout = int((1.5 if si < 3 else 2.0) * sr)
        env[:fin] *= np.linspace(0, 1, fin)
        env[-fout:] *= np.linspace(1, 0, fout)
        buf *= env

        i0 = int(si * sec * sr)
        i1 = min(n, i0 + m)
        mix[i0:i1] += buf[: i1 - i0]

    mix = mix / (np.max(np.abs(mix)) or 1.0) * 0.16

    # heartbeat: lub-dub at 110 bpm through the heart-beat scenes
    hb = np.zeros(n, dtype=np.float64)
    t0 = hb_start
    while t0 < hb_end:
        for off, amp, f in ((0.0, 1.0, 52.0), (0.17, 0.6, 47.0)):
            m = int(0.16 * sr)
            tt = np.arange(m) / sr
            thump = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.045) * amp
            i0 = int((t0 + off) * sr)
            i1 = min(n, i0 + m)
            if i0 < n:
                hb[i0:i1] += thump[: i1 - i0]
        t0 += 60.0 / 110.0
    mix += hb * 0.19

    # master fades aligned to the VIDEO end
    fi = int(2.0 * sr)
    mix[:fi] *= np.linspace(0, 1, fi)
    fo_start = int((total - 3.0) * sr)
    fo = n - fo_start
    mix[fo_start:] *= np.linspace(1, 0, fo)

    write_wav(path, mix, sr)
    return path


# ----------------------------------------------------------------------------
# 3. Scene construction: Ken Burns + caption
# ----------------------------------------------------------------------------
def cover_scale(w, h, W, H, headroom=1.12):
    return headroom * max(W / w, H / h)


def make_scene(path, duration, W, H):
    """Image or video scene with slow zoom + drift (Ken Burns)."""
    is_video = path.lower().endswith((".mp4", ".mov", ".webm", ".mkv"))
    if is_video:
        src = VideoFileClip(path)
        if src.duration < duration:
            from moviepy.video.fx import Loop

            src = src.with_effects([Loop(duration=duration)])
        src = src.subclipped(0, duration)
        w, h = src.size
        base = src.resized(cover_scale(w, h, W, H))
    else:
        with Image.open(path) as im:
            w, h = im.size
        base = ImageClip(path).resized(cover_scale(w, h, W, H)).with_duration(duration)

    bw, bh = base.size
    # Ken Burns: zoom 1.00 -> 1.10 with a gentle diagonal drift
    z = lambda t: 1.0 + 0.10 * (t / duration)
    size_fn = lambda t: (int(bw * z(t)), int(bh * z(t)))

    def pos_fn(t):
        sw, bh2 = bw * z(t), bh * z(t)
        p = t / duration
        x = -(sw - W) / 2 + min(W * 0.022, (sw - W) / 2) * (2 * p - 1)
        y = -(bh2 - H) / 2 + min(H * 0.016, (bh2 - H) / 2) * (1 - 2 * p)
        return (int(x), int(y))

    layer = base.resized(size_fn).with_position(pos_fn)

    comp = CompositeVideoClip(
        [ColorClip(color=(0, 0, 0), size=(W, H)).with_duration(duration),
         layer.with_duration(duration)],
        size=(W, H),
    ).with_duration(duration)
    return comp


def make_caption(title, start, duration, W, H, font):
    """Scene label drawn ABOVE the vignette so it stays crisp."""
    return (
        TextClip(
            text=title,
            font=font,
            font_size=int(H * 0.040),
            color="#F2E8D5",
            stroke_color="#000000",
            stroke_width=2,
            method="label",
        )
        .with_start(start + 0.7)
        .with_duration(min(4.8, duration - 1.6))
        .with_effects([FadeIn(0.5), FadeOut(0.8)])
        .with_position((int(W * 0.05), int(H - H / 2.35 / 2 - H * 0.12)))
    )


# ----------------------------------------------------------------------------
# 4. Overlays: vignette + cinematic letterbox
# ----------------------------------------------------------------------------
def vignette_clip(W, H):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    # MoviePy 2.x expects masks as FLOAT arrays in 0..1 (a uint8 array is
    # read literally, which would clip to an opaque black ellipse).
    alpha = np.clip((r - 0.52) / 0.9, 0, 1) ** 1.6 * 0.50
    black = np.zeros((H, W, 3), dtype=np.uint8)
    return ImageClip(black).with_mask(ImageClip(alpha.astype(np.float64), is_mask=True))


def letterbox(W, H, bars=True):
    if not bars:
        return []
    bar = int((H - W / 2.35) / 2)
    top = ColorClip(color=(0, 0, 0), size=(W, bar)).with_position((0, 0))
    bot = ColorClip(color=(0, 0, 0), size=(W, bar)).with_position((0, H - bar))
    return [top, bot]


# ----------------------------------------------------------------------------
# Main build
# ----------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Womb-to-baby cinematic short (MoviePy 2.x)")
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--height", type=int, default=720)
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--preset", default="ultrafast",
                    help="x264 preset: ultrafast (Termux), medium (desktop)")
    ap.add_argument("--output", default=os.path.join(HERE, "womb_to_baby_cinematic.mp4"))
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()

    W, H, FPS = args.width, args.height, args.fps
    font = find_font()
    os.makedirs(ASSETS_DIR, exist_ok=True)

    scene_paths = grade_scenes()

    # narration durations -> per-scene durations -> timeline
    narrs = []
    for i in range(1, 9):
        p = os.path.join(AUDIO_DIR, f"narr{i:02d}.mp3")
        if not os.path.exists(p):
            raise SystemExit(f"Missing narration: {p}")
        narrs.append(AudioFileClip(p))

    durs = [n.duration + PAD_START + TAIL for n in narrs]
    total = sum(durs) - CF * (len(durs) - 1)
    starts = []
    s = 0.0
    for d in durs:
        starts.append(s)
        s += d - CF

    print(f"[1/4] grading stills + sound design  ({total:.1f}s @ {W}x{H}/{FPS}fps)")
    scene_wav = build_soundscape(
        os.path.join(ASSETS_DIR, "soundscape.wav"),
        total,
        hb_start=starts[5],          # heartbeat enters scene 06
        hb_end=starts[6] + durs[6],  # ...and carries through scene 07
    )

    print("[2/4] building scenes (Ken Burns, captions, crossfades)")
    layers, captions = [], []
    for i in range(8):
        sc = make_scene(scene_paths[i], durs[i], W, H)
        if i > 0:
            sc = sc.with_effects([CrossFadeIn(CF)])
        sc = sc.with_start(starts[i])
        if i == 7:
            sc = sc.with_effects([FadeOut(2.5)])
        layers.append(sc)
        captions.append(make_caption(SCENE_TITLES[i], starts[i], durs[i], W, H, font))

    # end card over the final scene
    end_card = (
        TextClip(
            text=END_CARD,
            font=font,
            font_size=int(H * 0.055),
            color="#F5E9C9",
            stroke_color="#000000",
            stroke_width=2,
            method="label",
        )
        .with_start(starts[7] + durs[7] - 4.6)
        .with_duration(4.0)
        .with_effects([FadeIn(1.1), FadeOut(1.2)])
        .with_position(("center", "center"))
    )

    bar = int((H - W / 2.35) / 2)
    bg = ColorClip(color=(0, 0, 0), size=(W, H)).with_duration(total)
    timeline = CompositeVideoClip(
        [bg] + layers + [vignette_clip(W, H).with_duration(total)] +
        letterbox(W, H) + captions + [end_card],
        size=(W, H),
    ).with_duration(total)

    print("[3/4] mixing narration + score")
    audio_clips = [AudioFileClip(scene_wav)]
    for n, st in zip(narrs, starts):
        audio_clips.append(n.with_start(st + PAD_START))
    master = CompositeAudioClip(audio_clips).with_duration(total)
    timeline = timeline.with_audio(master)

    print(f"[4/4] rendering -> {os.path.basename(args.output)}")
    timeline.write_videofile(
        args.output,
        fps=FPS,
        codec="libx264",
        audio_codec="aac",
        preset=args.preset,
        threads=args.threads,
        ffmpeg_params=["-movflags", "+faststart"],
    )
    size_mb = os.path.getsize(args.output) / 1e6
    print(f"Done: {args.output} ({total:.1f}s, {size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
