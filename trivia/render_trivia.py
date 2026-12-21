"""Renderiza un video de trivia vertical (1080x1920) a partir de un JSON de preguntas.

Uso:
    uv run --with pillow render_trivia.py preguntas.json salida.mp4 [--preview carpeta]

Genera el MP4 (sin audio) y un archivo _tiempos.txt con los momentos clave
para ubicar efectos de sonido en Premiere.
"""
import argparse
import json
import math
import random
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
CX = 510  # centro del contenido, corrido a la izquierda para esquivar los botones de TikTok

FONT_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
FONT_NUM = "C:/Windows/Fonts/impact.ttf"

GOLD = (233, 190, 92)
WHITE = (255, 255, 255)
GREEN = (34, 197, 94)
RED = (239, 68, 68)
DARK = (20, 14, 40)

# Tiempos en segundos
INTRO = 2.2
Q_IN = 0.6      # entrada animada de pregunta y opciones
TIMER = 3.0     # cuenta regresiva
REVEAL = 1.6    # respuesta correcta en verde
TRANS = 0.45    # transición entre escenas
OUTRO = 2.6

OPT_X0, OPT_X1 = 100, 920
OPT_Y0, OPT_H, OPT_GAP = 900, 118, 28
TIMER_C, TIMER_R = (CX, 400), 95

_fonts = {}


def font(path, size):
    key = (path, int(size))
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(path, int(size))
    return _fonts[key]


def ease_out(p):
    return 1 - (1 - p) ** 3


def ease_in_out(p):
    return 4 * p ** 3 if p < 0.5 else 1 - (-2 * p + 2) ** 3 / 2


def clamp01(x):
    return max(0.0, min(1.0, x))


def wrap(draw, text, fnt, max_w):
    lines, cur = [], ""
    for word in text.split():
        test = f"{cur} {word}".strip()
        if draw.textlength(test, font=fnt) <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


# ---------- Fondo ----------

def make_background():
    bg = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(bg)
    top, bottom = (12, 8, 34), (46, 20, 66)
    for y in range(H):
        p = y / (H - 1)
        d.line([(0, y), (W, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * p) for i in range(3)))
    # brillo dorado suave detrás del contenido
    glow = Image.radial_gradient("L").resize((1400, 1400)).point(lambda v: int(max(0, 150 - v) * 0.45))
    gold = Image.new("RGB", glow.size, (120, 80, 30))
    bg.paste(gold, (CX - 700, 300), glow)
    return bg.convert("RGBA")


rng = random.Random(7)
STARS = [(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(1.2, 3.2), rng.uniform(0, 6.28), rng.uniform(8, 28))
         for _ in range(90)]


def background(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img)
    for x, y0, r, ph, spd in STARS:
        y = (y0 - t * spd) % H
        a = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(ph + t * 2.2))
        c = (int(255 * a), int(235 * a), int(180 * a))
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return img


# ---------- Elementos ----------

def draw_header(d, idx, total):
    f = font(FONT_BOLD, 40)
    title = "TRIVIA  ·  HARRY POTTER"
    d.text((CX, 130), title, font=f, fill=GOLD, anchor="mm")
    seg_w, gap = 64, 10
    total_w = total * seg_w + (total - 1) * gap
    x = CX - total_w / 2
    for i in range(total):
        col = GOLD + (255,) if i < idx else ((255, 255, 255, 255) if i == idx else (255, 255, 255, 50))
        d.rounded_rectangle([x, 196, x + seg_w, 208], radius=6, fill=col)
        x += seg_w + gap
    d.text((CX, 245), f"PREGUNTA {idx + 1}/{total}", font=font(FONT_BOLD, 34), fill=(255, 255, 255, 170), anchor="mm")


def draw_question(d, text, alpha=255, dy=0):
    f = font(FONT_BOLD, 62)
    lines = wrap(d, text, f, OPT_X1 - OPT_X0 - 80)
    line_h = 78
    h = len(lines) * line_h + 70
    y0 = 560 + dy
    d.rounded_rectangle([OPT_X0, y0, OPT_X1, y0 + h], radius=34,
                        fill=(255, 255, 255, int(24 * alpha / 255)), outline=GOLD + (int(150 * alpha / 255),), width=3)
    y = y0 + 35 + line_h / 2
    for ln in lines:
        d.text((CX, y), ln, font=f, fill=(255, 255, 255, alpha), anchor="mm")
        y += line_h


