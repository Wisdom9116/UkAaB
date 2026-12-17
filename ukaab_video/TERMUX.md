# Termux build commands — "Womb to Baby" cinematic short

## 1. One-time setup

```bash
pkg update -y && pkg upgrade -y
pkg install -y python ffmpeg clang
pip install moviepy numpy pillow
```

> If `imageio-ffmpeg` fails to install its bundled ffmpeg on your phone,
> point MoviePy at Termux's ffmpeg instead:
> ```bash
> pkg install -y ffmpeg
> export IMAGEIO_FFMPEG_EXE="$(which ffmpeg)"
> ```

Fonts (needed for the captions):

```bash
pkg install -y ttf-dejavu
```

## 2. Get the project files

The project lives in this repo's `ukaab_video/` folder (contains
`build_video.py`, `scenes/*.jpg` and `audio/*.mp3`). Download it directly:

```bash
pkg install -y wget
wget -O ukaab_video.tar.gz "https://github.com/Wisdom9116/UkAaB/archive/refs/heads/arena/d4863ec9-ukaab.tar.gz"
tar -xzf ukaab_video.tar.gz
cd UkAaB-arena-d4863ec9-ukaab/ukaab_video
```

(Or, if you prefer git: `pkg install -y git` then
`git clone --depth 1 --branch arena/d4863ec9-ukaab https://github.com/Wisdom9116/UkAaB.git`
and `cd UkAaB/ukaab_video`.)

## 3. Render the video

Fast render (720p — recommended on phones):

```bash
python build_video.py --preset ultrafast
```

Higher quality (1080p, slower — plug in your charger):

```bash
python build_video.py --width 1920 --height 1080 --preset medium --threads 2
```

Output: `ukaab_video/womb_to_baby_cinematic.mp4` (~2 minutes, with
narration, ambient score and heartbeat SFX).

## 4. Upgrade scenes to real AI video (optional)

The script accepts video clips in place of stills. Generate an AI video
clip for any scene (Runway, Kling, Luma, Pika, Sora…), save it with the
same slot name and rebuild:

```
scenes/scene03.mp4   <- replaces scene03.jpg automatically
```

Everything else (crossfades, Ken Burns, captions, audio) stays the same.

## Troubleshooting

| Problem | Fix |
|---|---|
| `No module named 'moviepy'` | `pip install moviepy numpy pillow` |
| `ffmpeg` / imageio errors | `pkg install ffmpeg` and export `IMAGEIO_FFMPEG_EXE="$(which ffmpeg)"` |
| `No TTF font found` | `pkg install ttf-dejavu` |
| Render very slow | keep `--preset ultrafast`, close other apps, lower `--fps 24` |
| `Permission denied` | run `termux-setup-storage` first |
| Out of storage | render 720p only; each run is ~10–25 MB |
