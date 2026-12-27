// Trivia de la serie: pedir preguntas, armar el video, revisarlo, confirmarlo y descargarlo.
import { TriviaRenderer, loadFonts, NIVELES } from "./engine.js";
import { decodeImage } from "./sources.js";
import { browserSupported, mixAudio, encodeMP4 } from "./encode.js";
import { LETRAS, parecidas, problema } from "./preguntas.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const NOMBRES = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
const TITULOS = {
  principiante: ["¿Viste bien la serie?", "¿Cuánto te acordás de la serie?", "¿Podés acertar las cinco?"],
  intermedio: ["¿Prestaste atención a la serie?", "¿Sos fan de la serie?", "¿Cuántos detalles viste?"],
  avanzado: ["Solo para fans de la serie", "¿Viste estos detalles?", "Nadie acierta las cinco"],
};
const TEMAS = [["Tema de la serie", "/assets/audio/musica-serie.mp3"], ["Misterio", "/assets/audio/musica-misterio.mp3"], ["Aventura", "/assets/audio/musica-aventura.mp3"]];
const SONIDOS = { opcion: "/assets/audio/opcion.wav", correcto: "/assets/audio/correcto.mp3", tick: "/assets/audio/tick.wav" };
const LOCAL = "accio-serie", PENDIENTES = "accio-serie-pendientes";

let info = null;   // lo que contesta GET /api/serie
let v = null;      // video en revisión: { video, nivel, preguntas: [{...q, blob, img}], musica, blob, url }
let abort = null, ocupado = false;

const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const guardarLocal = (k, x) => { try { localStorage.setItem(k, JSON.stringify(x)); } catch { /* sin espacio o bloqueado */ } };

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
/** fetch que aguanta cortes cortos: si se cae la conexión (o la PC se suspende), espera y prueba de nuevo. */
async function pedir(url, opciones, intentos = 4) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, opciones); } catch {
      if (i >= intentos) throw new Error("Se cortó la conexión.");
      await pausa(1500 * i);
    }
  }
}

async function api(cuerpo) {
  // Crear preguntas no se repite solo: el pedido pudo haber llegado y ya estar anotado.
  const r = await pedir("/api/serie", cuerpo ? {
    method: "POST", headers: { "Content-Type": "application/json", "X-Clave": encodeURIComponent($("clave").value) }, body: JSON.stringify(cuerpo),
  } : { cache: "no-store" }, cuerpo?.accion === "preguntas" ? 1 : 4);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 504 ? "Tardó demasiado. Probá con menos episodios." : `Error ${r.status}`));
  return j;
}

// ---------- historial ----------
// Con el Sheet conectado manda el Sheet. Sin él, las preguntas se recuerdan en este navegador.

const sinImagen = ({ blob, img, ...q }) => q;
function anotarLocal(filas) {
  const h = leer(LOCAL);
  for (const f of filas) {
    const i = h.findIndex((q) => q.id === f.id), q = { ...h[i], ...f, fecha: new Date().toISOString() };
    if (i < 0) h.push(q); else h[i] = q;
  }
  guardarLocal(LOCAL, h);
}
async function anotar(filas) {
  if (info.hoja) await api({ accion: "guardar", preguntas: filas }); else anotarLocal(filas);
}
async function mandarPendientes() {
  const p = leer(PENDIENTES);
  while (info.hoja && p.length) { await api({ accion: "guardar", preguntas: p[0] }); p.shift(); guardarLocal(PENDIENTES, p); }
}

// ---------- pedir ----------

const fecha = (s) => new Date(`${s}T12:00:00`).toLocaleDateString("es-AR", { day: "numeric", month: "long" });
const elegidos = () => [...document.querySelectorAll("[name=episodio]:checked")].map((i) => +i.value);

