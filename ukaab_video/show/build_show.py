#!/usr/bin/env python3
"""
build_show.py — "I'M MOVIE" Episode 01: THE HOLLOW HOUSE
=======================================================
A 3-minute cartoon-mystery suspense episode with real characters
(AI-generated cartoon stills), a moving camera, living light and a
synthesised dark score.

Pipeline
--------
1. Builds per-scene clips with a true per-frame VideoClip:
   Ken Burns zoom/drift + lamp flicker + light "breathing" in
   dread scenes (door / mirror / curtain).
2. Crossfades the scenes, letterboxes + vignettes them, and draws
   lower-third scene titles and the title/end cards on top.
3. Mixes the per-scene narration (voice-01), Bram's whisper
   (voice-02) and a synthesised dark score, then exports H.264/AAC.

Usage
-----
    python build_show.py                 # 720p ultrafast -> episode.mp4
    python build_show.py --fps 24 --threads 4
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
    VideoClip,
)
from moviepy.video.fx import FadeIn, FadeOut, CrossFadeIn

# --------------------------------------------------------------------------
# Config
# --------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
SCENES_DIR = os.path.join(HERE, "scenes")
AUDIO_DIR = os.path.join(HERE, "audio")
ASSETS_DIR = os.path.join(HERE, "assets")

CF = 1.2                                 # crossfade seconds
FPS = 24
TARGET_TOTAL = 180.0                     # target duration (seconds)
TITLE = "I'M MOVIE"
EPISODE = "EPISODE 01"
EPISODE_TITLE = "THE HOLLOW HOUSE"
SERIES_TAGLINE = "A cartoon mystery in one episode"
END_TEXT = "TO BE CONTINUED"
END_QUESTION = "What lives behind the curtain?  Who is the figure in the mirror?"

FONT_CANDIDATES = [
    "/system/fonts/Roboto-Regular.ttf",
    "/system/fonts/Roboto-Light.ttf",
    "/system/fonts/Roboto-Medium.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
]

SCENE_SPECS = [
    # img,           narration,  flicker,  shake,   motion,   title
    ("img_title.png",  "n01.mp3", False, 0.0, "push",  "THE ROAD"),
    ("img_living.png", "n02.mp3", True,  0.0, "drift", "THE ROOM"),
    ("img_eira.png",   "n03.mp3", False, 0.0, "drift", "THE MAPPING"),
    ("img_hall.png",   "n04.mp3", False, 0.0, "dolly", "THE HALLWAY"),
    ("img_bram.png",   "n05.mp3", True,  0.0, "creep", "THE KEEPER"),
    ("img_door.png",   "n06.mp3", False, 1.6, "dolly", "THE DOOR"),
    ("img_mirror.png", "n07.mp3", False, 1.2, "creep", "THE MIRROR"),
    ("img_stairs.png", "n08.mp3", False, 0.0, "descent", "THE STAIRS"),
    ("img_endcard.png", "n09.mp3", True, 0.6, "creep", "THE CURTAIN"),
]

END_HOOK = "n10.mp3"


def find_font():
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            return p
    raise SystemExit("No TTF font found (Termux: pkg install ttf-dejavu).")


# --------------------------------------------------------------------------
# Sound design: dark drone + accelerating pulse + whisper haze
# --------------------------------------------------------------------------
def write_wav(path, mono, sr):
    data = np.clip(mono, -1.0, 1.0)
    pcm = (data * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def build_score(path, total, beats, sr=44100):
    """Dark ambient bed + a slow throb that builds toward the cliffhanger.

    beats: list of (start_sec, end_sec, bpm, amp, freq)
    """
    n = int((total + 2.0) * sr)
    t = np.arange(n) / sr
    mix = np.zeros(n)

    # --- dark chordal drone, four sections (Am -> F -> Cm -> Gm) -------
    sections = [
        (55.00, [220.0, 261.6, 329.6, 164.8]),
        (43.65, [174.6, 220.0, 261.6, 130.8]),
        (65.41, [196.0, 246.9, 196.0, 164.8]),
        (49.00, [196.0, 246.9, 293.7, 146.8]),
    ]
    sec = total / 4.0
    for i, (root, freqs) in enumerate(sections):
        i0, i1 = int(i * sec * sr), int((i + 1) * sec * sr)
        tt = t[i0:i1] - i * sec
        buf = np.zeros(i1 - i0)
        for j, f in enumerate([root, root * 2] + freqs):
            lfo = 0.75 + 0.25 * np.sin(2 * np.pi * (0.033 + 0.014 * j) * tt + j * 1.3)
            buf += (0.50 / (j + 1)) * lfo * np.sin(2 * np.pi * f * tt)
        # filtered noise air
        noise = np.convolve(np.random.randn(i1 - i0), np.ones(64) / 64.0, mode="same")
        buf += 0.030 * noise * (0.6 + 0.4 * np.sin(2 * np.pi * 0.021 * tt))
        # slow envelope
        env = np.ones(i1 - i0)
        fin = int((2.0 if i == 0 else 2.5) * sr)
        fout = int(2.5 * sr)
        if fin < len(env):
            env[:fin] *= np.linspace(0, 1, fin)
        if fout < len(env):
            env[-fout:] *= np.linspace(1, 0, fout)
        mix[i0:i1] += buf * env

    mix /= np.max(np.abs(mix)) or 1.0
    mix *= 0.14

    # --- heartbeat pulse(s): speeds up as the episode builds -----------
    np.random.seed(3)
    for (b_start, b_end, bpm, amp, f) in beats:
        pulse_t = b_start
        cycle = 60.0 / bpm
        pulse = np.zeros(n)
        m = int(0.22 * sr)
        tt = np.arange(m) / sr
        thump = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.055)
        while pulse_t < b_end:
            for off, a, fq in ((0.0, 1.0, f), (0.19, 0.55, f * 0.84)):
                i0 = int((pulse_t + off) * sr)
                i1 = min(n, i0 + m)
                if i0 < n:
                    pulse[i0:i1] += thump[: i1 - i0] * (a * amp)
            pulse_t += cycle
        # fade in/out at the boundaries
        fade_in = int(1.2 * sr)
        fade_out = int(2.5 * sr)
        s = int(b_start * sr)
        e = int(b_end * sr)
        if e - s > fade_in:
            pulse[s:s + fade_in] *= np.linspace(0, 1, fade_in)
        if e - s > fade_out:
            pulse[e - fade_out:e] *= np.linspace(1, 0, fade_out)
        mix += pulse

    # --- cold-open whisper air: faint high noise, slowly opening --------
    air = np.convolve(np.random.randn(n), np.ones(96) / 96.0, mode="same")
    air_env = np.clip(np.linspace(0.0, 1.0, n) ** 3, 0, 1) * 0.020
    mix += air * air_env

    # master fades
    fi = int(2.0 * sr)
    mix[:fi] *= np.linspace(0, 1, fi)
    fo_start = int((total - 2.6) * sr)
    fo = n - fo_start
    mix[fo_start:] *= np.linspace(1, 0, fo)

    write_wav(path, mix, sr)
    return path


# --------------------------------------------------------------------------
# Scene construction — custom per-frame VideoClip with camera motion + flicker
# --------------------------------------------------------------------------
def grade_base(base):
    """Cartoon-mystery grade: teal shadows, warm highlights, slight S-curve."""
    x = base.astype(np.float32) / 255.0
    x = np.clip((x - 0.5) * 1.10 + 0.5, 0.0, 1.0)
    lum = x.mean(axis=2, keepdims=True)
    shadows = (1.0 - lum) ** 2
    highlights = lum ** 2
    x[..., 0] += 0.032 * highlights[..., 0] - 0.006 * shadows[..., 0]
    x[..., 2] += 0.036 * shadows[..., 0] - 0.009 * highlights[..., 0]
    x = np.clip(lum + (x - lum) * 1.10, 0.0, 1.0)
    return x  # keep as float 0..1


def load_base(path, W, H, extra=1.5):
    """Cover-fit a source, then apply a fixed mystery grade. Returns float32 0..1."""
    with Image.open(path) as im:
        im = im.convert("RGB")
        scale = max(W / im.size[0], H / im.size[1]) * extra
        new_w = max(int(im.size[0] * scale), W)
        new_h = max(int(im.size[1] * scale), H)
        base = im.resize((new_w, new_h), Image.LANCZOS)
    return grade_base(np.array(base))


def cover_crop(base, W, H, zoom, cx, cy):
    """Resize a centered (W/zoom, H/zoom) window of base to canvas (H, W)."""
    bh, bw = base.shape[0], base.shape[1]
    cw, ch = W / zoom, H / zoom
    x0 = (bw - cw) / 2 + cx
    y0 = (bh - ch) / 2 + cy
    x0 = max(0.0, min(bw - cw, x0))
    y0 = max(0.0, min(bh - ch, y0))
    win = base[int(y0):int(y0) + int(ch), int(x0):int(x0) + int(cw)]
    im = Image.fromarray((np.clip(win, 0, 1) * 255).astype(np.uint8))
    im = im.resize((W, H), Image.LANCZOS)
    return np.array(im)


def flicker_level(t, mode):
    if mode == "lamp":
        base = 0.88 + 0.12 * (0.55 * np.sin(2 * np.pi * 1.5 * t + 0.6)
                              + 0.45 * np.sin(2 * np.pi * 4.4 * t + 1.9))
        cyc = t % 2.87
        if cyc < 0.05:
            return 0.40
        if cyc < 0.11:
            return 0.66
        return base
    if mode == "bulb":
        base = 0.86 + 0.14 * (0.6 * np.sin(2 * np.pi * 0.6 * t + 0.3)
                              + 0.4 * np.sin(2 * np.pi * 2.2 * t + 1.1))
        cyc = t % 4.31
        if cyc < 0.05:
            return 0.45
        return base
    return 1.0


def make_scene_clip(path, duration, W, H, motion, flicker=False, shake=0.0, seed=0):
    base = load_base(path, W, H, extra=1.5)

    rng = np.random.default_rng(seed)
    phase_x = rng.uniform(0, 2 * np.pi)
    phase_y = rng.uniform(0, 2 * np.pi)
    drift_rx = rng.uniform(0.7, 1.3)
    drift_ry = rng.uniform(0.7, 1.3)

    def z_fn(t):
        p = t / duration
        if motion == "push":
            return 1.00 + 0.30 * p
        if motion == "drift":
            return 1.00 + 0.15 * p
        if motion == "dolly":
            return 1.00 + 0.40 * p
        if motion == "creep":
            return 1.00 + 0.22 * p
        if motion == "descent":
            return 1.00 + 0.30 * p
        return 1.0

    def pos_fn(t):
        pan_x = drift_rx * np.sin(2 * np.pi * 0.11 * t + phase_x) * 30.0
        pan_y = drift_ry * np.sin(2 * np.pi * 0.13 * t + phase_y) * 16.0 * (-1 if motion == "descent" else 1.0)
        if motion == "dolly":
            pan_x *= -1.0
        # hand-held shake in the dread scenes
        shx = shake * (0.6 * np.sin(2 * np.pi * 13.2 * t + phase_y) + 1.0 * np.sin(2 * np.pi * 4.6 * t + phase_x))
        shy = shake * (0.5 * np.sin(2 * np.pi * 11.9 * t + phase_x) + 0.7 * np.sin(2 * np.pi * 3.8 * t + phase_y))
        return (pan_x + shx, pan_y + shy)

    mode = "bulb" if "endcard" in path else "lamp"

    def make_frame(t):
        z = z_fn(t)
        cx, cy = pos_fn(t)
        # quantize to reduce layout churn; tiny jitter is invisible at 24fps
        cx = int(round(cx))
        cy = int(round(cy))
        win = cover_crop(base, W, H, z, cx, cy)
        # flicker is multiplied in [0,1] float space
        if flicker:
            lv = flicker_level(t, mode)
            frame = (win.astype(np.float32) * lv).astype(np.uint8)
        else:
            frame = win
        return frame

    return VideoClip(make_frame, duration=duration).with_duration(duration)


# --------------------------------------------------------------------------
# Overlays
# --------------------------------------------------------------------------
def vignette_clip(W, H):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    alpha = np.clip((r - 0.55) / 1.0, 0, 1) ** 1.7 * 0.62
    black = np.zeros((H, W, 3), dtype=np.uint8)
    return ImageClip(black).with_mask(ImageClip(alpha.astype(np.float64), is_mask=True))


def letterbox(W, H):
    bar = int((H - W / 2.35) / 2)
    top = ColorClip(color=(0, 0, 0), size=(W, bar)).with_position((0, 0))
    bot = ColorClip(color=(0, 0, 0), size=(W, bar)).with_position((0, H - bar))
    return [top, bot]


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--height", type=int, default=720)
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--preset", default="ultrafast")
    ap.add_argument("--output", default=os.path.join(HERE, "episode_hollow_house.mp4"))
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--target", type=float, default=TARGET_TOTAL)
    args = ap.parse_args()

    W, H = args.width, args.height
    FPS = args.fps
    font = find_font()
    os.makedirs(ASSETS_DIR, exist_ok=True)

    # ---- timeline: narration-driven durations with a hold for the end card
    narrs, whispers = [], []
    for i, spec in enumerate(SCENE_SPECS):
        p = os.path.join(AUDIO_DIR, spec[1])
        if not os.path.exists(p):
            raise SystemExit(f"Missing narration: {p}")
        narrs.append(AudioFileClip(p))
    hook_path = os.path.join(AUDIO_DIR, END_HOOK)
    hook = AudioFileClip(hook_path) if os.path.exists(hook_path) else None
    whispers = []
    for i, spec in enumerate(SCENE_SPECS):
        if i == 4:  # Bram scene
            w = os.path.join(AUDIO_DIR, "bram.mp3")
            if os.path.exists(w):
                whispers.append(AudioFileClip(w))
            else:
                whispers.append(None)
        else:
            whispers.append(None)

    TAIL = 9.4     # camera dwell after narration — kills the "static slideshow" feel
    PAD_START = 0.7
    hook_tail = 11.0 if hook is not None else 6.0   # room for the end-card hook
    durs = [n.duration + PAD_START + TAIL for n in narrs]
    # the end card ("TO BE CONTINUED") lives ON the final curtain scene
    durs[-1] = max(durs[-1], hook_tail + (hook.duration if hook else 0.0))

    total = sum(durs) - CF * (len(durs) - 1)
    extra = args.target - total
    if extra > 0.5:
        durs[-1] += extra          # hold the final card slightly longer
        total += extra
    elif extra < -2:
        durs[-1] = max(9.0, durs[-1] + extra)
        total = sum(durs) - CF * (len(durs) - 1)

    starts = []
    s = 0.0
    for d in durs:
        starts.append(s)
        s += d - CF
    total = starts[-1] + durs[-1]

    print(f"[2/5] building scenes ({total:.1f}s @ {W}x{H}/{FPS}fps)")
    for i, (img, narr, flicker, shake, motion, title) in enumerate(SCENE_SPECS):
        print(f"  scene {i+1:>2}: {title:<14} {durs[i]:5.1f}s  {motion:<7}")

    # heartbeat: accelerating throb through door/mirror/curtain
    beat_start = starts[5]        # THE DOOR
    beat_end = total
    beats = [
        (starts[0], starts[3], 54, 0.05, 47.0),                 # weak at the start
        (beat_start, starts[-1], 80, 0.16, 52.0),                # door/mirror
        (starts[-1], beat_end, 120, 0.32, 58.0),                 # curtain climax
    ]

    print("[1/5] sound design")
    scene_wav = build_score(
        os.path.join(ASSETS_DIR, "score.wav"), total, beats
    )

    # ---- build scenes with per-frame motion ----
    layers, captions = [], []
    for i, (img, narr, flicker, shake, motion, title) in enumerate(SCENE_SPECS):
        clip = make_scene_clip(
            os.path.join(SCENES_DIR, img), durs[i], W, H, motion,
            flicker=flicker, shake=shake * 1.15, seed=100 + i * 17,
        )
        if i > 0:
            clip = clip.with_effects([CrossFadeIn(CF)])
        if i == 8:
            clip = clip.with_effects([FadeOut(2.0)])
        clip = clip.with_start(starts[i])
        layers.append(clip)

        n_num = f"0{i+1}"
        cap = TextClip(
            text=f"{n_num}  ·  {title}",
            font=font, font_size=int(H * 0.036), color="#EBD9A8",
            stroke_color="#000000", stroke_width=2, method="label",
        ).with_start(starts[i] + 0.7).with_duration(min(4.4, durs[i] - 1.6)) \
            .with_effects([FadeIn(0.5), FadeOut(0.7)]) \
            .with_position((int(W * 0.05), int(H - H / 2.35 / 2 - H * 0.115)))
        captions.append(cap)

    # ---- cold-open title card ----
    title_text = TextClip(
        text="I'M MOVIE", font=font, font_size=int(H * 0.13),
        color="#EBD9A8", stroke_color="#000000", stroke_width=3, method="label",
    ).with_duration(11.5).with_start(starts[0] + 0.4) \
        .with_effects([FadeIn(1.2), FadeOut(1.6)]) \
        .with_position(("center", int(H * 0.38)))
    kicker = TextClip(
        text=f"{EPISODE}  ·  {EPISODE_TITLE}", font=font, font_size=int(H * 0.035),
        color="#C8B89A", stroke_color="#000000", stroke_width=2, method="label",
    ).with_duration(11.0).with_start(starts[0] + 1.4) \
        .with_effects([FadeIn(1.0), FadeOut(1.4)]) \
        .with_position(("center", int(H * 0.56)))

    # ---- end card (TO BE CONTINUED) ----
    end_text = TextClip(
        text=END_TEXT, font=font, font_size=int(H * 0.085),
        color="#EBD9A8", stroke_color="#000000", stroke_width=3, method="label",
    ).with_duration(10.2).with_start(starts[-1] + 1.6) \
        .with_effects([FadeIn(1.3), FadeOut(2.2)]) \
        .with_position(("center", int(H * 0.38)))
    end_question = TextClip(
        text=END_QUESTION, font=font, font_size=int(H * 0.030),
        color="#C9B689", stroke_color="#000000", stroke_width=1, method="label",
    ).with_duration(7.6).with_start(starts[-1] + 2.7) \
        .with_effects([FadeIn(1.1), FadeOut(1.6)]) \
        .with_position(("center", int(H * 0.55)))

    bg = ColorClip(color=(0, 0, 0), size=(W, H)).with_duration(total)
    timeline = CompositeVideoClip(
        [bg] + layers + [vignette_clip(W, H).with_duration(total)] + letterbox(W, H)
        + captions + [title_text, kicker, end_text, end_question],
        size=(W, H),
    ).with_duration(total)

    # ---- audio: narration + whisper + hook + score ----
    print("[3/5] mixing narration + score")
    audio_clips = [AudioFileClip(scene_wav)]
    for i, n in enumerate(narrs):
        audio_clips.append(n.with_start(starts[i] + PAD_START))
    # Bram whisper, well into his scene
    if whispers[4] is not None:
        audio_clips.append(whispers[4].with_start(starts[4] + 2.6))
    if hook is not None:
        audio_clips.append(hook.with_start(starts[-1] + 1.4))
    master = CompositeAudioClip(audio_clips).with_duration(total)
    timeline = timeline.with_audio(master)

    print(f"[4/5] render -> {os.path.basename(args.output)}")
    timeline.write_videofile(
        args.output,
        fps=FPS,
        codec="libx264",
        audio_codec="aac",
        preset=args.preset,
        threads=args.threads,
        ffmpeg_params=["-movflags", "+faststart"],
    )
    print(f"[5/5] Done: {args.output} ({total:.1f}s, {os.path.getsize(args.output)/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
