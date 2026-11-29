import glob
import math
import os
import subprocess
import wave

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FPS = 30
WIDTH = 1920
HEIGHT = 1080
TOTAL_FRAMES = 900
DURATION = TOTAL_FRAMES / FPS

FRAMES_DIR = os.path.abspath("promo/frames")
AUDIO_PATH = os.path.abspath("promo/soundtrack.wav")
OUTPUT_MP4 = os.path.abspath("promo/wildland-ad-16x9.mp4")


def find_font(candidates, size):
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


BOLD_FONTS = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\calibrib.ttf",
    r"C:\Windows\Fonts\impact.ttf",
]
REG_FONTS = [
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]

FONT_HERO = find_font(BOLD_FONTS, 118)
FONT_TITLE = find_font(BOLD_FONTS, 62)
FONT_SUB = find_font(BOLD_FONTS, 28)
FONT_KICKER = find_font(BOLD_FONTS, 26)
FONT_BADGE = find_font(BOLD_FONTS, 22)
FONT_BUG = find_font(BOLD_FONTS, 24)


def ease_out_cubic(x):
    x = max(0.0, min(1.0, x))
    return 1.0 - (1.0 - x) ** 3


def synthesize_soundtrack(out_wav_path):
    sr = 48000
    n = int(DURATION * sr)
    t = np.linspace(0.0, DURATION, n, endpoint=False, dtype=np.float64)

    bpm = 128.0
    beat_dur = 60.0 / bpm
    beat_pos = t / beat_dur
    beat_phase = beat_pos % 1.0
    beat_idx = np.floor(beat_pos).astype(np.int32)

    # 1. Punchy electronic kick on every beat (dropped slightly during intro 0..1.8s)
    kick_t = beat_phase * beat_dur
    kick_freq = 48.0 + 115.0 * np.exp(-kick_t * 36.0)
    kick_env = np.exp(-kick_t * 14.0) * (t >= 1.8) * (t < 29.3)
    kick = np.sin(2.0 * np.pi * kick_freq * kick_t) * kick_env * 0.62

    # 2. Snappy clap/snare on beats 2 & 4
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(n)
    snare_mask = ((beat_idx % 2) == 1) & (t >= 3.7) & (t < 26.5)
    snare_env = np.exp(-kick_t * 20.0) * snare_mask
    snare_tone = np.sin(2.0 * np.pi * 195.0 * kick_t) * np.exp(-kick_t * 28.0)
    snare = (noise * 0.38 + snare_tone * 0.45) * snare_env

    # 3. Crisp 16th-note driving hi-hats
    step16 = (t / (beat_dur / 4.0)) % 1.0
    hat_t = step16 * (beat_dur / 4.0)
    hat_env = np.exp(-hat_t * 58.0) * (t >= 4.2) * (t < 26.2)
    # High-pass approximation via diff
    hp_noise = np.diff(noise, prepend=0.0)
    hihat = hp_noise * hat_env * 0.14

    # 4. Driving D-minor Heroic Bassline (1 bar = 4 beats: D2 -> Bb1 -> C2 -> A1)
    bar_idx = (beat_idx // 4) % 4
    roots = np.array([73.42, 58.27, 65.41, 55.00])
    f0 = roots[bar_idx]
    bass_step = (t / (beat_dur / 2.0)) % 1.0
    bass_env = np.exp(-bass_step * 4.5) * (t >= 1.8) * (t < 29.6)
    # Warm sawtooth via 4 harmonics
    phase_b = np.cumsum(2.0 * np.pi * f0 / sr)
    bass_wave = (
        np.sin(phase_b) * 0.65
        + np.sin(2 * phase_b) * 0.25
        + np.sin(3 * phase_b) * 0.12
    )
    bass = bass_wave * bass_env * 0.34

    # 5. Shimmering Heroic Synth Pad Chords
    pad = np.zeros(n, dtype=np.float64)
    chord_freqs = [
        (293.66, 349.23, 440.00),  # Dm
        (233.08, 293.66, 349.23),  # Bb
        (261.63, 329.63, 392.00),  # C
        (220.00, 277.18, 329.63),  # A
    ]
    for ci, (f1, f2, f3) in enumerate(chord_freqs):
        m = bar_idx == ci
        pad += m * (
            np.sin(2.0 * np.pi * f1 * t)
            + np.sin(2.0 * np.pi * f2 * t)
            + np.sin(2.0 * np.pi * f3 * t)
        ) * 0.085
    pad *= np.clip(t / 1.5, 0.0, 1.0) * np.clip((30.0 - t) / 1.2, 0.0, 1.0)

    # 6. Scene Cut Risers & Sub-Boom Impacts
    cuts = [4.2, 9.8, 15.8, 21.0, 26.2]
    fx = np.zeros(n, dtype=np.float64)
    for c in cuts:
        # Reverse whoosh before cut
        w_mask = (t >= c - 0.55) & (t < c)
        wp = (t[w_mask] - (c - 0.55)) / 0.55
        fx[w_mask] += noise[w_mask] * (wp ** 2.2) * 0.22
        # Sub-drop impact right on cut
        i_mask = (t >= c) & (t < c + 0.65)
        it = t[i_mask] - c
        fx[i_mask] += np.sin(2.0 * np.pi * (82.0 * np.exp(-it * 6.0) + 32.0) * it) * np.exp(-it * 6.5) * 0.55

    # 7. Rifle bursts in Scene 3 (10.8s .. 15.4s) & Tank Cannon in Scene 4 (16.7s, 18.0s)
    sfx = np.zeros(n, dtype=np.float64)
    shot_times = [10.6 + k * 0.28 for k in range(16)]
    for st in shot_times:
        sm = (t >= st) & (t < st + 0.14)
        st_rel = t[sm] - st
        sfx[sm] += (noise[sm] * 0.45 + np.sin(2 * np.pi * 160 * st_rel) * 0.35) * np.exp(-st_rel * 38.0) * 0.48
    for bt in [16.75, 18.0]:
        bm = (t >= bt) & (t < bt + 0.9)
        bt_rel = t[bm] - bt
        sfx[bm] += (
            np.sin(2 * np.pi * (75 * np.exp(-bt_rel * 5.0) + 28) * bt_rel) * 0.7
            + noise[bm] * 0.35
        ) * np.exp(-bt_rel * 4.5) * 0.72

    mix = kick + snare + hihat + bass + pad + fx + sfx
    # Gentle fade in/out & soft limiter
    mix *= np.clip(t / 0.35, 0.0, 1.0) * np.clip((30.0 - t) / 0.7, 0.0, 1.0)
    left = np.tanh((mix + pad * 0.25) * 0.92)
    right = np.tanh((mix - pad * 0.25) * 0.92)
    stereo = np.stack([left, right], axis=1)
    pcm = np.clip(stereo * 31500.0, -32767, 32767).astype(np.int16)

    with wave.open(out_wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def draw_centered_text(draw, xy, text, font, fill, shadow_offset=4):
    x, y = xy
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = x - tw // 2
    ty = y - th // 2
    draw.text((tx + shadow_offset, ty + shadow_offset), text, font=font, fill=(6, 10, 18, 215))
    draw.text((tx, ty), text, font=font, fill=fill)
    return tw, th


def draw_pill(draw, cx, cy, text, font, bg_rgba, border_rgba, text_rgba):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    px, py = 26, 12
    x0 = cx - tw // 2 - px
    y0 = cy - th // 2 - py
    x1 = cx + tw // 2 + px
    y1 = cy + th // 2 + py
    draw.rounded_rectangle([x0, y0, x1, y1], radius=999, fill=bg_rgba, outline=border_rgba, width=2)
    draw.text((cx - tw // 2, cy - th // 2 - 2), text, font=font, fill=text_rgba)


def create_vignette_mask():
    # Precompute dark letterbox + bottom gradient mask once for super fast compositing
    overlay = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    bar_h = 64
    draw.rectangle([0, 0, WIDTH, bar_h], fill=(5, 9, 16, 230))
    draw.rectangle([0, HEIGHT - bar_h, WIDTH, HEIGHT], fill=(5, 9, 16, 230))
    # Subtle lower gradient for caption legibility
    for i in range(180):
        alpha = int((i / 180.0) ** 1.6 * 155)
        y = HEIGHT - bar_h - 180 + i
        draw.line([(0, y), (WIDTH, y)], fill=(5, 9, 16, alpha))
    return overlay


def apply_scene_graphics(img_rgba, t, vig_overlay):
    img_rgba = Image.alpha_composite(img_rgba, vig_overlay)
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    # Top-left live game bug
    draw.rounded_rectangle([40, 82, 226, 124], radius=10, fill=(10, 16, 26, 180), outline=(74, 222, 128, 170), width=2)
    draw.text((60, 89), "WILDLAND", font=FONT_BUG, fill=(248, 250, 252, 245))

    # Top-right subtle LIVE 3D GAMEPLAY badge before final endcard
    if t < 26.2:
        draw.rounded_rectangle([WIDTH - 280, 82, WIDTH - 40, 124], radius=10, fill=(10, 16, 26, 170), outline=(56, 189, 248, 150), width=2)
        draw.text((WIDTH - 258, 90), "3D WEB GAMEPLAY", font=FONT_BADGE, fill=(186, 230, 253, 240))

    # Scene caption specs: (start, end, kicker, title, pill, accent_rgb)
    scenes = [
        (0.4, 4.05, "STRANDED ON AN OCEAN ISLAND", "WILDLAND", "FARM  •  BUILD  •  SURVIVE", (74, 222, 128)),
        (4.35, 9.65, "BUILD YOUR FARM EMPIRE", "PLOW · GROW · EXPAND", "TRACTOR IMPLEMENTS  •  SAND COLLECTOR", (250, 204, 21)),
        (9.95, 15.65, "SURVIVE THE NIGHT HORDE", "FIGHT BACK TOGETHER", "M416 RIFLE  •  BLAST & ARCHER ZOMBIES", (248, 113, 113)),
        (15.95, 20.85, "UNLOCK HEAVY VEHICLES", "TANKS & OFF-ROAD BUGGY", "120MM CANNON  •  HIGH-SPEED ACTION", (251, 146, 60)),
        (21.15, 26.05, "PLAY SOLO OR ONLINE", "CO-OP & PVP MULTIPLAYER", "ROOM CODES  •  PC + ANDROID TOUCH", (56, 189, 248)),
    ]

    for st, en, kicker, title, pill, acc in scenes:
        if st <= t <= en:
            in_p = ease_out_cubic((t - st) / 0.35)
            out_p = ease_out_cubic((en - t) / 0.30) if t > en - 0.30 else 1.0
            a = int(255 * min(in_p, out_p))
            y_slide = int((1.0 - in_p) * 32)
            cy = HEIGHT - 190 + y_slide

            draw_centered_text(draw, (WIDTH // 2, cy - 66), kicker, FONT_KICKER, (*acc, a), shadow_offset=3)
            draw_centered_text(draw, (WIDTH // 2, cy - 12), title, FONT_TITLE, (255, 255, 255, a), shadow_offset=5)
            draw_pill(
                draw,
                WIDTH // 2,
                cy + 58,
                pill,
                FONT_BADGE,
                (12, 18, 28, int(a * 0.86)),
                (*acc, int(a * 0.9)),
                (241, 245, 249, a),
            )

    # Final Branded End Card (26.2s - 30.0s)
    if t >= 26.2:
        ep = ease_out_cubic((t - 26.2) / 0.55)
        bg_alpha = int(175 * ep)
        draw.rectangle([0, 0, WIDTH, HEIGHT], fill=(6, 11, 20, bg_alpha))

        a = int(255 * ep)
        pulse = 1.0 + 0.03 * math.sin((t - 26.2) * 5.0)
        cx, cy = WIDTH // 2, HEIGHT // 2 - 40
        draw_centered_text(draw, (cx, cy - 140), "FARM  ·  BUILD  ·  SURVIVE  ·  MULTIPLAYER", FONT_KICKER, (134, 239, 172, a), shadow_offset=3)
        draw_centered_text(draw, (cx, cy - 35), "WILDLAND", FONT_HERO, (255, 255, 255, a), shadow_offset=7)

        # Accent divider bar
        bar_w = int(340 * ep)
        draw.rounded_rectangle([cx - bar_w, cy + 48, cx + bar_w, cy + 54], radius=3, fill=(74, 222, 128, a))

        # 4 Feature pills row
        badges = ["TRACTOR FARMING", "ZOMBIE SURVIVAL", "CO-OP & PVP ROOMS", "PC & MOBILE UI"]
        bx_start = cx - 495
        for i, b_txt in enumerate(badges):
            draw_pill(
                draw,
                bx_start + i * 330,
                cy + 115,
                b_txt,
                FONT_BADGE,
                (15, 23, 42, int(a * 0.92)),
                (56, 189, 248, int(a * 0.8)),
                (226, 232, 240, a),
            )

        # Green CTA Button
        bw = int(265 * pulse)
        bh = int(38 * pulse)
        draw.rounded_rectangle(
            [cx - bw, cy + 185, cx + bw, cy + 185 + bh * 2],
            radius=18,
            fill=(22, 163, 74, a),
            outline=(134, 239, 172, a),
            width=3,
        )
        draw_centered_text(draw, (cx, cy + 185 + bh - 2), "PLAY FREE IN BROWSER", FONT_SUB, (255, 255, 255, a), shadow_offset=2)

    # White camera-flash punch right at scene cuts
    for cut in [4.2, 9.8, 15.8, 21.0]:
        dt_cut = abs(t - cut)
        if dt_cut < 0.12:
            fa = int((1.0 - dt_cut / 0.12) * 95)
            draw.rectangle([0, 0, WIDTH, HEIGHT], fill=(255, 255, 255, fa))

    return Image.alpha_composite(img_rgba, layer)


def main():
    frame_paths = sorted(glob.glob(os.path.join(FRAMES_DIR, "f_*.jpg")))
    if len(frame_paths) < TOTAL_FRAMES:
        raise RuntimeError(f"Expected {TOTAL_FRAMES} captured frames, found {len(frame_paths)}")

    print("Synthesizing 30s action trailer soundtrack...")
    synthesize_soundtrack(AUDIO_PATH)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{WIDTH}x{HEIGHT}",
        "-r", str(FPS),
        "-i", "-",
        "-i", AUDIO_PATH,
        "-c:v", "libx264",
        "-profile:v", "high",
        "-level", "4.1",
        "-pix_fmt", "yuv420p",
        "-crf", "18",
        "-preset", "medium",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        "-movflags", "+faststart",
        OUTPUT_MP4,
    ]

    print(f"Encoding 1920x1080 H.264 MP4 via FFmpeg -> {OUTPUT_MP4}")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    vig = create_vignette_mask()

    try:
        for i, fp in enumerate(frame_paths[:TOTAL_FRAMES]):
            t = i / FPS
            im = Image.open(fp).convert("RGBA")
            if im.size != (WIDTH, HEIGHT):
                im = im.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
            out = apply_scene_graphics(im, t, vig).convert("RGB")
            proc.stdin.write(out.tobytes())
            if (i + 1) % 150 == 0:
                print(f"Encoded {i + 1}/{TOTAL_FRAMES} frames...")
        proc.stdin.close()
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg exited with code {ret}")
    finally:
        if proc.poll() is None:
            proc.kill()

    size_mb = os.path.getsize(OUTPUT_MP4) / (1024 * 1024)
    print(f"DONE! Trailer created at {OUTPUT_MP4} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
