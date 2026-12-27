// Motor de dibujo del video de trivia (portada azul + pergamino con brasas).
// Es la versión en JavaScript de motor/render_trivia.py: dibuja cada cuadro en un canvas de 1080x1920.

export const W = 1080, H = 1920, FPS = 30;
const CX = W / 2;

// ---------- temas de color ----------
// Mismo formato, distintos colores. Cada página elige el suyo (ver js/app.js).
export const TEMAS = {
  clasica: {
    encabezado: "TRIVIA DE",
    gold: [242, 202, 112], ink: [58, 34, 16], seal: [138, 28, 24], cream: [248, 236, 210], green: [40, 140, 68],
    glow: [255, 150, 40], textoBorde: [80, 45, 10], brasaHalo: [255, 110, 25], brasa: [255, 205, 110],
    muroBase: [16, 11, 9], ladrillo: [6, 0, -6], sombra: [8, 5, 4], vineta: [6, 4, 3], fuego: [255, 110, 30],
    papel: [232, 213, 170], manchas: [150, 105, 55], papelBorde: [120, 72, 30],
    rolloOscuro: [92, 60, 30], rolloClaro: [226, 200, 150], tapa: [70, 40, 18], tapaBorde: [40, 22, 10], tapaBrillo: [140, 95, 50],
    selloAro: [100, 18, 15], pista: [120, 80, 40], progreso: [200, 150, 50],
    letraHalo: [255, 210, 120], letraFondo: [246, 232, 198], letraApagada: [240, 225, 190],
    marco: [90, 55, 25], marcoFilo: [214, 170, 90],
    portadaArriba: [10, 20, 48], portadaAbajo: [20, 36, 78], portadaLuz: [40, 70, 140], franja: [6, 12, 30], rayo: [255, 150, 40], subGlow: [20, 40, 90],
  },
  serie: {
    encabezado: "TRIVIA DE LA SERIE",
    gold: [222, 232, 228], ink: [18, 40, 34], seal: [16, 84, 62], cream: [242, 247, 243], green: [24, 138, 84],
    glow: [40, 190, 130], textoBorde: [8, 44, 34], brasaHalo: [40, 200, 135], brasa: [205, 245, 225],
    muroBase: [8, 13, 13], ladrillo: [-6, 0, 0], sombra: [3, 7, 7], vineta: [2, 5, 5], fuego: [22, 165, 110],
    papel: [221, 226, 216], manchas: [112, 136, 122], papelBorde: [52, 88, 74],
    rolloOscuro: [62, 78, 76], rolloClaro: [226, 234, 231], tapa: [22, 56, 46], tapaBorde: [8, 28, 22], tapaBrillo: [120, 160, 145],
    selloAro: [8, 58, 42], pista: [90, 115, 105], progreso: [60, 170, 120],
    letraHalo: [150, 215, 185], letraFondo: [240, 245, 240], letraApagada: [222, 230, 224],
    marco: [28, 62, 52], marcoFilo: [190, 208, 202],
    portadaArriba: [5, 22, 22], portadaAbajo: [10, 52, 44], portadaLuz: [30, 120, 90], franja: [2, 16, 14], rayo: [95, 225, 165], subGlow: [6, 50, 38],
  },
};
let TH, GOLD, INK, SEAL, CREAM, GREEN;
function usarTema(nombre) {
  TH = TEMAS[nombre] || TEMAS.clasica;
  ({ gold: GOLD, ink: INK, seal: SEAL, cream: CREAM, green: GREEN } = TH);
}
usarTema("clasica");

const PW = 830, PX0 = (W - PW) / 2, PAPER_TOP = 330, PH = 1300;
const ROLL_H = 64, ROLL_EXTRA = 24, LCX = PW / 2;
const LABEL_Y = 72, SEAL_C = [LCX, 200], SEAL_R = 76, QUESTION_Y = 325;
const OPT_Y0 = 735, OPT_STEP = 140;
const IMG_BOX = [55, 45, PW - 55, 650];

export const T = { PORTADA_FADE: 0.5, UNROLL: 0.55, OPT_DELAY: 0.15, OPT_GAP: 0.32, OPT_ANIM: 0.25, ROLLUP: 0.4, OUTRO: 3.0 };
export const NIVELES = { principiante: 5, intermedio: 4, avanzado: 3 };

export const FONT = {
  titulo: (s) => `700 ${s}px TGGaramond`,
  texto: (s) => `700 ${s}px TGGaramond`,
  opciones: (s) => `italic 600 ${s}px TGGaramondItalic`,
};

