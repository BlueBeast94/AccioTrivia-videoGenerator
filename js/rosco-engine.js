// Motor de dibujo del rosco: rueda de letras de la A a la Z, tema naranja. 1080x1920, igual que js/engine.js.
import { W, H, FPS } from "./engine.js";
import { ABECEDARIO, enLetras, relacion } from "./letras.js";

const CX = W / 2, CY = 745, R = 415, RL = 41, RC = 318; // rueda, letra y centro
const CARTA = { x: 80, y: 1235, w: W - 160, h: 330 };
export const TR = { TAPA: 2.4, ENTRA: 0.35, RESPUESTA: 2, CIERRE: 3 };

const C = {
  cielo: ["#2b0d12", "#7a2410", "#d9620f", "#ffb347"], colina: ["#5a1c12", "#3a1010", "#210a0c"],
  crema: "#fff3dc", tinta: "#3a140a", naranja: "#f07a13", fuerte: "#c94f08", oro: "#ffd05c", apagada: "#5b2110", centro: "#2a0c10",
};
const FUENTE = (s) => `700 ${s}px TGGaramond`;
const lim = (x) => Math.max(0, Math.min(1, x));
const sale = (p) => 1 - (1 - lim(p)) ** 3;
const rebote = (p) => { p = lim(p); return 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2; };
const azar = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

function lienzo(w = W, h = H) { const c = new OffscreenCanvas(w, h); return [c, c.getContext("2d")]; }
function disco(x, cx, cy, r, relleno, borde, ancho = 1) {
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2);
  if (relleno) { x.fillStyle = relleno; x.fill(); }
  if (borde) { x.lineWidth = ancho; x.strokeStyle = borde; x.stroke(); }
}
function caja(x, a, b, w, h, r, relleno) { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = relleno; x.fill(); }
function texto(x, s, a, b, tam, color, alinear = "center") { x.font = FUENTE(tam); x.textAlign = alinear; x.textBaseline = "middle"; x.fillStyle = color; x.fillText(s, a, b); }
function renglones(x, s, ancho) {
  const out = []; let r = "";
  for (const p of s.split(/\s+/).filter(Boolean)) { const t = r ? `${r} ${p}` : p; if (!r || x.measureText(t).width <= ancho) r = t; else { out.push(r); r = p; } }
  if (r) out.push(r);
  return out;
}
/** El tamaño más grande con el que el texto entra en el ancho y la cantidad de renglones. */
function ajustar(x, s, ancho, max, tam, min = 30) {
  for (; ; tam -= 2) {
    x.font = FUENTE(tam);
    let l = renglones(x, s, ancho);
    if (tam > min && (l.length > max || l.some((r) => x.measureText(r).width > ancho))) continue;
    for (let a = ancho - 20; a > ancho / 3; a -= 20) { const m = renglones(x, s, a); if (m.length > l.length) break; l = m; } // renglones parejos
    return { l, tam };
  }
}

