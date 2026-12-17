#!/usr/bin/env python3
"""
build_film.py — I'M MOVIE: THE HOLLOW HOUSE (3D film)
====================================================
Stitches the 3D render frames into the final film:

  frames -> letterboxed, vignetted base clip
        -> title card ("I'M MOVIE / EPISODE 01 · THE HOLLOW HOUSE")
        -> narration (voice-03) + Bram whisper (voice-02) + dark score
        -> "TO BE CONTINUED" end card (question, cliffhanger)
        -> H.264/AAC export

Usage:
    .venv/bin/python ukaab_video/show/film/build_film.py \
        --frames-dir ukaab_video/show/film/_frames \
        --output ukaab_video/show/hollow_house_3d.mp4 \
        --fps 16 --scale 1280 --threads 2
"""
import argparse
import os
import sys
import wave
import glob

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
from moviepy.video.fx import FadeIn, FadeOut

HERE = os.path.dirname(os.path.abspath(__file__))
SHOW_DIR = os.path.dirname(HERE)
DEFAULT_OUTPUT = os.path.join(SHOW_DIR, "hollow_house_3d.mp4")

# --------------------------------------------------------------------------
# Config
# --------------------------------------------------------------------------
TITLE = "I'M MOVIE"
EPISODE = "EPISODE 01"
EPISODE_TITLE = "THE HOLLOW HOUSE"
END_TEXT = "TO BE CONTINUED"
END_QUESTION = "What lives behind the curtain?  Who is the figure in the mirror?"

FPS = 16

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
]


def find_font():
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            return p
    raise SystemExit("No TTF font found (need DejaVuSans).")


# --------------------------------------------------------------------------
# Sound design: dark drone + slow throb that builds toward the cliffhanger
# (same design as EP.1 — teal/amber series identity)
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
    n = int((total + 2.0) * sr)
    t = np.arange(n) / sr
    mix = np.zeros(n)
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
        noise = np.convolve(np.random.randn(i1 - i0), np.ones(64) / 64.0, mode="same")
        buf += 0.030 * noise * (0.6 + 0.4 * np.sin(2 * np.pi * 0.021 * tt))
        env = np.ones(i1 - i0)
        fin = int(2.0 * sr)
        fout = int(2.5 * sr)
        if fin < len(env):
            env[:fin] *= np.linspace(0, 1, fin)
        if fout < len(env):
            env[-fout:] *= np.linspace(1, 0, fout)
        mix[i0:i1] += buf * env

    mix /= np.max(np.abs(mix)) or 1.0
    mix *= 0.12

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
        fade_in = int(1.2 * sr)
        fade_out = int(2.5 * sr)
        s = min(n, int(b_start * sr))
        e = min(n, int(b_end * sr))
        if e > n:
            e = n
        if e - s > fade_in:
            pulse[s:s + fade_in] *= np.linspace(0, 1, fade_in)
        if e - s > fade_out:
            fo = min(fade_out, e - s)
            pulse[e - fo:e] *= np.linspace(1, 0, fo)
        mix += pulse

    air = np.convolve(np.random.randn(n), np.ones(96) / 96.0, mode="same")
    air_env = np.clip(np.linspace(0.0, 1.0, n) ** 3, 0, 1) * 0.016
    mix += air * air_env

    fade = int(1.6 * sr)
    mix[:fade] *= np.linspace(0, 1, fade)
    mix[-fade:] *= np.linspace(1, 0, fade)

    write_wav(path, mix, sr)
    return path