export async function loadFonts(base = "/assets/fonts/") {
  const faces = [
    new FontFace("TGGaramond", `url(${base}garamond-bold.woff2)`, { weight: "700" }),
    new FontFace("TGGaramondItalic", `url(${base}garamond-italic.woff2)`, { weight: "600", style: "italic" }),
  ];
  for (const f of faces) document.fonts.add(await f.load());
}

// ---------- utilidades ----------

const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (r, a, b) => a + (b - a) * r();
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

function canvas(w, h) {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  return [c, c.getContext("2d")];
}

function rrectPath(ctx, x0, y0, x1, y1, r) {
  ctx.beginPath();
  ctx.roundRect(x0, y0, x1 - x0, y1 - y0, r);
}
/** Rectángulo redondeado estilo PIL: el borde se dibuja hacia adentro. */
function rrect(ctx, x0, y0, x1, y1, r, fill, outline, width = 1) {
  if (fill) { rrectPath(ctx, x0, y0, x1, y1, r); ctx.fillStyle = fill; ctx.fill(); }
  if (outline) {
    const h = width / 2;
    rrectPath(ctx, x0 + h, y0 + h, x1 - h, y1 - h, Math.max(0, r - h));
    ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.stroke();
  }
}
function ellipse(ctx, x0, y0, x1, y1, fill, outline, width = 1) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  if (fill) { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
  if (outline) {
    ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(0, rx - width / 2), Math.max(0, ry - width / 2), 0, 0, Math.PI * 2);
    ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.stroke();
  }
}
/** Brillo radial como Image.radial_gradient de PIL (llega a cero al 78% del radio). */
function radialGlow(ctx, cx, cy, r, color, strength) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.784);
  g.addColorStop(0, rgba(color, Math.min(1, strength)));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
}
function text(ctx, x, y, s, font, fill, align = "center", strokeW = 0) {
  ctx.font = font; ctx.textAlign = align; ctx.textBaseline = "middle";
  if (strokeW) { ctx.lineWidth = strokeW * 2; ctx.strokeStyle = fill; ctx.lineJoin = "round"; ctx.strokeText(s, x, y); }
  ctx.fillStyle = fill; ctx.fillText(s, x, y);
}
function measure(ctx, s, font) { ctx.font = font; return ctx.measureText(s).width; }
function wrap(ctx, s, font, maxW) {
  ctx.font = font;
  const lines = []; let cur = "";
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width <= maxW) cur = t;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
// El texto con brillo se arma completo en una capa aparte y recién después se le aplica la transparencia
// (como en el motor de Python); si no, las pasadas semitransparentes se suman y el texto aparece de golpe.
const _glowLayer = new OffscreenCanvas(W, 400);
const _gl = _glowLayer.getContext("2d");
function glowText(ctx, x, y, s, font, fill, { glow = TH.glow, radius = 14, alpha = 1 } = {}) {
  if (alpha <= 0) return;
  const pad = radius * 3 + 10;
  _gl.font = font;
  const m = _gl.measureText(s);
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2 * pad;
  if (_glowLayer.height < h) _glowLayer.height = h;
  const ly = h / 2;
  _gl.clearRect(0, 0, W, h);
  _gl.font = font; _gl.textAlign = "center"; _gl.textBaseline = "middle";
  _gl.shadowColor = rgba(glow); _gl.shadowBlur = radius * 2; _gl.shadowOffsetY = 0;
  // la sombra se dibuja desplazada para que solo quede el brillo, sin el texto nítido
  _gl.shadowOffsetX = W * 2; _gl.fillStyle = rgba(glow);
  _gl.fillText(s, x - W * 2, ly);
  _gl.shadowBlur = 0; _gl.shadowOffsetX = 0; _gl.shadowColor = "transparent";
  _gl.lineWidth = 4; _gl.lineJoin = "round"; _gl.strokeStyle = rgba(TH.textoBorde); _gl.strokeText(s, x, ly);
  _gl.fillStyle = rgba(fill); _gl.fillText(s, x, ly);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(_glowLayer, 0, 0, W, h, 0, y - ly, W, h);
  ctx.restore();
}
/** Recorta y escala la imagen para llenar w x h (como ImageOps.fit). */
function drawCover(ctx, img, x, y, w, h) {
  const iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
function frameIndex(durs, t) {
  if (durs.length === 1) return 0;
  const total = durs.reduce((a, b) => a + b, 0);
  t %= total;
  for (let k = 0; k < durs.length; k++) { if (t < durs[k]) return k; t -= durs[k]; }
  return durs.length - 1;
}

// ---------- brasas ----------

const EMBERS = (() => {
  const r = mulberry32(11);
  return Array.from({ length: 85 }, () => ({
    x: uni(r, -40, W + 40), off: uni(r, 0, H + 300), spd: uni(r, 70, 190), amp: uni(r, 15, 60),
    f: uni(r, 0.6, 1.8), ph: uni(r, 0, 6.28), r: uni(r, 1.6, 4.2), fl: uni(r, 4, 11),
  }));
})();

function drawEmbers(ctx, t) {
  for (const e of EMBERS) {
    const y = H + 100 - ((t * e.spd + e.off) % (H + 300));
    const x = e.x + Math.sin(t * e.f + e.ph) * e.amp;
    const life = clamp01(y / H) ** 0.7;
    const a = life * (0.55 + 0.45 * Math.sin(t * e.fl + e.ph));
    if (a <= 0.03) continue;
    ctx.beginPath(); ctx.arc(x, y, e.r * 3.2, 0, Math.PI * 2); ctx.fillStyle = rgba(TH.brasaHalo, (55 * a) / 255); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, e.r, 0, Math.PI * 2); ctx.fillStyle = rgba(TH.brasa, (235 * a) / 255); ctx.fill();
  }
}