def opt_y(i):
    return OPT_Y0 + i * (OPT_H + OPT_GAP)


def draw_option(d, i, text, state="normal", alpha=255, dx=0, grow=0.0):
    letters = "ABCD"
    y0 = opt_y(i)
    x0, x1 = OPT_X0 + dx - grow * 12, OPT_X1 + dx + grow * 12
    y0g, y1g = y0 - grow * 6, y0 + OPT_H + grow * 6
    a = alpha / 255
    if state == "correct":
        fill, outline, txt = GREEN + (255,), WHITE + (255,), WHITE + (255,)
        bub, bub_txt = WHITE + (255,), GREEN + (255,)
    elif state == "dim":
        fill, outline, txt = (255, 255, 255, 10), (255, 255, 255, 30), (255, 255, 255, 90)
        bub, bub_txt = (233, 190, 92, 70), DARK + (160,)
    else:
        fill, outline = (255, 255, 255, int(28 * a)), (255, 255, 255, int(70 * a))
        txt, bub, bub_txt = (255, 255, 255, alpha), GOLD + (alpha,), DARK + (alpha,)
    d.rounded_rectangle([x0, y0g, x1, y1g], radius=30, fill=fill, outline=outline, width=3)
    bx, by = x0 + 64, (y0g + y1g) / 2
    d.ellipse([bx - 36, by - 36, bx + 36, by + 36], fill=bub)
    d.text((bx, by + 1), letters[i], font=font(FONT_BOLD, 40), fill=bub_txt, anchor="mm")
    size = 46
    while size > 30 and d.textlength(text, font=font(FONT_BOLD, size)) > (x1 - x0) - 220:
        size -= 2
    d.text((x0 + 124, by), text, font=font(FONT_BOLD, size), fill=txt, anchor="lm")
    if state == "correct":
        cx, cy = x1 - 62, by
        d.line([(cx - 22, cy), (cx - 6, cy + 17), (cx + 24, cy - 18)], fill=WHITE + (255,), width=9, joint="curve")


def draw_timer(d, remaining, total, alpha=255):
    cx, cy = TIMER_C
    r = TIMER_R
    box = [cx - r, cy - r, cx + r, cy + r]
    d.ellipse([cx - r + 8, cy - r + 8, cx + r - 8, cy + r - 8], fill=(10, 6, 26, int(160 * alpha / 255)))
    d.arc(box, 0, 360, fill=(255, 255, 255, int(45 * alpha / 255)), width=16)
    frac = clamp01(remaining / total)
    col = RED if remaining <= 1.0 else GOLD
    if frac > 0.001:
        d.arc(box, -90, -90 + 360 * frac, fill=col + (alpha,), width=16)
    n = max(1, math.ceil(remaining - 1e-6))
    into = n - remaining  # 0 justo al cambiar de número
    pop = 1 + 0.35 * max(0.0, 1 - into * 5)
    d.text((cx, cy + 4), str(n), font=font(FONT_NUM, 104 * pop), fill=(col if remaining <= 1.0 else WHITE) + (alpha,), anchor="mm")


def draw_timer_done(d, p):
    cx, cy = TIMER_C
    r = TIMER_R * (1 + 0.15 * math.sin(min(1, p * 3) * math.pi))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN + (255,))
    d.line([(cx - 36, cy + 2), (cx - 10, cy + 30), (cx + 40, cy - 28)], fill=WHITE + (255,), width=14, joint="curve")


def draw_bolt(d, cx, cy, s, alpha=255):
    pts = [(0, -1), (0.45, -1), (0.1, -0.15), (0.5, -0.15), (-0.25, 1), (0.02, 0.08), (-0.4, 0.08)]
    d.polygon([(cx + x * s, cy + y * s) for x, y in pts], fill=GOLD + (alpha,))


# ---------- Escenas ----------

