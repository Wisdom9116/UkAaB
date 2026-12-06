#!/usr/bin/env python3
"""
Render ready-to-post TikTok videos from the published tips.

    python3 scripts/make-tiktok-video.py                # all upcoming tips
    python3 scripts/make-tiktok-video.py --limit 3      # just three
    python3 scripts/make-tiktok-video.py --slug arsenal-v-inter

Output: social/<slug>.mp4  — 1080x1920, H.264, silent (add trending audio in
the TikTok app; that is what the algorithm rewards).

Each video is a 12-second vertical card:
    hook  ->  fixture  ->  the pick  ->  reasoning  ->  end card with the record

No ffmpeg install needed: imageio-ffmpeg ships its own binary.
"""
import argparse
import json
import math
import os
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "social")
W, H = 1080, 1920
FPS = 24

BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

GREEN = (61, 220, 132)
WHITE = (255, 255, 255)
MUTED = (150, 170, 190)
DARK = (4, 7, 12)
CARD = (9, 17, 25)
LINE = (28, 42, 56)

HANDLE = "is.gd/ukaabtips"
STATS = ()  # filled at runtime from data/content.json


def compute_stats(tips):
    """Same maths as the website: profit = stake*(odds-1) / -stake."""
    settled = [t for t in tips if t.get("status") in ("won", "lost")]
    staked = sum(float(t.get("stake") or 0) for t in settled)
    profit = 0.0
    for t in settled:
        stake = float(t.get("stake") or 0)
        odds = float(t.get("odds") or 0)
        profit += stake * (odds - 1) if t["status"] == "won" else -stake
    won = sum(1 for t in settled if t["status"] == "won")
    return {
        "total": len(tips),
        "settled": len(settled),
        "won": won,
        "lost": len(settled) - won,
        "staked": staked,
        "profit": profit,
        "roi": (profit / staked * 100) if staked else 0.0,
        "hit": (won / len(settled) * 100) if settled else 0.0,
    }


# ---------------------------------------------------------------- helpers
def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def wof(d, text, f, tr=0):
    if not text:
        return 0
    return sum(d.textlength(c, font=f) + tr for c in text) - tr