// ---------- fondo de piedra con fuego y título ----------

function makeBackgrounds(titulo) {
  const r = mulberry32(3);
  const [bricks, b] = canvas(W, H);
  b.fillStyle = rgba(TH.muroBase); b.fillRect(0, 0, W, H);
  const bh = 88, bw = 196;
  for (let row = 0, y = -20; y < H; row++, y += bh) {
    const off = row % 2 ? 0 : -bw / 2;
    for (let x = off - bw; x < W + bw; x += bw) {
      const tone = 30 + Math.floor(r() * 17);
      rrect(b, x + 4, y + 4, x + bw - 4, y + bh - 4, 10, rgba(TH.ladrillo.map((d) => tone + d)));
    }
  }
  const [base, g] = canvas(W, H);
  g.filter = "blur(1.5px)"; g.drawImage(bricks, 0, 0); g.filter = "none";
  for (let y = 0; y < H; y++) { g.fillStyle = rgba(TH.sombra, (150 * (1 - y / H) ** 1.5) / 255); g.fillRect(0, y, W, 1); }
  // viñeta
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    const dy = (y - H / 2) / H;
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / W;
      const a = 0.8 * (1 - Math.max(0, 1 - 1.275 * Math.hypot(dx, dy)));
      const i = (y * W + x) * 4;
      d[i] = d[i] * (1 - a) + TH.vineta[0] * a; d[i + 1] = d[i + 1] * (1 - a) + TH.vineta[1] * a; d[i + 2] = d[i + 2] * (1 - a) + TH.vineta[2] * a;
    }
  }
  g.putImageData(img, 0, 0);
  const withFire = (k) => {
    const [c, x] = canvas(W, H);
    x.drawImage(base, 0, 0);
    for (const [cx, cy, rr, s] of [[-80, 1780, 1100, 0.55], [1150, 1850, 900, 0.35], [CX, 2050, 900, 0.3]]) radialGlow(x, cx, cy, rr, TH.fuego, s * k);
    glowText(x, CX, 108, TH.encabezado, FONT.titulo(54), GOLD, { radius: 10 });
    let size = 118;
    while (size > 60 && measure(x, titulo, FONT.titulo(size)) > 880) size -= 4;
    glowText(x, CX, 205, titulo, FONT.titulo(size), GOLD, { radius: 16 });
    return c;
  };
  return [withFire(0.7), withFire(1.15)];
}

// ---------- pergamino ----------