function ficha(tipo, name, value, checked, disabled, titulo, detalle) {
  return el("label", { className: "ficha" }, el("input", { type: tipo, name, value, checked, disabled, onchange: puedeGenerar }), el("b", { textContent: titulo }), el("span", { textContent: detalle }));
}
function puedeGenerar() { $("generar").disabled = ocupado || !info || !elegidos().length || !browserSupported(); }
let candado = null;
/** Mientras trabaja, pide que la PC no se suspenda. */
async function despierta(si) {
  if (!si) { candado?.release().catch(() => {}); candado = null; return; }
  try { const c = await navigator.wakeLock?.request("screen"); if (ocupado) candado = c; else c?.release(); } catch { /* no se puede en este navegador */ }
}
document.addEventListener("visibilitychange", () => { if (ocupado && document.visibilityState === "visible") despierta(true); });
function trabajando(si) {
  ocupado = si;
  $("avance").hidden = !si;
  if (!si) clearInterval(reloj);
  despierta(si);
  for (const b of [$("actualizar"), $("confirmar"), $("descartar")]) b.disabled = si;
  $("preguntas").inert = $("musica").inert = si;
  puedeGenerar();
}
let reloj = null;
function circulo(p) {
  const n = Math.round(p * 100);
  $("porcentaje").textContent = `${n}%`; $("circulo").setAttribute("aria-valuenow", n);
  $("arco").style.strokeDasharray = `${n} 100`;
}
function avance(t, p) { clearInterval(reloj); if ($("avanceTexto").textContent !== t) $("avanceTexto").textContent = t; circulo(p); }
/** Para las esperas sin avance conocido (buscar y crear preguntas): sube cada vez más lento, sin llegar a "hasta". */
function esperar(t, desde, hasta, segundos) {
  avance(t, desde);
  const t0 = performance.now();
  reloj = setInterval(() => circulo(desde + (hasta - desde) * (1 - Math.exp(-(performance.now() - t0) / 1000 / segundos))), 250);
}

function spoilers(ps) {
  const e = [...new Set(ps.map((q) => +q.episodio))].sort((a, b) => a - b);
  return e.length === 1 ? `Con spoilers del episodio ${e[0]}` : `Con spoilers de los episodios ${e.slice(0, -1).join(", ")} y ${e.at(-1)}`;
}

async function ponerImagen(q, blob) { q.img = await decodeImage(blob); q.blob = blob; }
async function deLista(q, nombre) {
  const r = await pedir(`/contenido/serie/img/${nombre}.svg`);
  if (!r.ok) throw new Error("No pude abrir el dibujo.");
  await ponerImagen(q, await r.blob()); q.imagen = nombre;
}
async function dibujar(q, descripcion) {
  const { svg } = await api({ accion: "dibujo", descripcion });
  await ponerImagen(q, new Blob([svg], { type: "image/svg+xml" })); q.imagen = "dibujo nuevo"; q.dibujo = descripcion;
}
/** Le busca imagen a cada pregunta. Si un dibujo nuevo falla, usa uno de la lista y avisa. */
async function buscarImagenes(ps, avisos) {
  await Promise.all(ps.map(async (q) => {
    if (info.dibujos.includes(q.imagen)) return deLista(q, q.imagen);
    try { await dibujar(q, q.dibujo || q[`opcion_${q.correcta.toLowerCase()}`]); }
    catch (e) {
      const libres = info.dibujos.filter((d) => !ps.some((o) => o.imagen === d));
      await deLista(q, libres[Math.floor(Math.random() * libres.length)] || info.dibujos[0]);
      avisos.push(`No pude dibujar una imagen para "${q.pregunta}" y puse otra del sitio. Revisala. (${e.message})`);
    }
  }));
}