# --------------------------------------------------------------------------
# Helpers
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames-dir", default=os.path.join(HERE, "_frames"))
    ap.add_argument("--output", default=DEFAULT_OUTPUT)
    ap.add_argument("--fps", type=int, default=FPS)
    ap.add_argument("--width", type=int, default=640)
    ap.add_argument("--height", type=int, default=360)
    ap.add_argument("--scale", type=int, default=1280,
                    help="final width. 0 = keep source size")
    ap.add_argument("--preset", default="ultrafast")
    ap.add_argument("--threads", type=int, default=2)
    args = ap.parse_args()

    font = find_font()

    frames = sorted(glob.glob(os.path.join(args.frames_dir, "frame_*.png")))
    if not frames:
        raise SystemExit(f"No frames found in {args.frames_dir}")
    N = len(frames)
    W, H = args.width, args.height
    total = N / args.fps
    print(f"[1/5] frames: {N}  ({total:.1f}s @ {args.fps}fps)")

    def get_frame(t):
        i = int(t * args.fps)
        if i < 0:
            i = 0
        if i >= N:
            i = N - 1
        return np.array(Image.open(frames[i]))

    base = VideoClip(get_frame, duration=total).with_fps(args.fps).with_is_mask(False)

    # title / end cards
    title_text = TextClip(
        text=TITLE, font=font, font_size=int(H * 0.115),
        color="#EBD9A8", stroke_color="#000000", stroke_width=3, method="label",
    ).with_duration(4.6).with_start(0.6) \
        .with_effects([FadeIn(1.2), FadeOut(1.6)]) \
        .with_position(("center", int(H * 0.30)))
    kicker = TextClip(
        text=f"{EPISODE}  ·  {EPISODE_TITLE}", font=font, font_size=int(H * 0.032),
        color="#C8B89A", stroke_color="#000000", stroke_width=2, method="label",
    ).with_duration(4.2).with_start(1.3) \
        .with_effects([FadeIn(1.0), FadeOut(1.4)]) \
        .with_position(("center", int(H * 0.52)))
    end_start = total - 4.8
    end_text = TextClip(
        text=END_TEXT, font=font, font_size=int(H * 0.075),
        color="#EBD9A8", stroke_color="#000000", stroke_width=3, method="label",
    ).with_duration(4.6).with_start(end_start + 0.5) \
        .with_effects([FadeIn(1.2), FadeOut(1.8)]) \
        .with_position(("center", int(H * 0.30)))
    end_question = TextClip(
        text=END_QUESTION, font=font, font_size=int(H * 0.024),
        color="#C9B689", stroke_color="#000000", stroke_width=1, method="label",
    ).with_duration(3.8).with_start(end_start + 1.5) \
        .with_effects([FadeIn(1.0), FadeOut(1.5)]) \
        .with_position(("center", int(H * 0.50)))

    bg = ColorClip(color=(0, 0, 0), size=(W, H)).with_duration(total)
    scenes = [base]
    letter = letterbox(W, H)
    timeline = CompositeVideoClip(
        [bg] + scenes + [vignette_clip(W, H).with_duration(total)] + letter
        + [title_text, kicker, end_text, end_question],
        size=(W, H),
    ).with_duration(total)

    # ---------------- audio ----------------
    print("[2/5] sound design")
    assets = os.path.join(HERE, "assets")
    os.makedirs(assets, exist_ok=True)
    score_path = os.path.join(assets, "score.wav")
    total_audio = total + 2.0
    beats = [
        (0.0, 7.0, 52, 0.05, 47.0),
        (10.0, 23.5, 78, 0.15, 52.0),
        (23.5, 30.0, 118, 0.30, 58.0),
    ]
    build_score(score_path, total_audio, beats)
    print("  score.wav built")

    audio_clips = [AudioFileClip(score_path)]

    def add_nar(filename, start, vol=1.0):
        p = os.path.join(HERE, filename)
        if not os.path.exists(p):
            print(f"  missing narration: {filename}")
            return
        audio_clips.append(AudioFileClip(p).with_start(start).with_volume_scaled(vol))

    add_nar("nar_01.mp3", 0.5, 0.85)
    add_nar("nar_02.mp3", 6.8, 0.85)
    add_nar("nar_03.mp3", 13.0, 0.85)

    bram_p = os.path.join(SHOW_DIR, "audio", "bram.mp3")
    if os.path.exists(bram_p):
        bram = AudioFileClip(bram_p).with_start(20.5)
        audio_clips.append(bram)
    else:
        print("  missing bram.mp3 whisper")

    master = CompositeAudioClip(audio_clips).with_duration(total)
    timeline = timeline.with_audio(master)

    print("[3/5] render")
    timeline.write_videofile(
        args.output,
        fps=args.fps,
        codec="libx264",
        audio_codec="aac",
        preset=args.preset,
        threads=args.threads,
        ffmpeg_params=["-movflags", "+faststart"],
    )

    size_mb = os.path.getsize(args.output) / 1e6
    print(f"[4/5] wrote {args.output} ({size_mb:.1f} MB, {total:.1f}s)")

    # ---------------- upscale to YouTube width ----------------
    ffmpeg = os.environ.get("FFMPEG")
    if not ffmpeg:
        try:
            import imageio_ffmpeg
            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg = None

    if ffmpeg and args.scale > 0 and args.scale != W:
        out_hi = args.output.replace(".mp4", "_full.mp4")
        print(f"[5/5] upscaling -> {out_hi} ({args.scale}px)")
        import subprocess
        subprocess.check_call([
            ffmpeg, "-y", "-i", args.output,
            "-vf", f"scale={args.scale}:-2",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-c:a", "copy", "-movflags", "+faststart", out_hi,
        ])
        print(f"  wrote {out_hi} ({os.path.getsize(out_hi)/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