/** Fondo: atardecer de otoño, colinas y una torre lejana. Se dibuja una sola vez. */
function fondo() {
  const [c, x] = lienzo();
  const g = x.createLinearGradient(0, 0, 0, H);
  C.cielo.forEach((k, i) => g.addColorStop([0, 0.36, 0.7, 0.9][i], k));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const luz = x.createRadialGradient(CX, 1500, 0, CX, 1500, 900);
  luz.addColorStop(0, "rgba(255,214,120,.55)"); luz.addColorStop(1, "rgba(255,170,60,0)");
  x.fillStyle = luz; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { x.globalAlpha = 0.15 + azar(i + 9) * 0.5; disco(x, azar(i) * W, azar(i + 99) * 620, 1 + azar(i + 50) * 2.2, "#ffe2b0"); }
  x.globalAlpha = 1;
  const colina = (base, alto, onda, fase, color) => {
    x.beginPath(); x.moveTo(0, H);
    for (let a = 0; a <= W; a += 12) x.lineTo(a, base - alto * (0.5 + 0.5 * Math.sin(a / onda + fase)));
    x.lineTo(W, H); x.fillStyle = color; x.fill();
  };
  colina(1690, 120, 210, 0.6, C.colina[0]);
  x.fillStyle = C.colina[1]; // casa alta y faro en la colina
  x.save(); x.translate(-20, 188);
  x.fillRect(836, 1470, 74, 230); x.fillRect(910, 1560, 96, 150);
  x.beginPath(); x.moveTo(816, 1474); x.lineTo(873, 1372); x.lineTo(930, 1474); x.moveTo(900, 1564); x.lineTo(958, 1500); x.lineTo(1018, 1564); x.fill();
  x.fillStyle = C.oro; for (const [a, b] of [[862, 1500], [862, 1580], [934, 1600], [968, 1600]]) { x.beginPath(); x.roundRect(a, b, 20, 32, [10, 10, 2, 2]); x.fill(); }
  x.restore();
  colina(1760, 90, 150, 5.2, C.colina[1]);
  const calabaza = (a, b, r) => {
    x.fillStyle = "#4b2a10"; x.fillRect(a - r * 0.1, b - r * 1.05, r * 0.2, r * 0.4);
    for (const [d, k] of [[-0.62, "#b8480a"], [0.62, "#b8480a"], [-0.3, "#d95e0c"], [0.3, "#d95e0c"], [0, "#ef7a17"]]) { x.beginPath(); x.ellipse(a + d * r, b, r * 0.5, r * 0.78, 0, 0, Math.PI * 2); x.fillStyle = k; x.fill(); }
  };
  colina(1850, 60, 260, 4, C.colina[2]);
  calabaza(130, 1790, 62); calabaza(228, 1822, 42); calabaza(948, 1812, 54);
  return c;
}

/** Búho mascota con sombrero en punta. gesto: "piensa" | "feliz". */
function buho(x, cx, cy, e, t, gesto) {
  x.save(); x.translate(cx, cy + Math.sin(t * 2.4) * 7); x.scale(e, e);
  const elipse = (a, b, rx, ry, k, giro = 0) => { x.beginPath(); x.ellipse(a, b, rx, ry, giro, 0, Math.PI * 2); x.fillStyle = k; x.fill(); };
  const aleteo = gesto === "feliz" ? Math.sin(t * 14) * 0.25 - 0.5 : Math.sin(t * 2.4) * 0.05;
  for (const s of [-1, 1]) { x.save(); x.translate(s * 104, 10); x.rotate(-s * aleteo); elipse(s * 14, 58, 36, 88, "#a8430a", s * -0.22); x.restore(); }
  for (const s of [-1, 1]) for (const d of [-16, 0, 16]) elipse(s * 44 + d, 172, 9, 17, "#ffc34d");
  elipse(0, 50, 122, 128, "#e06c10"); elipse(0, 82, 82, 88, "#ffcf8a");
  x.fillStyle = "#e59a48"; for (let f = 0; f < 4; f++) for (let k = -2 + (f % 2) * 0.5; k <= 2; k++) { x.beginPath(); x.arc(k * 30, 66 + f * 27, 10, 0, Math.PI); if (Math.abs(k * 30) < 64 - f * 6) x.fill(); }
  elipse(0, -52, 112, 92, "#ef7d1a");
  const pestañeo = t % 3.1 > 2.95 ? 0.1 : 1;
  for (const s of [-1, 1]) {
    disco(x, s * 47, -48, 47, "#ffe9c9"); 
    if (gesto === "feliz") { x.beginPath(); x.arc(s * 47, -40, 24, Math.PI * 1.1, Math.PI * 1.9); x.lineWidth = 10; x.lineCap = "round"; x.strokeStyle = C.tinta; x.stroke(); }
    else { elipse(s * 47 + Math.sin(t * 1.3) * 7, -50, 25, 25 * pestañeo, C.tinta); if (pestañeo === 1) disco(x, s * 47 + Math.sin(t * 1.3) * 7 + 8, -59, 8, "#fff"); }
  }
  x.beginPath(); x.moveTo(-15, -26); x.lineTo(15, -26); x.lineTo(0, 6); x.closePath(); x.fillStyle = "#ffb52e"; x.fill();
  x.save(); x.translate(0, -118); x.rotate(-0.07); // sombrero
  x.beginPath(); x.moveTo(-74, 0); x.quadraticCurveTo(-30, -70, 6, -150); x.quadraticCurveTo(26, -168, 48, -138); x.quadraticCurveTo(34, -80, 76, 0); x.closePath(); x.fillStyle = "#4a1626"; x.fill();
  elipse(0, 2, 124, 21, "#5d1d30"); x.beginPath(); x.moveTo(-70, -10); x.quadraticCurveTo(0, 14, 72, -10); x.lineTo(64, -34); x.quadraticCurveTo(0, -12, -58, -34); x.closePath(); x.fillStyle = C.oro; x.fill();
  x.restore(); x.restore();
}