$("generar").onclick = async () => {
  if (ocupado) return;
  if (v && !v.listo && !confirm("Hay un video sin confirmar. ¿Lo descartás y generás otro?")) return;
  $("error").textContent = "";
  trabajando(true); avance("Empezando…", 0);
  try {
    await mandarPendientes();
    if (v && !v.listo) await soltar();
    $("revision").hidden = true;
    const nivel = document.querySelector("[name=nivel]:checked").value;
    const titulo = TITULOS[nivel][Math.floor(Math.random() * TITULOS[nivel].length)];
    esperar(info.gemini ? "Buscando información de los episodios, creando preguntas y revisando que no se repitan. Puede tardar unos minutos." : "Eligiendo preguntas que no se usaron…", 0, 0.55, info.gemini ? 45 : 3);
    const eps = elegidos();
    const r = await api({ accion: "preguntas", nivel, episodios: eps, titulo, previas: info.hoja ? undefined : leer(LOCAL) });
    if (!info.hoja) {
      r.video = leer(LOCAL).reduce((m, q) => Math.max(m, +q.video || 0), 0) + 1;
      anotarLocal(r.guardar.map((q) => (q.video === "nuevo" ? { ...q, video: r.video } : q)));
    }
    try { await preparar({ video: r.video, nivel, eps, titulo, preguntas: r.preguntas, avisos: r.avisos }, 0.55); }
    catch (e) { throw new Error(`${e.message} Las preguntas quedaron guardadas: tocá "Retomar" para seguir.`); }
  } catch (e) { $("error").textContent = e.message; } finally { trabajando(false); estado(); verPendientes(); }
};