def scene_intro(bg, data, t, gt):
    img = background(bg, gt)
    ui = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ui)
    p1, p2, p3 = (ease_out(clamp01((t - o) / 0.5)) for o in (0.0, 0.2, 0.5))
    draw_bolt(d, CX, 560 - 30 * (1 - p1), 120, int(255 * p1))
    d.text((CX, 780 + 40 * (1 - p1)), "¿CUÁNTO SABÉS DE", font=font(FONT_BOLD, 66), fill=(255, 255, 255, int(255 * p1)), anchor="mm")
    d.text((CX, 890 + 40 * (1 - p2)), data["titulo"] + "?", font=font(FONT_NUM, 128), fill=GOLD + (int(255 * p2),), anchor="mm")
    d.text((CX, 1040), f"{len(data['preguntas'])} preguntas  ·  {int(TIMER)} segundos cada una",
           font=font(FONT_BOLD, 42), fill=(255, 255, 255, int(200 * p3)), anchor="mm")
    img.alpha_composite(ui)
    return img


def scene_ask(bg, data, i, t, gt):
    q = data["preguntas"][i]
    img = background(bg, gt)
    ui = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ui)
    draw_header(d, i, len(data["preguntas"]))
    pq = ease_out(clamp01(t / 0.35))
    draw_question(d, q["pregunta"], int(255 * pq), int(40 * (1 - pq)))
    for k, opt in enumerate(q["opciones"]):
        po = ease_out(clamp01((t - 0.12 - k * 0.07) / 0.35))
        draw_option(d, k, opt, alpha=int(255 * po), dx=int(-120 * (1 - po)))
    remaining = TIMER - max(0.0, t - Q_IN)
    draw_timer(d, remaining, TIMER, int(255 * pq))
    img.alpha_composite(ui)
    return img


def scene_reveal(bg, data, i, t, gt):
    q = data["preguntas"][i]
    img = background(bg, gt)
    ui = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ui)
    draw_header(d, i, len(data["preguntas"]))
    draw_question(d, q["pregunta"])
    grow = math.sin(clamp01(t / 0.35) * math.pi)
    for k, opt in enumerate(q["opciones"]):
        if k == q["correcta"]:
            draw_option(d, k, opt, "correct", grow=grow)
        else:
            draw_option(d, k, opt, "dim")
    draw_timer_done(d, t / REVEAL)
    img.alpha_composite(ui)
    return img


def scene_outro(bg, data, t, gt):
    img = background(bg, gt)
    ui = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ui)
    p1, p2, p3 = (ease_out(clamp01((t - o) / 0.5)) for o in (0.0, 0.25, 0.55))
    d.text((CX, 760 + 40 * (1 - p1)), "¿CUÁNTAS", font=font(FONT_NUM, 120), fill=GOLD + (int(255 * p1),), anchor="mm")
    d.text((CX, 890 + 40 * (1 - p1)), "ACERTASTE?", font=font(FONT_NUM, 120), fill=GOLD + (int(255 * p1),), anchor="mm")
    d.text((CX, 1040), "Dejá tu puntaje en los comentarios", font=font(FONT_BOLD, 44), fill=(255, 255, 255, int(255 * p2)), anchor="mm")
    d.text((CX, 1120), "Seguí para más trivias", font=font(FONT_BOLD, 40), fill=(255, 255, 255, int(170 * p3)), anchor="mm")
    img.alpha_composite(ui)
    return img


# ---------- Transiciones ----------