export class RoscoRenderer {
  /** o: { titulo, nivel, parte, partes, segundos, preguntas: [{letra, pista, respuesta, img?: {frames, durs}}] } */
  constructor(o) {
    this.o = o; this.fondo = fondo();
    this.previas = ABECEDARIO.indexOf(o.preguntas[0].letra); // letras de las partes anteriores
    this.imgs = o.preguntas.map((q) => { // cada imagen recortada una sola vez
      if (!q.img) return null;
      const cuadros = q.img.frames.map((f) => {
        const d = RC * 2, [c, x] = lienzo(d, d), e = Math.max(d / f.width, d / f.height);
        x.drawImage(f, (d - f.width * e) / 2, (d - f.height * e) / 2, f.width * e, f.height * e);
        return c;
      });
      return { cuadros, durs: q.img.durs, total: q.img.durs.reduce((a, b) => a + b, 0) };
    });
    const S = [{ tipo: "tapa", dur: TR.TAPA }];
    o.preguntas.forEach((_, i) => S.push({ tipo: "pregunta", i, dur: TR.ENTRA + o.segundos }, { tipo: "respuesta", i, dur: TR.RESPUESTA }));
    S.push({ tipo: "cierre", dur: TR.CIERRE });
    let f = 0; this.events = [];
    for (const s of S) {
      s.desde = f; s.n = Math.round(s.dur * FPS); f += s.n;
      const t = s.desde / FPS;
      if (s.tipo === "pregunta") { this.events.push([t, "opcion"]); for (let k = 0; k < o.segundos; k++) this.events.push([t + TR.ENTRA + k, "tick"]); }
      if (s.tipo === "respuesta") this.events.push([t, "correcto"]);
    }
    this.escenas = S; this.totalFrames = f; this.duration = f / FPS;
  }

  drawFrame(x, frame) {
    const s = this.escenas.find((e) => frame < e.desde + e.n) || this.escenas.at(-1);
    const t = (frame - s.desde) / FPS, gt = frame / FPS, o = this.o;
    x.globalAlpha = 1; x.drawImage(this.fondo, 0, 0); this.hojas(x, gt);
    this.cartel(x);
    const hechas = this.previas + (s.tipo === "tapa" ? 0 : s.tipo === "cierre" ? o.preguntas.length : s.i + (s.tipo === "respuesta" ? 1 : 0));
    this.rueda(x, s.tipo === "tapa" ? t : -9, hechas, s.i === undefined ? -1 : this.previas + s.i, s.tipo === "respuesta", gt);
    this.centro(x, s, t, gt);
    this[s.tipo](x, t, s.i);
    this.nivel(x);
  }

  hojas(x, t) {
    for (let i = 0; i < 22; i++) {
      const v = 38 + azar(i) * 50, y = ((azar(i + 20) * (H + 100) + t * v) % (H + 100)) - 50, a = azar(i + 40) * W + Math.sin(t * 0.9 + i) * 46, r = 9 + azar(i + 60) * 11;
      x.save(); x.translate(a, y); x.rotate(t * (azar(i + 80) - 0.5) * 2.4 + i); x.globalAlpha = 0.75;
      x.beginPath(); x.moveTo(-r, 0); x.quadraticCurveTo(0, -r * 0.95, r, 0); x.quadraticCurveTo(0, r * 0.95, -r, 0); x.fillStyle = ["#ffb347", "#e8640c", "#c23b10", "#ffd97a"][i % 4]; x.fill(); x.restore();
    }
  }