def tracked(d, xy, text, f, fill, tr=0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += d.textlength(ch, font=f) + tr


def center(d, y, text, f, fill, tr=0):
    tracked(d, ((W - wof(d, text, f, tr)) / 2, y), text, f, fill, tr)


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")


def wrap(d, text, f, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if d.textlength(trial, font=f) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def kickoff_line(tip):
    from datetime import datetime
    try:
        dt = datetime.fromisoformat(tip.get("kickoff") or "")
        return "KICK-OFF " + dt.strftime("%a %d %b, %H:%M").upper()
    except Exception:
        return ""


def ease(t):
    """smooth 0..1"""
    return 1 - (1 - min(max(t, 0.0), 1.0)) ** 3


# ---------------------------------------------------------------- scenes
def base_frame(logo):
    """Dark vertical field with the round eagle mark sitting on it."""
    img = Image.new("RGB", (W, H), DARK)
    d = ImageDraw.Draw(img)
    for i in range(520):
        a = int(16 * (1 - i / 520))
        d.line([(0, i), (W, i)], fill=(4 + a, 8 + a * 2, 13 + a))
    size = 250
    mark = logo.resize((size, size), Image.LANCZOS)
    img.paste(mark, ((W - size) // 2, 92), mark)
    return img


def scene_hook(tip):
    img = Image.new("RGB", (W, H), DARK)
    d = ImageDraw.Draw(img)
    for i in range(700):
        a = int(22 * (1 - i / 700))
        d.line([(0, i), (W, i)], fill=(4 + a, 9 + a * 2, 14 + a))
    d.text((70, 640), "MY PICK", font=font(BOLD, 132), fill=GREEN)
    f = font(BOLD, 100)
    y = 850
    for line in wrap(d, f'{tip["homeTeam"]} v {tip["awayTeam"]}', f, W - 140):
        d.text((70, y), line, font=f, fill=WHITE)
        y += 122
    d.text((70, y + 40), tip["league"].upper(), font=font(BOLD, 44), fill=MUTED)
    d.text((70, y + 108), kickoff_line(tip), font=font(BOLD, 34), fill=(120, 190, 255))
    d.rectangle([70, y + 190, 260, y + 198], fill=GREEN)
    d.text((70, 1560), "UkAaB TIPS", font=font(BOLD, 46), fill=GREEN)
    d.text((70, 1620), "public record · losers included", font=font(REG, 30), fill=MUTED)
    return img


def scene_pick(tip, logo):
    img = base_frame(logo)
    d = ImageDraw.Draw(img)
    center(d, 470, "THE PICK", font(BOLD, 44), MUTED, 8)
    sel_f = font(BOLD, 78)
    lines = wrap(d, tip["selection"], sel_f, W - 160)
    y = 560
    for line in lines:
        center(d, y, line, sel_f, GREEN)
        y += 96
    center(d, y + 30, f'{tip["market"]}', font(REG, 36), MUTED)
    # odds / stake panel
    d.rounded_rectangle([70, y + 130, W - 70, y + 380], radius=24, fill=CARD, outline=LINE, width=2)
    f1 = font(BOLD, 30)
    f2 = font(BOLD, 66)
    for i, (k, v) in enumerate(
        [("ODDS", f'{tip["odds"]:.2f}'), ("STAKE", f'{tip["stake"]:.1f}u'), ("CONFIDENCE", f'{tip["confidence"]}/5')]
    ):
        cx = 70 + (W - 140) / 3 * (i + 0.5)
        tw = wof(d, k, f1, 2)
        tracked(d, (cx - tw / 2, y + 165), k, f1, MUTED, 2)
        tw = wof(d, v, f2)
        tracked(d, (cx - tw / 2, y + 215), v, f2, WHITE)
    return img


def scene_reason(tip, logo):
    img = base_frame(logo)
    d = ImageDraw.Draw(img)
    text = tip.get("analysis") or "Full reasoning published with the tip."

    # shrink the type until the complete reasoning fits the safe area
    for size in (50, 46, 42, 38, 34, 30):
        f = font(REG, size)
        lines = wrap(d, text, f, W - 170)
        lead = int(size * 1.42)
        if len(lines) * lead <= 760:
            break

    block_h = len(lines) * lead
    y = 430 + (760 - block_h) / 2
    for line in lines:
        d.text((85, y), line, font=f, fill=(214, 226, 236))
        y += lead

    # sign-off placed just under the paragraph, not floating in dead space
    y += 26
    d.rectangle([85, y, 235, y + 5], fill=GREEN)
    d.text((258, y - 16), "full write-up in bio", font=font(REG, 30), fill=MUTED)
    return img


def scene_end(logo):
    img = base_frame(logo)
    d = ImageDraw.Draw(img)
    center(d, 520, "THE RECORD", font(BOLD, 46), MUTED, 8)
    f1, f2 = font(BOLD, 92), font(REG, 30)
    y = 610
    for big, small in STATS:
        center(d, y, big, f1, GREEN)
        center(d, y + 108, small, f2, MUTED)
        y += 210
    center(d, 1330, "losers included", font(BOLD, 46), WHITE)
    center(d, 1420, HANDLE, font(BOLD, 60), GREEN, 2)
    center(d, 1540, "18+ · predictions only · not a bookmaker", font(REG, 27), (110, 128, 145))
    return img



def scene_weekly(stats, recent, logo):
    """'Sunday record check' — the honest scoreboard, losses shown."""
    img = base_frame(logo)
    d = ImageDraw.Draw(img)
    center(d, 420, "THIS WEEK'S RECORD", font(BOLD, 46), MUTED, 12)

    f1, f2 = font(BOLD, 86), font(REG, 30)
    cols = [
        (f'{stats["won"]}W', "won"),
        (f'{stats["lost"]}L', "lost"),
        (f'{stats["hit"]:.0f}%', "hit rate"),
    ]
    for i, (big, small) in enumerate(cols):
        cx = W / 3 * (i + 0.5)
        colour = WHITE if i == 1 else GREEN
        tw = wof(d, big, f1)
        tracked(d, (cx - tw / 2, 500), big, f1, colour)
        tw = wof(d, small, f2)
        tracked(d, (cx - tw / 2, 600), small, f2, MUTED)

    d.line([(W * .16, 680), (W * .84, 680)], fill=LINE, width=2)

    # profit / roi / staked
    f3, f4 = font(BOLD, 74), font(REG, 28)
    rows = [
        (("+" if stats["profit"] >= 0 else "−") + f'{abs(stats["profit"]):.2f}u', "profit", GREEN if stats["profit"] >= 0 else (255, 110, 110)),
        (("+" if stats["roi"] >= 0 else "−") + f'{abs(stats["roi"]):.1f}%', "ROI", GREEN if stats["roi"] >= 0 else (255, 110, 110)),
        (f'{stats["staked"]:.1f}u', "staked", WHITE),
    ]
    y = 720
    for big, small, colour in rows:
        center(d, y, big, f3, colour)
        center(d, y + 92, small, f4, MUTED)
        y += 200

    # last few settled tips, losers included
    if recent:
        center(d, 1330, "LAST SETTLED", font(BOLD, 30), MUTED, 8)
        fe = font(BOLD, 30)
        yy = 1390
        for t in recent[-3:]:
            mark = "WON " if t["status"] == "won" else "LOST"
            colour = GREEN if t["status"] == "won" else (255, 110, 110)
            line = f'{mark}  {t["homeTeam"]} v {t["awayTeam"]}'
            if len(line) > 34:
                line = line[:33] + "…"
            d.text((85, yy), line, font=fe, fill=colour)
            yy += 46

    center(d, 1620, HANDLE, font(BOLD, 46), GREEN, 2)
    center(d, 1700, "18+ · predictions only · not a bookmaker", font(REG, 25), (110, 128, 145))
    return img


# ---------------------------------------------------------------- render
def render(tip, logo, out_path, ffmpeg, weekly=None):
    if weekly is not None:
        stats, recent = weekly
        scenes = [
            (scene_hook(tip), 2.4),
            (scene_weekly(stats, recent, logo), 7.0),
            (scene_end(logo), 3.0),
        ]
    else:
        scenes = [
            (scene_hook(tip), 2.6),
            (scene_pick(tip, logo), 4.0),
            (scene_reason(tip, logo), 4.4),
            (scene_end(logo), 3.0),
        ]
    frames = []
    for img, secs in scenes:
        frames.append((img, secs))

    tmp = tempfile.mkdtemp()
    n = 0
    for img, secs in frames:
        count = max(1, int(round(secs * FPS)))
        for i in range(count):
            # gentle 4% zoom for motion (TikTok punishes static frames)
            z = 1.0 + 0.04 * ease(i / max(1, count - 1))
            cw, ch = int(W / z), int(H / z)
            cx, cy = (W - cw) // 2, (H - ch) // 2
            frame = img.crop((cx, cy, cx + cw, cy + ch)).resize((W, H), Image.LANCZOS)
            frame.save(os.path.join(tmp, f"{n:05d}.jpg"), quality=90)
            n += 1

    cmd = [
        ffmpeg, "-y", "-loglevel", "error",
        "-framerate", str(FPS), "-i", os.path.join(tmp, "%05d.jpg"),
        "-vf", "format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-crf", "21",
        "-movflags", "+faststart",
        out_path,
    ]
    subprocess.run(cmd, check=True)
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    return n


def caption(tip):
    """Ready-to-paste TikTok caption."""
    return (
        f'{tip["homeTeam"]} v {tip["awayTeam"]} — my pick ⚽\n'
        f'{tip["selection"]} @ {tip["odds"]:.2f} ({tip["market"]})\n\n'
        "Every pick posted before kick-off, then settled on the public record — "
        "winners AND losers. Full record in bio.\n"
        "#footballtips #bettingtips #football #"
        f'{slugify(tip["league"]).replace("-", "")} #'
        f'{slugify(tip["homeTeam"]).replace("-", "")} #'
        f'{slugify(tip["awayTeam"]).replace("-", "")}'
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--slug", default="")
    ap.add_argument("--weekly", action="store_true", help="render the weekly record video")
    args = ap.parse_args()

    try:
        import imageio_ffmpeg

        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        print("ffmpeg unavailable — run: pip install imageio-ffmpeg")
        return 1

    logo = Image.open(os.path.join(ROOT, "assets/img/eagle-mark.png")).convert("RGBA")
    with open(os.path.join(ROOT, "data/content.json"), encoding="utf-8") as fh:
        tips = json.load(fh).get("tips") or []

    global STATS
    stats = compute_stats(tips)
    STATS = (
        (str(stats["total"]), "tips"),
        (f'{stats["hit"]:.0f}%', "hit rate"),
        (("+" if stats["roi"] >= 0 else "−") + f'{abs(stats["roi"]):.1f}%', "ROI"),
    )

    if args.weekly:
        settled = [t for t in tips if t.get("status") in ("won", "lost")]
        settled.sort(key=lambda t: t.get("kickoff") or "")
        upcoming = sorted(
            [t for t in tips if t.get("status") in ("pending", "upcoming")],
            key=lambda t: t.get("kickoff") or "",
        )
        if not upcoming:
            print("no upcoming tip to anchor the weekly video")
            return 1
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, "weekly-record.mp4")
        frames = render(upcoming[0], logo, path, ffmpeg, weekly=(stats, settled))
        print(f"  social/weekly-record.mp4  ({os.path.getsize(path)//1024} KB, {frames} frames)")
        with open(os.path.join(OUT, "captions.md"), "a", encoding="utf-8") as fh:
            fh.write(
                "## `social/weekly-record.mp4`\n\n```\n"
                f'{stats["won"]}W-{stats["lost"]}L · {stats["hit"]:.0f}% hit rate · '
                f'{stats["profit"]:+.2f}u · {stats["roi"]:+.1f}% ROI\n\n'
                "Every pick posted before kick-off, then settled on the public record — "
                "winners AND losers. Check it yourself: is.gd/ukaabtips\n"
                "#footballtips #bettingtips #football #acca #transparency\n```\n\n"
            )
        return 0

    upcoming = [t for t in tips if t.get("status") in ("pending", "upcoming")]
    upcoming.sort(key=lambda t: t.get("kickoff") or "")
    if args.slug:
        upcoming = [t for t in upcoming if slugify(f'{t["homeTeam"]} v {t["awayTeam"]}') == args.slug]
    if args.limit:
        upcoming = upcoming[: args.limit]
    if not upcoming:
        print("no upcoming tips to render")
        return 1

    os.makedirs(OUT, exist_ok=True)
    manifest = []
    for tip in upcoming:
        slug = slugify(f'{tip["homeTeam"]} v {tip["awayTeam"]}')
        path = os.path.join(OUT, slug + ".mp4")
        frames = render(tip, logo, path, ffmpeg)
        size = os.path.getsize(path) // 1024
        manifest.append({"file": f"social/{slug}.mp4", "caption": caption(tip), "tip": tip})
        print(f"  social/{slug}.mp4  ({size} KB, {frames} frames)")

    with open(os.path.join(OUT, "captions.md"), "w", encoding="utf-8") as fh:
        fh.write("# TikTok captions — ready to paste\n\n")
        fh.write("Post one per day, 18:00–21:00, one hour before kick-off.\n\n")
        for item in manifest:
            fh.write(f"## `{item['file']}`\n\n```\n{item['caption']}\n```\n\n")
    print(f"\n{len(manifest)} videos + social/captions.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