def tr_zoom(a, b, p):
    if p < 0.5:
        q = p / 0.5
        s = 1 + 0.35 * q * q
        src, white = a, q * 0.85
    else:
        q = (p - 0.5) / 0.5
        s = 1.25 - 0.25 * ease_out(q)
        src, white = b, (1 - q) * 0.85
    w, h = int(W * s), int(H * s)
    big = src.resize((w, h), Image.BILINEAR)
    frame = big.crop(((w - W) // 2, (h - H) // 2, (w - W) // 2 + W, (h - H) // 2 + H))
    return Image.blend(frame, Image.new("RGBA", (W, H), (255, 245, 220, 255)), white)


def tr_slide_up(a, b, p):
    e = ease_in_out(p)
    out = Image.new("RGBA", (W, H))
    out.paste(a, (0, -int(e * H)))
    out.paste(b, (0, H - int(e * H)))
    return out


def tr_slide_left(a, b, p):
    e = ease_in_out(p)
    out = Image.new("RGBA", (W, H))
    out.paste(a, (-int(e * W), 0))
    out.paste(b, (W - int(e * W), 0))
    return out


def tr_circle(a, b, p):
    e = ease_in_out(p)
    r = e * math.hypot(W, H) * 0.62
    cx, cy = CX, 960
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    out = a.copy()
    out.paste(b, (0, 0), mask)
    d = ImageDraw.Draw(out)
    if 0.02 < e < 0.98:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=GOLD + (255,), width=10)
    return out


TRANSITIONS = [tr_zoom, tr_slide_up, tr_circle, tr_slide_left]


# ---------- Armado ----------

def build_scenes(data):
    scenes = [("Intro", INTRO, lambda bg, t, gt: scene_intro(bg, data, t, gt))]
    for i in range(len(data["preguntas"])):
        # la transición entra con la pregunta ya armada, así el reloj arranca apenas termina
        scenes.append((f"Pregunta {i + 1}", TIMER, lambda bg, t, gt, i=i: scene_ask(bg, data, i, t + Q_IN, gt)))
        scenes.append((f"Respuesta {i + 1}", REVEAL, lambda bg, t, gt, i=i: scene_reveal(bg, data, i, t, gt)))
    scenes.append(("Cierre", OUTRO, lambda bg, t, gt: scene_outro(bg, data, t, gt)))
    return scenes


def fmt(sec):
    m, s = divmod(sec, 60)
    return f"{int(m):02d}:{s:05.2f}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("preguntas")
    ap.add_argument("salida")
    ap.add_argument("--preview", help="carpeta donde guardar fotogramas de muestra")
    args = ap.parse_args()

    data = json.loads(Path(args.preguntas).read_text(encoding="utf-8"))
    out = Path(args.salida)
    out.parent.mkdir(parents=True, exist_ok=True)
    preview = Path(args.preview) if args.preview else None
    if preview:
        preview.mkdir(parents=True, exist_ok=True)

    bg = make_background()
    scenes = build_scenes(data)

    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)],
        stdin=subprocess.PIPE)

    frame_no = 0
    marks = []

    def emit(img, tag=None):
        nonlocal frame_no
        ff.stdin.write(img.convert("RGB").tobytes())
        if preview and tag:
            img.convert("RGB").save(preview / f"{tag}.png")
        frame_no += 1

    tr_i = 0
    for si, (name, dur, fn) in enumerate(scenes):
        n = round(dur * FPS)
        start = frame_no / FPS
        if name.startswith("Pregunta"):
            marks.append((start, f"{name}: aparece la pregunta"))
            for k in range(int(TIMER)):
                marks.append((start + k, f"{name}: tic del reloj ({int(TIMER) - k})"))
        elif name.startswith("Respuesta"):
            marks.append((start, f"{name}: se marca la correcta en verde"))
        else:
            marks.append((start, name))
        for f in range(n):
            t = f / FPS
            tag = None
            if f == n // 2 and (si < 4 or name == "Cierre"):
                tag = f"{si:02d}_{name.replace(' ', '_')}"
            emit(fn(bg, t, frame_no / FPS), tag)
        # transición hacia la próxima escena (no entre pregunta y su respuesta)
        if si + 1 < len(scenes) and not name.startswith("Pregunta"):
            a = fn(bg, (n - 1) / FPS, frame_no / FPS)
            nb = scenes[si + 1]
            b = nb[2](bg, 0.0, frame_no / FPS)
            tr = TRANSITIONS[tr_i % len(TRANSITIONS)]
            tr_i += 1
            tn = round(TRANS * FPS)
            marks.append((frame_no / FPS, f"Transición ({tr.__name__[3:]})"))
            for f in range(tn):
                tag = f"{si:02d}_trans_{tr.__name__[3:]}" if (preview and f == tn // 2 and tr_i <= 4) else None
                emit(tr(a, b, (f + 1) / (tn + 1)), tag)

    ff.stdin.close()
    ff.wait()
    total = frame_no / FPS
    lines = [f"Duración total: {fmt(total)}", ""] + [f"{fmt(t)}  {m}" for t, m in marks]
    out.with_name(out.stem + "_tiempos.txt").write_text("\n".join(lines), encoding="utf-8")
    print(f"Listo: {out} ({fmt(total)}, {frame_no} fotogramas)")


if __name__ == "__main__":
    main()