/** De las preguntas al video listo para revisar. */
async function preparar({ video, nivel, eps, titulo, preguntas, avisos }, desde) {
  const nuevo = { video, nivel, eps, preguntas: preguntas.map((q) => ({ ...q, video })), avisos, musica: TEMAS[0][1], listo: false };
  const medio = desde + (1 - desde) * 0.3;
  esperar("Dibujando las imágenes. Puede tardar un par de minutos.", desde, medio, 50);
  await buscarImagenes(nuevo.preguntas, nuevo.avisos);
  v = nuevo;
  $("titulo").value = titulo; $("subtitulo").value = spoilers(v.preguntas);
  $("tema").value = TEMAS[0][1]; $("escuchar").src = TEMAS[0][1];
  pintar();
  if (await armar(medio)) {
    $("revision").hidden = false;
    $("revTitulo").focus({ preventScroll: true });
    $("revision").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
}

// ---------- retomar ----------

async function verPendientes() {
  try {
    const lista = info.hoja ? (await api({ accion: "pendientes" })).videos : pendientesLocales();
    const otros = lista.filter((p) => p.video !== v?.video);
    $("aMedias").hidden = !otros.length;
    $("aMediasLista").replaceChildren(...otros.map((p) => {
      const eps = [...new Set(p.preguntas.map((q) => +q.episodio))].sort((a, b) => a - b);
      return el("div", { className: "media" }, el("span", { textContent: `Video ${p.video}, ${NOMBRES[p.nivel].toLowerCase()}, ${eps.length > 1 ? "episodios" : "episodio"} ${eps.join(", ")}` }),
        el("button", { textContent: "Retomar", onclick: () => retomar(p, eps) }));
    }));
  } catch { $("aMedias").hidden = true; } // es una ayuda: si falla, no molesta
}
function pendientesLocales() {
  const m = new Map();
  for (const q of leer(LOCAL)) if (q.estado === "En revisión") m.set(q.video, [...(m.get(q.video) || []), q]);
  return [...m].filter(([, ps]) => ps.length === 5).map(([video, ps]) => ({ video, nivel: ps[0].nivel, titulo: ps[0].titulo, preguntas: ps }));
}
async function retomar(p, eps) {
  if (ocupado) return;
  if (v && !v.listo && !confirm("Hay otro video abierto sin confirmar. Queda guardado para retomarlo después, pero se pierden los cambios que le hiciste. ¿Seguimos?")) return;
  $("error").textContent = ""; $("revision").hidden = $("aMedias").hidden = true;
  trabajando(true); avance("Retomando el video…", 0);
  try {
    await anotar(p.preguntas.map((q) => ({ id: q.id, estado: "En revisión" }))); // renueva la fecha, para que nadie más las use
    await preparar({ ...p, eps, titulo: p.titulo || TITULOS[p.nivel][0], avisos: [] }, 0);
  } catch (e) { $("error").textContent = e.message; } finally { trabajando(false); verPendientes(); }
}

// ---------- video ----------

async function armar(desde = 0) {
  const r = new TriviaRenderer({
    tema: "serie", portadaTitulo: $("titulo").value.trim(), portadaSubtitulo: $("subtitulo").value.trim(), nivel: v.nivel, segundos: NIVELES[v.nivel],
    portada: await portada(),
    preguntas: v.preguntas.map((q) => ({ pregunta: q.pregunta, opciones: LETRAS.map((l) => q[`opcion_${l}`]), correcta: "ABCD".indexOf(q.correcta), img: q.img })),
  });
  abort = new AbortController(); $("cancelar").hidden = false;
  try {
    avance("Mezclando la música y los sonidos…", desde);
    const audio = await mixAudio({ total: r.duration, music: v.musica, musicVol: 1, fadeOut: 3, sounds: SONIDOS, events: r.events, sfxVol: 1 });
    v.blob = await encodeMP4(r, audio, { signal: abort.signal, onProgress: (p, t) => avance(`Armando el video. ${t}`, desde + p * (1 - desde)) });
  } catch (e) {
    if (e.name !== "AbortError") throw new Error(`No se pudo armar el video: ${e.message}`);
    $("revision").hidden = false; cambio();
    $("video").removeAttribute("src");
    return false;
  } finally { abort = null; $("cancelar").hidden = true; }
  if (v.url) URL.revokeObjectURL(v.url);
  v.url = URL.createObjectURL(v.blob);
  $("video").src = v.url;
  $("actualizar").hidden = true; $("confirmar").hidden = false;
  return true;
}
let tapa = null;
const portada = async () => (tapa ||= await decodeImage(await (await fetch("/contenido/serie/img/portada.svg")).blob()));
$("cancelar").onclick = () => abort?.abort();

/** Algo cambió: hay que rehacer el video antes de confirmarlo. */
function cambio() {
  $("actualizar").hidden = false; $("confirmar").hidden = true; $("bajar").hidden = true;
  $("revMsg").textContent = "Hay cambios que todavía no están en el video.";
  if (v) v.listo = false;
}

/** Marca los errores de cada pregunta. Devuelve true si están todas bien. */
function validar() {
  let ok = true;
  v.preguntas.forEach((q, i) => {
    let p = problema(q);
    if (!p && v.preguntas.some((o, k) => k !== i && parecidas(o, q))) p = "Es muy parecida a otra pregunta de este video.";
    $(`err-${i}`).textContent = p || ""; $(`err-${i}`).hidden = !p;
    if (p) ok = false;
  });
  if (!$("titulo").value.trim()) { $("revMsg").textContent = "Falta el título de la portada."; return false; }
  if (!ok) $("revMsg").textContent = "Hay preguntas para corregir.";
  return ok;
}

$("actualizar").onclick = async () => {
  if (ocupado || !validar()) return;
  trabajando(true); $("error").textContent = "";
  try { if (await armar()) { $("revMsg").textContent = "Video actualizado."; } }
  catch (e) { $("error").textContent = e.message; } finally { trabajando(false); }
};

// ---------- revisión ----------

function pintar() {
  $("avisos").replaceChildren(...v.avisos.map((a) => el("p", { className: "hint", textContent: a })));
  $("bajar").hidden = true; $("confirmar").hidden = false; $("actualizar").hidden = true; $("descartar").hidden = false; $("revMsg").textContent = "";
  $("preguntas").replaceChildren(...v.preguntas.map(tarjeta));
}

function tarjeta(q, i) {
  const campo = (k, max, etiqueta) => el("input", { type: "text", value: q[k], maxLength: max, ariaLabel: etiqueta, id: `${k}-${i}`, oninput: (e) => { q[k] = e.target.value.trim(); cambio(); } });
  const foto = el("img", { className: "dib", alt: `Imagen de la respuesta ${i + 1}`, src: URL.createObjectURL(q.blob) });
  return el("article", { className: "pregunta" },
    el("h3", {}, `Pregunta ${i + 1}, episodio ${q.episodio}`, el("button", { textContent: "Cambiar pregunta", onclick: () => otra(i) })),
    el("div", {}, foto, el("button", { textContent: "Cambiar imagen", onclick: () => abrirImagenes(i) })),
    el("div", {},
      el("label", { textContent: "Pregunta", htmlFor: `pregunta-${i}` }), campo("pregunta", 90, "Pregunta"),
      ...LETRAS.map((l) => el("div", { className: "op" },
        el("input", { type: "radio", name: `correcta-${i}`, checked: q.correcta === l.toUpperCase(), ariaLabel: `La ${l.toUpperCase()} es la correcta`, onchange: () => { q.correcta = l.toUpperCase(); cambio(); } }),
        campo(`opcion_${l}`, 26, `Opción ${l.toUpperCase()}`))),
      el("p", { className: "error", id: `err-${i}`, hidden: true }),
      el("p", { className: "hint" }, "Fuentes: ", ...String(q.fuentes || "").split(/\s+/).filter((u) => /^https:\/\//.test(u)).map((u) =>
        el("a", { href: u, target: "_blank", rel: "noopener", textContent: new URL(u).hostname.replace("www.", "") })))));
}

async function otra(i) {
  if (ocupado) return;
  const vieja = v.preguntas[i];
  trabajando(true); $("revMsg").textContent = ""; esperar("Buscando otra pregunta…", 0, 0.95, 8);
  try {
    const r = await api({ accion: "preguntas", nivel: v.nivel, episodios: v.eps, cuantas: 1, video: v.video, titulo: $("titulo").value,
      enUso: v.preguntas.map((q) => q.id), previas: info.hoja ? undefined : leer(LOCAL) });
    const nueva = { ...r.preguntas[0], video: v.video };
    if (!info.hoja) anotarLocal(r.guardar);
    await buscarImagenes([nueva], v.avisos);
    v.preguntas[i] = nueva;
    await anotar([{ id: vieja.id, estado: "Descartada" }]);
    $("subtitulo").value = spoilers(v.preguntas);
    pintar(); cambio();
  } catch (e) { $("revMsg").textContent = e.message; } finally { trabajando(false); }
}

/** Devuelve al banco las preguntas de un video que no se va a publicar. */
async function soltar() {
  await anotar(v.preguntas.map((q) => ({ id: q.id, estado: "Banco", video: "", titulo: "" })));
  v = null; $("revision").hidden = true;
}
$("descartar").onclick = async () => {
  if (ocupado || !confirm("¿Descartás este video? Sus preguntas quedan disponibles para otro.")) return;
  trabajando(true); $("avance").hidden = true;
  try { await soltar(); } catch (e) { $("revMsg").textContent = e.message; } finally { trabajando(false); }
};

function descargar() { $("bajar").click(); }
$("confirmar").onclick = async () => {
  if (ocupado || !validar()) return;
  trabajando(true); $("avance").hidden = true;
  const titulo = $("titulo").value.trim();
  const filas = v.preguntas.map((q) => ({ ...sinImagen(q), estado: "Confirmada", video: v.video, titulo }));
  $("revMsg").textContent = "Guardando…";
  let msg = `Video ${v.video} confirmado${info.hoja ? " y anotado en el Sheet" : ""}.`;
  try {
    try { await anotar(filas); } catch (e) {
      if (/igual a otra|no es válida|larga|repetidas/.test(e.message)) throw e;
      guardarLocal(PENDIENTES, [...leer(PENDIENTES), filas]);
      msg = `El video está listo, pero no se pudo confirmar en el Sheet. Se va a anotar solo antes del próximo video. ${e.message}`;
    }
    v.listo = true;
    const nombre = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "").toLowerCase().slice(0, 50) || "video";
    $("bajar").href = v.url; $("bajar").download = `trivia_serie_${v.video}_${nombre}.mp4`;
    $("bajar").hidden = false; $("confirmar").hidden = true; $("descartar").hidden = true;
    descargar();
  } catch (e) { msg = e.message; } finally { trabajando(false); }
  $("revMsg").textContent = msg;
};