  cartel(x) {
    const ps = this.o.preguntas, rango = `${ps[0].letra} – ${ps.at(-1).letra}`, s = this.o.partes > 1 ? `PARTE ${this.o.parte} DE ${this.o.partes} · ${rango}` : `DE LA ${ps[0].letra} A LA ${ps.at(-1).letra}`;
    x.font = FUENTE(46); const w = x.measureText(s).width + 84;
    caja(x, CX - w / 2 - 4, 152, w + 8, 88, 44, C.oro); caja(x, CX - w / 2, 156, w, 80, 40, C.fuerte);
    texto(x, s, CX, 199, 46, C.crema);
  }

  /** La dificultad, abajo de la carta y por encima de los botones de las redes. */
  nivel(x) {
    const s = `NIVEL ${this.o.nivel.toUpperCase()}`;
    x.font = FUENTE(48); const w = x.measureText(s).width + 88;
    caja(x, CX - w / 2 - 4, 1594, w + 8, 88, 44, C.oro); caja(x, CX - w / 2, 1598, w, 80, 40, C.tinta);
    texto(x, s, CX, 1641, 48, C.oro);
  }

  rueda(x, t, hechas, actual, respondida, gt) {
    ABECEDARIO.forEach((l, i) => {
      const a = (i / ABECEDARIO.length) * Math.PI * 2 - Math.PI / 2, ola = (t - 0.25 - i * 0.055) / 0.45, e = 1 + (ola > 0 && ola < 1 ? Math.sin(ola * Math.PI) * 0.35 : 0);
      const esta = i === actual, r = RL * e * (esta ? 1.3 + (respondida ? 0 : Math.sin(gt * 6) * 0.05) : 1), cx = CX + R * Math.cos(a), cy = CY + R * Math.sin(a);
      if (esta) { x.globalAlpha = 0.35; disco(x, cx, cy, r + 14, C.oro); x.globalAlpha = 1; }
      const lista = i < hechas;
      disco(x, cx, cy + 5, Math.max(0, r), "rgba(30,6,4,.45)");
      disco(x, cx, cy, Math.max(0, r), esta && !respondida ? C.crema : lista ? C.oro : C.apagada, esta ? C.naranja : lista ? "#fff0c4" : "#c9682c", esta ? 6 : 4);
      texto(x, l, cx, cy + 3, 50 * e * (esta ? 1.3 : 1), esta || lista ? C.tinta : "#ffdcae");
    });
  }

  centro(x, s, t, gt) {
    disco(x, CX, CY + 10, RC + 16, "rgba(30,6,4,.4)"); disco(x, CX, CY, RC + 14, C.centro);
    const luz = x.createRadialGradient(CX, CY, 20, CX, CY, RC); luz.addColorStop(0, "#9c3d12"); luz.addColorStop(1, C.centro); disco(x, CX, CY, RC, luz);
    const img = s.tipo === "respuesta" ? this.imgs[s.i] : null;
    if (img) {
      let k = 0; for (let r = t % img.total; k < img.durs.length - 1 && r >= img.durs[k]; k++) r -= img.durs[k]; // GIF animados
      const e = rebote(t / 0.4), d = RC * 2 * Math.max(0.01, e); x.save(); x.beginPath(); x.arc(CX, CY, RC, 0, Math.PI * 2); x.clip(); x.drawImage(img.cuadros[k], CX - d / 2, CY - d / 2, d, d); x.restore();
    }
    else buho(x, CX, CY + 48, 1.25, gt, s.tipo === "pregunta" ? "piensa" : "feliz");
    disco(x, CX, CY, RC + 7, null, "#6b2a12", 14);
    if (s.tipo !== "pregunta") { disco(x, CX, CY, RC + 7, null, C.oro, 14); return; }
    const p = 1 - lim((t - TR.ENTRA) / this.o.segundos); // el aro se vacía con el tiempo
    x.beginPath(); x.arc(CX, CY, RC + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); x.lineWidth = 14; x.lineCap = "round"; x.strokeStyle = p < 0.34 ? "#ff5a36" : C.oro; x.stroke();
    const n = Math.max(1, Math.ceil(p * this.o.segundos - 1e-6));
    disco(x, CX, CY + RC - 12, 48, p < 0.34 ? "#d93a1a" : C.fuerte, C.crema, 6); texto(x, String(n), CX, CY + RC - 8, 62, C.crema);
  }