function noiseCanvas(w, h, sigma, lo, span, seed) {
  const r = mulberry32(seed);
  const [c, x] = canvas(w, h);
  const img = x.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.max(0, Math.min(255, 128 + gauss(r) * sigma));
    const f = lo + (v / 255) * span;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = f; d[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

function makePaper() {
  const r = mulberry32(5);
  const [p, x] = canvas(PW, PH);
  x.fillStyle = rgba(TH.papel); x.fillRect(0, 0, PW, PH);
  x.globalCompositeOperation = "multiply";
  x.imageSmoothingQuality = "high";
  x.drawImage(noiseCanvas(Math.ceil(PW / 9), Math.ceil(PH / 9), 40, 205, 50, 51), 0, 0, PW, PH);
  x.drawImage(noiseCanvas(PW, PH, 18, 230, 25, 52), 0, 0);
  x.globalCompositeOperation = "source-over";
  const [st, s] = canvas(PW, PH);
  for (let k = 0; k < 16; k++) {
    const cx = uni(r, 0, PW), cy = uni(r, 0, PH), rr = uni(r, 40, 150), a = (25 + Math.floor(r() * 36)) / 255;
    s.beginPath(); s.ellipse(cx, cy, rr, rr * 0.7, 0, 0, Math.PI * 2); s.fillStyle = rgba(TH.manchas, a); s.fill();
  }
  x.filter = "blur(30px)"; x.drawImage(st, 0, 0); x.filter = "none";
  const pad = 120;
  const [ed, e] = canvas(PW + 2 * pad, PH + 2 * pad);
  e.fillStyle = rgba(TH.papelBorde, 0.85); e.fillRect(0, 0, PW + 2 * pad, PH + 2 * pad);
  e.clearRect(pad + 46, pad + 20, PW - 92, PH - 40);
  x.filter = "blur(34px)"; x.drawImage(ed, -pad, -pad); x.filter = "none";
  // bordes irregulares
  x.globalCompositeOperation = "destination-in";
  x.beginPath();
  for (let y = 0; y <= PH; y += 18) x.lineTo(uni(r, 0, 12), y);
  for (let y = PH; y >= 0; y -= 18) x.lineTo(PW - uni(r, 0, 12), y);
  x.closePath(); x.fillStyle = "#000"; x.fill();
  x.globalCompositeOperation = "source-over";
  return p;
}

function makeRoll() {
  const w = PW + 2 * ROLL_EXTRA;
  const [c, x] = canvas(w, ROLL_H);
  for (let y = 0; y < ROLL_H; y++) {
    const k = Math.max(0, Math.cos((y / (ROLL_H - 1) - 0.42) * Math.PI * 0.95));
    const col = TH.rolloOscuro.map((lo, i) => Math.round(lo + (TH.rolloClaro[i] - lo) * k));
    x.fillStyle = rgba(col); x.fillRect(16, y, w - 32, 1);
  }
  for (const x0 of [0, w - 30]) {
    rrect(x, x0, 4, x0 + 30, ROLL_H - 4, 12, rgba(TH.tapa), rgba(TH.tapaBorde), 2);
    rrect(x, x0 + 8, 10, x0 + 14, ROLL_H - 26, 3, rgba(TH.tapaBrillo));
  }
  return c;
}

const SEAL_BLOB = (() => {
  const r = mulberry32(9), [cx, cy] = SEAL_C;
  return Array.from({ length: 28 }, (_, i) => {
    const a = (i * Math.PI * 2) / 28, rr = SEAL_R + uni(r, -4, 6);
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  });
})();

function drawSealTimer(x, remaining, total) {
  const [cx, cy] = SEAL_C, rr = SEAL_R;
  x.beginPath(); SEAL_BLOB.forEach(([px, py]) => x.lineTo(px, py)); x.closePath(); x.fillStyle = rgba(SEAL); x.fill();
  ellipse(x, cx - rr + 12, cy - rr + 12, cx + rr - 12, cy + rr - 12, null, rgba(TH.selloAro), 4);
  const R = rr + 14 - 4.5;
  x.lineWidth = 9; x.lineCap = "butt";
  x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.strokeStyle = rgba(TH.pista, 110 / 255); x.stroke();
  const frac = clamp01(remaining / total);
  if (frac > 0.001) {
    x.beginPath(); x.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    x.strokeStyle = remaining <= 1 ? "rgb(215,45,30)" : rgba(TH.progreso); x.stroke();
  }
  const n = Math.max(1, Math.ceil(remaining - 1e-6));
  const into = n - remaining;
  const pop = remaining < total - 1e-6 ? 1 + 0.3 * Math.max(0, 1 - into * 5) : 1;
  text(x, cx, cy + 2, String(n), FONT.titulo(Math.round(88 * pop)), rgba(CREAM));
}

function drawCheck(x, cx, cy, s, color, width) {
  x.beginPath(); x.moveTo(cx - 0.9 * s, cy); x.lineTo(cx - 0.25 * s, cy + 0.65 * s); x.lineTo(cx + s, cy - 0.7 * s);
  x.strokeStyle = color; x.lineWidth = width; x.lineJoin = "round"; x.lineCap = "round"; x.stroke();
}

function drawSealDone(x, p) {
  const [cx, cy] = SEAL_C, rr = SEAL_R * (1 + 0.15 * Math.sin(Math.min(1, p * 3) * Math.PI));
  ellipse(x, cx - rr, cy - rr, cx + rr, cy + rr, rgba(GREEN), rgba(CREAM), 5);
  drawCheck(x, cx, cy, rr * 0.42, rgba(CREAM), 11);
}

function drawLabel(x, s) {
  const f = FONT.texto(36);
  text(x, LCX, LABEL_Y, s, f, rgba(INK, 200 / 255));
  const half = measure(x, s, f) / 2;
  for (const sg of [-1, 1]) {
    const x0 = LCX + sg * (half + 22);
    x.beginPath(); x.moveTo(x0, LABEL_Y); x.lineTo(x0 + sg * 120, LABEL_Y); x.strokeStyle = rgba(INK, 120 / 255); x.lineWidth = 2; x.stroke();
    ellipse(x, x0 + sg * 128 - 4, LABEL_Y - 4, x0 + sg * 128 + 4, LABEL_Y + 4, rgba(INK, 140 / 255));
  }
}

const _qCache = new Map();
function drawQuestion(x, s) {
  if (!_qCache.has(s)) {
    let size = 64, lines;
    while (true) { lines = wrap(x, s, FONT.texto(size), PW - 140); if (lines.length <= 4 || size <= 42) break; size -= 4; }
    _qCache.set(s, { size, lines });
  }
  const { size, lines } = _qCache.get(s);
  const lh = size * 1.22;
  let y = QUESTION_Y + lh / 2;
  for (const ln of lines) { text(x, LCX, y, ln, FONT.texto(size), rgba(INK)); y += lh; }
}

const _oCache = new Map();
function drawOption(x, i, s, state = "normal", grow = 0) {
  const y = OPT_Y0 + i * OPT_STEP, bx = 84;
  let ringFill, ringLine, letterC, txtC;
  if (state === "correct") {
    const pad = grow * 10;
    rrect(x, 28 - pad, y - 56 - pad / 2, PW - 28 + pad, y + 56 + pad / 2, 30, rgba(GREEN, 235 / 255), "rgb(25,95,45)", 3);
    [ringFill, ringLine, letterC, txtC] = [rgba(CREAM), rgba(CREAM), rgba(GREEN), rgba(CREAM)];
  } else if (state === "dim") {
    [ringFill, ringLine, letterC, txtC] = [rgba(TH.letraApagada, 60 / 255), rgba(INK, 60 / 255), rgba(INK, 70 / 255), rgba(INK, 80 / 255)];
  } else {
    ellipse(x, bx - 54, y - 54, bx + 54, y + 54, rgba(TH.letraHalo, 60 / 255));
    [ringFill, ringLine, letterC, txtC] = [rgba(TH.letraFondo), rgba(INK), rgba(INK), rgba(INK)];
  }
  ellipse(x, bx - 42, y - 42, bx + 42, y + 42, ringFill, ringLine, 4);
  text(x, bx, y + 2, "ABCD"[i], FONT.texto(50), letterC);
  if (!_oCache.has(s)) {
    let size = 66;
    while (size > 34 && measure(x, s, FONT.opciones(size)) > PW - 300) size -= 2;
    _oCache.set(s, size);
  }
  text(x, bx + 70, y + 2, s, FONT.opciones(_oCache.get(s)), txtC, "left", 1);
  if (state === "correct") drawCheck(x, PW - 84, y, 24, rgba(CREAM), 8);
}

// ---------- el renderizador ----------

export class TriviaRenderer {
  /**
   * opts: { titulo, portadaTitulo, nivel, segundos, segundosRespuesta, portadaSegundos,
   *         portada: {frames, durs} | null, preguntas: [{pregunta, opciones, correcta, img: {frames,durs}|null}] }
   */
  constructor(opts) {
    usarTema(opts.tema);
    this.o = { titulo: "HARRY POTTER", segundosRespuesta: 2.5, portadaSegundos: 3.2, ...opts };
    this.o.segundos = +this.o.segundos || NIVELES[this.o.nivel] || 5;
    this.bgs = makeBackgrounds(this.o.titulo.toUpperCase());
    this.roll = makeRoll();
    this.paper = makePaper();
    [this.page, this.pctx] = canvas(PW, PH);
    [this.tmp, this.tctx] = canvas(W, H);
    this._makeCover();
    this._makeAnswerCards();
    this._buildTimeline();
  }

  _makeCover() {
    const [bg, x] = canvas(W, H);
    for (let y = 0; y < H; y++) { const k = y / H; x.fillStyle = rgba(TH.portadaArriba.map((c, i) => Math.floor(c + (TH.portadaAbajo[i] - c) * k))); x.fillRect(0, y, W, 1); }
    radialGlow(x, CX, 1100, 700, TH.portadaLuz, 0.35);
    this.coverBg = bg;
    const IMG_H = 1060, w = Math.round(W * 1.08), h = Math.round(IMG_H * 1.08);
    this.IMG_H = IMG_H;
    const [mask, m] = canvas(w, h);
    m.fillStyle = "#000"; m.fillRect(0, 0, w, h - 340);
    for (let i = 0; i < 340; i++) { m.fillStyle = `rgba(0,0,0,${(1 - i / 340) ** 1.6})`; m.fillRect(0, h - 340 + i, w, 1); }
    const src = this.o.portada || null;
    this.coverDurs = src ? src.durs : [1];
    this.coverPhotos = (src ? src.frames : [null]).map((img) => {
      const [c, cx] = canvas(w, h);
      if (img) drawCover(cx, img, 0, 0, w, h);
      else {
        cx.fillStyle = "rgb(26,40,80)"; cx.fillRect(0, 0, w, h);
        text(cx, w / 2, h / 2, "IMAGEN DE PORTADA", FONT.texto(64), "rgb(150,170,220)");
      }
      cx.globalCompositeOperation = "destination-in"; cx.drawImage(mask, 0, 0);
      return c;
    });
    const q = (this.o.portadaTitulo || `¿Cuánto sabés de ${this.o.titulo}?`).toUpperCase();
    let size = 88, lines;
    while (true) { lines = wrap(x, q, FONT.titulo(size), 930); if (lines.length <= 2 || size <= 56) break; size -= 4; }
    this.coverText = { size, lines };
    const sub = (this.o.portadaSubtitulo || "").trim();
    let subSize = 52, subLines = [];
    if (sub) while (true) { subLines = wrap(x, sub, FONT.opciones(subSize), 900); if (subLines.length <= 2 || subSize <= 36) break; subSize -= 4; }
    this.coverSub = { size: subSize, lines: subLines };
    this.coverInfo = `${this.o.preguntas.length} PREGUNTAS  ·  ${String(this.o.segundos)} SEGUNDOS`;
  }

  _makeAnswerCards() {
    const [x0, y0, x1, y1] = IMG_BOX, w = x1 - x0, h = y1 - y0;
    for (const q of this.o.preguntas) {
      if (!q.img) { q.cards = null; continue; }
      q.cards = q.img.frames.map((img) => {
        const [c, cx] = canvas(w, h);
        rrectPath(cx, 0, 0, w, h, 18); cx.clip();
        drawCover(cx, img, 0, 0, w, h);
        return c;
      });
      q.cardDurs = q.img.durs;
    }
  }

  coverFrame(ctx, t) {
    const o = this.o;
    ctx.drawImage(this.coverBg, 0, 0);
    const z = 1.08 - 0.06 * clamp01(t / Math.max(o.portadaSegundos, 0.1));
    const pw = Math.round(W * z), ph = Math.round(this.IMG_H * z);
    ctx.drawImage(this.coverPhotos[frameIndex(this.coverDurs, t)], Math.floor((W - pw) / 2), 0, pw, ph);
    drawEmbers(ctx, t + 3);
    const a1 = easeOut(clamp01((t - 0.15) / 0.5));
    const { size, lines } = this.coverText;
    const sub = this.coverSub, subLh = sub.size * 1.15;
    const subBlock = sub.lines.length ? 18 + sub.lines.length * subLh : 0; // espacio que ocupa el subtítulo
    let y = 1150 - (lines.length - 1) * size * 0.55 - subBlock * 0.75 + (1 - a1) * 40;
    for (const ln of lines) { glowText(ctx, CX, y, ln, FONT.titulo(size), GOLD, { radius: 14, alpha: a1 }); y += size * 1.1; }
    if (sub.lines.length) {
      const as = easeOut(clamp01((t - 0.35) / 0.5));
      let sy = y - size * 1.1 + size * 0.55 + 18 + subLh / 2 + (1 - as) * 30;
      for (const ln of sub.lines) {
        glowText(ctx, CX, sy, ln, FONT.opciones(sub.size), CREAM, { radius: 8, alpha: as, glow: TH.subGlow });
        sy += subLh;
      }
    }
    const a2 = easeOut(clamp01((t - 0.5) / 0.5));
    ctx.fillStyle = rgba(TH.franja, (170 * a2) / 255); ctx.fillRect(0, 1300, W, 230);
    // En los videos originales la línea, el nivel y el renglón de info se ven desde el primer cuadro;
    // solo la franja oscura aparece de a poco.
    ctx.beginPath(); ctx.moveTo(CX - 330, 1300); ctx.lineTo(CX + 330, 1300); ctx.strokeStyle = rgba(GOLD); ctx.lineWidth = 2; ctx.stroke();
    text(ctx, CX, 1375, `NIVEL ${o.nivel.toUpperCase()}`, FONT.titulo(66), "#fff");
    const a3 = 1;
    const f = FONT.titulo(42);
    const tw = measure(ctx, this.coverInfo, f);
    const x0 = CX - tw / 2 + 24, bx = x0 - 46;
    ctx.beginPath();
    [[bx + 10, 1438], [bx - 6, 1468], [bx + 5, 1468], [bx - 3, 1492], [bx + 17, 1458], [bx + 6, 1458], [bx + 14, 1438]].forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.closePath(); ctx.fillStyle = rgba(TH.rayo, a3); ctx.fill();
    text(ctx, x0, 1465, this.coverInfo, f, rgba(GOLD, a3), "left");
  }

  _optsIn(q) { return T.OPT_DELAY + q.opciones.length * T.OPT_GAP; }

  _pageBlank() { this.pctx.clearRect(0, 0, PW, PH); this.pctx.drawImage(this.paper, 0, 0); return this.pctx; }

  contentAsk(i, t) {
    const o = this.o, q = o.preguntas[i], x = this._pageBlank();
    drawLabel(x, `PREGUNTA ${i + 1}/${o.preguntas.length}`);
    drawSealTimer(x, o.segundos - Math.max(0, t - this._optsIn(q)), o.segundos);
    drawQuestion(x, q.pregunta);
    q.opciones.forEach((opt, k) => {
      const p = clamp01((t - T.OPT_DELAY - k * T.OPT_GAP) / T.OPT_ANIM);
      if (p >= 1) drawOption(x, k, opt);
      else if (p > 0) {
        const e = easeOut(p);
        x.save(); x.globalAlpha = e; x.translate(-70 * (1 - e), 0); drawOption(x, k, opt); x.restore();
      }
    });
  }

  contentReveal(i, t) {
    const o = this.o, q = o.preguntas[i], x = this._pageBlank();
    const [x0, y0, x1, y1] = IMG_BOX;
    const p = easeOut(clamp01(t / 0.4)), s = 0.88 + 0.12 * p;
    const w = (x1 - x0) * s, h = (y1 - y0) * s, left = LCX - w / 2, top = (y0 + y1) / 2 - h / 2;
    if (q.cards) {
      x.save(); x.globalAlpha = p; x.drawImage(q.cards[frameIndex(q.cardDurs, t)], left, top, w, h); x.restore();
    } else {
      rrect(x, left, top, left + w, top + h, 18, rgba(TH.pista, (40 * p) / 255));
      text(x, LCX, top + h / 2, "IMAGEN", FONT.texto(56), rgba(INK, (160 * p) / 255));
    }
    rrect(x, left, top, left + w, top + h, 18, null, rgba(TH.marco, p), 8);
    rrect(x, left + 10, top + 10, left + w - 10, top + h - 10, 12, null, rgba(TH.marcoFilo, (200 * p) / 255), 2);
    const grow = Math.sin(clamp01(t / 0.35) * Math.PI);
    q.opciones.forEach((opt, k) => drawOption(x, k, opt, k === q.correcta ? "correct" : "dim", grow));
  }

  contentOutro() {
    const x = this._pageBlank(), oy = 120;
    text(x, LCX, 330 + oy, "¿Cuántas", FONT.opciones(120), rgba(SEAL), "center", 1);
    text(x, LCX, 460 + oy, "acertaste?", FONT.opciones(120), rgba(SEAL), "center", 1);
    x.beginPath(); x.moveTo(LCX - 200, 580 + oy); x.lineTo(LCX + 200, 580 + oy); x.strokeStyle = rgba(INK, 130 / 255); x.lineWidth = 2; x.stroke();
    text(x, LCX, 680 + oy, "Dejá tu puntaje", FONT.texto(54), rgba(INK));
    text(x, LCX, 755 + oy, "en los comentarios", FONT.texto(54), rgba(INK));
    text(x, LCX, 920 + oy, "Seguí para más trivias", FONT.opciones(66), rgba(INK), "center", 1);
  }

  compose(ctx, openness, gt, hasPage = true) {
    const [lo, hi] = this.bgs;
    const flick = 0.5 + 0.25 * Math.sin(gt * 7.1) + 0.15 * Math.sin(gt * 13.3 + 1) + 0.1 * Math.sin(gt * 3.7);
    ctx.drawImage(lo, 0, 0);
    ctx.globalAlpha = clamp01(flick); ctx.drawImage(hi, 0, 0); ctx.globalAlpha = 1;
    drawEmbers(ctx, gt);
    const hv = Math.max(1, Math.round(PH * openness));
    ctx.drawImage(hasPage ? this.page : this.paper, 0, 0, PW, hv, PX0, PAPER_TOP, PW, hv);
    const rx = PX0 - ROLL_EXTRA;
    ctx.drawImage(this.roll, rx, PAPER_TOP + hv - ROLL_H / 2);
    ctx.drawImage(this.roll, rx, PAPER_TOP - ROLL_H / 2);
  }

  _buildTimeline() {
    const o = this.o, S = [];
    const pd = o.portadaSegundos;
    S.push({ name: "Portada", dur: pd, draw: (c, t) => this.coverFrame(c, t) });
    S.push({
      name: "Transición", dur: T.PORTADA_FADE, draw: (c, t, gt) => {
        this.coverFrame(c, pd + t);
        this.compose(this.tctx, 0, gt, false);
        c.globalAlpha = easeInOut(t / T.PORTADA_FADE); c.drawImage(this.tmp, 0, 0); c.globalAlpha = 1;
      },
    });
    o.preguntas.forEach((q, i) => {
      S.push({
        name: `Pregunta ${i + 1}`, q: i, dur: T.UNROLL + this._optsIn(q) + o.segundos,
        draw: (c, t, gt) => { this.contentAsk(i, t - T.UNROLL); this.compose(c, easeOut(clamp01(t / T.UNROLL)), gt); },
      });
      S.push({ name: `Respuesta ${i + 1}`, q: i, dur: o.segundosRespuesta, draw: (c, t, gt) => { this.contentReveal(i, t); this.compose(c, 1, gt); } });
      S.push({
        name: "Se cierra", dur: T.ROLLUP,
        draw: (c, t, gt) => { this.contentReveal(i, o.segundosRespuesta); this.compose(c, 1 - easeInOut(t / T.ROLLUP), gt); },
      });
    });
    S.push({ name: "Cierre", dur: T.OUTRO, draw: (c, t, gt) => { this.contentOutro(); this.compose(c, easeOut(clamp01(t / T.UNROLL)), gt); } });

    let f = 0;
    this.events = []; // [segundo, "opcion" | "tick" | "correcto"]
    for (const s of S) {
      s.start = f; s.n = Math.round(s.dur * FPS); f += s.n;
      const t0 = s.start / FPS;
      if (s.name.startsWith("Pregunta")) {
        const q = o.preguntas[s.q];
        q.opciones.forEach((_, k) => this.events.push([t0 + T.UNROLL + T.OPT_DELAY + k * T.OPT_GAP, "opcion"]));
        const tt = t0 + T.UNROLL + this._optsIn(q);
        for (let k = 0; k < Math.ceil(o.segundos); k++) this.events.push([tt + k, "tick"]);
      } else if (s.name.startsWith("Respuesta")) this.events.push([t0, "correcto"]);
    }
    this.scenes = S;
    this.totalFrames = f;
    this.duration = f / FPS;
  }

  /** Dibuja el cuadro número `frame` en ctx (1080x1920). */
  drawFrame(ctx, frame) {
    let s = this.scenes[this.scenes.length - 1];
    for (const sc of this.scenes) if (frame < sc.start + sc.n) { s = sc; break; }
    ctx.globalAlpha = 1;
    s.draw(ctx, (frame - s.start) / FPS, frame / FPS);
  }

  /** Cuadro de la escena `name` en el segundo t de esa escena (para la vista previa). */
  frameAt(name, t) {
    const s = this.scenes.find((x) => x.name === name);
    return s ? s.start + Math.min(s.n - 1, Math.round(t * FPS)) : 0;
  }
}