for (const id of ["titulo", "subtitulo"]) $(id).oninput = () => v && cambio();

// ---------- música ----------

$("tema").replaceChildren(...TEMAS.map(([t, u]) => el("option", { value: u, textContent: t })), el("option", { value: "mia", textContent: "Subir mi música…" }), el("option", { value: "", textContent: "Sin música" }));
$("tema").onchange = () => {
  const t = $("tema").value;
  $("temaArchivo").hidden = t !== "mia"; $("escuchar").hidden = !t || t === "mia";
  if (t === "mia") { $("temaArchivo").value = ""; $("temaArchivo").click(); return; }
  v.musica = t || null;
  if (t) $("escuchar").src = t;
  cambio();
};
$("temaArchivo").onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  v.musica = f; $("escuchar").src = URL.createObjectURL(f); $("escuchar").hidden = false;
  cambio();
};

// ---------- imágenes ----------

let cual = 0;
function abrirImagenes(i) {
  cual = i; $("imgMsg").textContent = ""; $("imgIA").hidden = !info.gemini; $("imgPedido").value = v.preguntas[i].dibujo || "";
  $("galeria").replaceChildren(...info.dibujos.map((d) => el("button", { ariaLabel: `Usar dibujo: ${d}`, onclick: () => cambiarImagen((q) => deLista(q, d)) }, el("img", { src: `/contenido/serie/img/${d}.svg`, alt: "", loading: "lazy" }))));
  $("imagenes").showModal();
}
async function cambiarImagen(f, espera = "") {
  const botones = $("imagenes").querySelectorAll("button, input");
  $("imgMsg").textContent = espera; botones.forEach((b) => (b.disabled = true));
  const q = v.preguntas[cual];
  try {
    await f(q);
    $("preguntas").children[cual].querySelector(".dib").src = URL.createObjectURL(q.blob);
    cambio(); $("imagenes").close();
  } catch (e) { $("imgMsg").textContent = e.message || "No pude abrir esa imagen."; } finally { botones.forEach((b) => (b.disabled = false)); }
}
$("imgCerrar").onclick = () => $("imagenes").close();
$("imgDibujar").onclick = () => { const d = $("imgPedido").value.trim(); if (d) cambiarImagen((q) => dibujar(q, d), "Dibujando. Puede tardar."); };
$("imgSubir").onchange = (e) => { const f = e.target.files[0]; if (f) cambiarImagen(async (q) => { await ponerImagen(q, f); q.imagen = "propia"; }); e.target.value = ""; };