  carta(x, dy, color, borde) {
    const { x: a, y, w, h } = CARTA;
    caja(x, a, y + dy + 12, w, h, 38, "rgba(30,6,4,.4)"); caja(x, a, y + dy, w, h, 38, borde); caja(x, a + 8, y + dy + 8, w - 16, h - 16, 31, color);
  }
  parrafo(x, s, cy, tam, max, color) {
    const a = ajustar(x, s, CARTA.w - 100, max, tam), alto = a.tam * 1.1;
    a.l.forEach((r, i) => texto(x, r, CX, cy + (i - (a.l.length - 1) / 2) * alto, a.tam, color));
  }

  tapa(x) {
    // Completa desde el primer cuadro, que es el que suelen usar las redes como miniatura.
    this.carta(x, 0, C.crema, C.naranja);
    this.parrafo(x, this.o.titulo, CARTA.y + 130, 92, 2, C.tinta);
    texto(x, `${this.o.segundos} segundos por letra`, CX, CARTA.y + 268, 44, C.fuerte);
  }

  pregunta(x, t, i) {
    const q = this.o.preguntas[i], e = sale(t / TR.ENTRA), dy = (1 - e) * 60;
    x.globalAlpha = e; this.carta(x, dy, C.crema, C.naranja);
    const s = `${relacion(q.letra, q.respuesta) === "contiene" ? "CONTIENE LA" : "EMPIEZA CON"} ${q.letra}`;
    x.font = FUENTE(42); const w = x.measureText(s).width + 64;
    caja(x, CX - w / 2, CARTA.y - 36 + dy, w, 72, 36, C.tinta); texto(x, s, CX, CARTA.y + 3 + dy, 42, C.oro);
    this.parrafo(x, q.pista, CARTA.y + CARTA.h / 2 + 14 + dy, 64, 3, C.tinta); x.globalAlpha = 1;
  }

  respuesta(x, t, i) {
    const q = this.o.preguntas[i], e = rebote(t / 0.35);
    this.carta(x, 0, C.fuerte, C.oro);
    x.save(); x.translate(CX, CARTA.y + CARTA.h / 2 + 6); x.scale(Math.max(0.01, e), Math.max(0.01, e));
    const { l, tam } = ajustar(x, q.respuesta.toUpperCase(), CARTA.w - 90, 2, 124);
    x.font = FUENTE(tam); let marcada = false;
    l.forEach((r, k) => { // la letra del rosco va resaltada
      const y = (k - (l.length - 1) / 2) * tam * 1.02; let a = -x.measureText(r).width / 2;
      const j = marcada ? -1 : [...r].findIndex((c) => enLetras(c) === q.letra); if (j >= 0) marcada = true;
      const letras = [...r], tramos = j < 0 ? [[r, C.crema]] : [[letras.slice(0, j).join(""), C.crema], [letras[j], C.oro], [letras.slice(j + 1).join(""), C.crema]];
      for (const [s, k2] of tramos) { texto(x, s, a, y, tam, k2, "left"); a += x.measureText(s).width; }
    });
    x.restore();
  }

  cierre(x, t) {
    const e = sale(t / 0.4), ultima = this.o.parte === this.o.partes;
    x.globalAlpha = e; this.carta(x, (1 - e) * 60, C.crema, C.naranja);
    this.parrafo(x, "¿Cuántas acertaste?", CARTA.y + 128, 88, 1, C.tinta);
    this.parrafo(x, ultima ? "Contalo en los comentarios" : `Seguí con la parte ${this.o.parte + 1}`, CARTA.y + 232, 54, 1, C.fuerte); x.globalAlpha = 1;
  }

  /** Cuadro de una pregunta o respuesta, para la vista previa. */
  cuadro(tipo, i = 0, t = 1) { const s = this.escenas.find((e) => e.tipo === tipo && (e.i ?? 0) === i); return s.desde + Math.min(s.n - 1, Math.round(t * FPS)); }
}