// ---------- inicio ----------

function estado() {
  $("estado").textContent = !info ? "" : [
    info.gemini ? "Gemini conectado: crea preguntas nuevas." : "Gemini todavía no está conectado: por ahora uso las preguntas del banco.",
    info.hoja ? "Sheet conectado." : "El Sheet todavía no está conectado: las preguntas usadas se recuerdan solo en este navegador.",
  ].join(" ");
}
addEventListener("beforeunload", (e) => { if (v && !v.listo) e.preventDefault(); });
if (!browserSupported()) $("unsupported").hidden = false;
$("niveles").replaceChildren(...Object.keys(NOMBRES).map((n, i) => ficha("radio", "nivel", n, !i, false, NOMBRES[n], `${NIVELES[n]} segundos por pregunta`)));
try {
  [info] = await Promise.all([api(), loadFonts()]);
  $("episodios").replaceChildren(...info.episodios.map((e) => ficha("checkbox", "episodio", e.numero, e.alAire, !e.alAire, `Episodio ${e.numero}`, e.alAire ? e.nombre || "Ya salió" : `Sale el ${fecha(e.fecha)}`)));
  $("claveCaja").hidden = !info.clave;
  estado();
  if (!info.clave) verPendientes(); else $("clave").onchange = verPendientes;
} catch (e) { $("error").textContent = `No pude cargar los episodios. ${e.message}`; }
puedeGenerar();
