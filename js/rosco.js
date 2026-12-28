// Harry Potter de la A a la Z: pedir las 27 preguntas, dibujar, armar un video por parte, revisarlos y descargarlos.
import { loadFonts, NIVELES } from "./engine.js";
import { RoscoRenderer, TR } from "./rosco-engine.js";
import { decodeImage } from "./sources.js";
import { browserSupported, mixAudio, encodeMP4 } from "./encode.js";
import { MAX_PARTES, mismaRespuesta, nombreDibujo, partir, problemaRosco, relacion, repetida } from "./letras.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const NOMBRES = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
const TITULOS = ["Harry Potter de la A a la Z", "¿Completás el abecedario mágico?", "Una letra, una respuesta mágica"];
const TEMAS = [["Aventura", "/assets/audio/musica-aventura.mp3"], ["Misterio", "/assets/audio/musica-misterio.mp3"], ["Tema de la serie", "/assets/audio/musica-serie.mp3"]];
const SONIDOS = { opcion: "/assets/audio/opcion.wav", correcto: "/assets/audio/correcto.mp3", tick: "/assets/audio/tick.wav" };
const A_LA_VEZ = 4; // dibujos al mismo tiempo, para no pasar el límite de Gemini

let info = null; // lo que contesta GET /api/rosco
let v = null;    // { video, nivel, partes, avisos, musica, actual, grupos: [{ n, preguntas, blob, url, sucio, listo }] }
let abort = null, ocupado = false;

// ---------- conexión ----------

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
/** fetch que aguanta cortes cortos: si se cae la conexión (o la PC se suspende), espera y prueba de nuevo. */
async function pedir(url, opciones, intentos = 4) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, opciones); } catch (e) {
      if (e.name === "AbortError") throw e;
      if (i >= intentos) throw new Error("Se cortó la conexión.");
      await pausa(1500 * i);
    }
  }
}
async function api(cuerpo, signal) {
  // Crear preguntas no se repite solo: el pedido pudo haber llegado y ya estar anotado.
  const r = await pedir("/api/rosco", cuerpo ? {
    method: "POST", signal, headers: { "Content-Type": "application/json", "X-Clave": encodeURIComponent($("clave").value) }, body: JSON.stringify(cuerpo),
  } : { cache: "no-store" }, ["preguntas", "otra"].includes(cuerpo?.accion) ? 1 : 4);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 504 ? "Tardó demasiado. Probá de nuevo." : `Error ${r.status}`));
  return j;
}
const paraHoja = ({ blob, img, falta, ...q }) => q;
const anotar = (preguntas) => api({ accion: "guardar", preguntas });

// ---------- avance ----------

let candado = null, reloj = null;
/** Mientras trabaja, pide que la PC no se suspenda. */
async function despierta(si) {
  if (!si) { candado?.release().catch(() => {}); candado = null; return; }
  try { const c = await navigator.wakeLock?.request("screen"); if (ocupado) candado = c; else c?.release(); } catch { /* no se puede en este navegador */ }
}
document.addEventListener("visibilitychange", () => { if (ocupado && document.visibilityState === "visible") despierta(true); });
function trabajando(si) {
  ocupado = si;
  $("avance").hidden = !si;
  if (!si) { clearInterval(reloj); $("cancelar").hidden = true; abort = null; }
  despierta(si);
  for (const id of ["actualizar", "confirmar", "descartar", "faltantes", "titulo", "siguiente"]) $(id).disabled = si;
  $("preguntas").inert = $("musica").inert = $("solapas").inert = si;
  puedeGenerar();
}
function circulo(p) {
  const n = Math.round(p * 100);
  $("porcentaje").textContent = `${n}%`; $("circulo").setAttribute("aria-valuenow", n);
  $("arco").style.strokeDasharray = `${n} 100`;
}
function avance(t, p) { clearInterval(reloj); if ($("avanceTexto").textContent !== t) $("avanceTexto").textContent = t; circulo(p); }
/** Para las esperas sin avance conocido: sube cada vez más lento, sin llegar a "hasta". */
function esperar(t, desde, hasta, segundos) {
  avance(t, desde);
  const t0 = performance.now();
  reloj = setInterval(() => circulo(desde + (hasta - desde) * (1 - Math.exp(-(performance.now() - t0) / 1000 / segundos))), 250);
}
function cancelable(texto) { abort = new AbortController(); $("cancelar").textContent = texto; $("cancelar").hidden = false; return abort.signal; }
$("cancelar").onclick = () => abort?.abort();

// ---------- pedido ----------

const nivelElegido = () => document.querySelector("[name=nivel]:checked").value;
function puedeGenerar() { $("generar").disabled = ocupado || !info?.hoja || !browserSupported(); }
const rango = (letras) => (letras.length > 1 ? `${letras[0]} – ${letras.at(-1)}` : letras[0]);
function reparto() {
  const partes = partir(+$("partes").value);
  $("reparto").replaceChildren(...partes.map((l) => el("li", { textContent: rango(l) })));
  const s = Math.round(TR.TAPA + TR.CIERRE + partes[0].length * (TR.ENTRA + NIVELES[nivelElegido()] + TR.RESPUESTA));
  const largo = s < 90 ? `${s} segundos` : `${Math.floor(s / 60)} min ${s % 60} s`;
  $("generar").textContent = partes.length > 1 ? `Generar la parte 1 (${rango(partes[0])})` : "Generar video";
  $("duracion").textContent = partes.length > 1 ? `${partes.length} videos de hasta ${largo} cada uno.` : `Un solo video de ${largo}.`;
}

// ---------- imágenes ----------

async function ponerImagen(q, blob) { q.img = await decodeImage(blob); q.blob = blob; q.falta = false; }
async function deLista(q, nombre, propio = true) {
  const r = await pedir(`/contenido/rosco/img/${nombre}.svg`);
  if (!r.ok) throw new Error("No pude abrir el dibujo.");
  await ponerImagen(q, await r.blob()); if (propio) q.imagen = nombre;
}
const deSvg = (q, svg) => ponerImagen(q, new Blob([svg], { type: "image/svg+xml" }));
async function dibujar(q, descripcion, signal) {
  const { svg } = await api({ accion: "dibujo", respuesta: q.respuesta, descripcion }, signal);
  await deSvg(q, svg); q.imagen = ""; q.dibujo = descripcion;
}
/** Usa los dibujos que ya existen y hace los que faltan, de a pocos. Lo que no sale queda con el búho y se avisa. */
async function buscarImagenes(ps, desde, hasta) {
  const signal = cancelable("Seguir sin los dibujos que faltan");
  esperar("Buscando los dibujos que ya están hechos…", desde, desde + (hasta - desde) * 0.05, 4);
  await Promise.all(ps.filter((q) => info.dibujos.includes(q.imagen)).map((q) => deLista(q, q.imagen)));
  let faltan = ps.filter((q) => !q.img), motivo = "";
  if (faltan.length) {
    const { dibujos } = await api({ accion: "dibujos", respuestas: faltan.map((q) => q.respuesta) });
    await Promise.all(faltan.map(async (q, i) => { if (dibujos[i]) await deSvg(q, dibujos[i]).catch(() => {}); }));
    faltan = faltan.filter((q) => !q.img);
    // Los dibujos del sitio hechos para una respuesta se llaman como ella: "Señor Tenebroso" -> senor-tenebroso.svg
    await Promise.all(faltan.map(async (q) => { const n = nombreDibujo(q.respuesta); if (info.dibujos.includes(n)) await deLista(q, n, false).catch(() => {}); }));
    faltan = faltan.filter((q) => !q.img);
  }
  if (faltan.length && info.gemini) {
    const total = faltan.length, cola = [...faltan]; let hechos = 0, seguidos = 0;
    const mostrar = () => avance(`Dibujando las imágenes: ${hechos} de ${total}. Cada una tarda alrededor de un minuto y queda guardada.`, desde + (hasta - desde) * (0.05 + 0.95 * hechos / total));
    mostrar();
    await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
      while (cola.length && !signal.aborted && seguidos < 3) {
        const q = cola.shift();
        try { await dibujar(q, q.dibujo || q.respuesta, signal); seguidos = 0; }
        catch (e) { if (e.name !== "AbortError") { seguidos++; motivo = e.message; if (/límite/.test(motivo)) seguidos = 3; } }
        hechos++; mostrar();
      }
    }));
  } else if (faltan.length) motivo = "Gemini no está conectado";
  for (const q of ps) q.falta = !q.img;
  return motivo;
}

// ---------- generar ----------

$("generar").onclick = async () => {
  if (ocupado) return;
  if (v && v.grupos.some((g) => !g.listo) && !confirm("Hay una rueda abierta con partes sin confirmar. Queda guardada para retomarla después. ¿Generás otra?")) return;
  $("error").textContent = "";
  trabajando(true);
  try {
    const nivel = nivelElegido(), partes = +$("partes").value, titulo = TITULOS[Math.floor(Math.random() * TITULOS.length)];
    esperar("Creando preguntas para cada letra, comprobándolas y revisando que no se repitan. Puede tardar unos minutos.", 0, 0.2, 60);
    const r = await api({ accion: "preguntas", nivel, partes, titulo });
    $("revision").hidden = true;
    try { await preparar({ ...r, titulo }, 0.2); }
    catch (e) { throw new Error(`${e.message} Las preguntas quedaron guardadas: tocá "Retomar" para seguir.`); }
  } catch (e) { $("error").textContent = e.message; } finally { trabajando(false); verPendientes(); }
};

/** Con las 27 preguntas elegidas, dibuja y arma solo la primera parte que falta. Las demás se piden con el botón. */
async function preparar({ video, nivel, partes, titulo, preguntas, avisos }, desde) {
  const grupos = partir(partes).map((letras, i) => {
    const ps = preguntas.filter((q) => letras.includes(q.letra));
    return { n: i + 1, preguntas: ps, sucio: true, listo: ps.every((q) => q.estado === "Confirmada") };
  });
  const nuevo = { video, nivel, partes, avisos, grupos, musica: TEMAS[0][1], actual: Math.max(0, grupos.findIndex((g) => !g.listo)) };
  const primera = grupos[nuevo.actual], medio = desde + (1 - desde) * 0.6;
  nuevo.motivo = await buscarImagenes(primera.preguntas, desde, medio);
  if (v) for (const g of v.grupos) if (g.url) URL.revokeObjectURL(g.url);
  v = nuevo;
  $("titulo").value = titulo || TITULOS[0];
  $("tema").value = TEMAS[0][1]; $("escuchar").src = TEMAS[0][1]; $("escuchar").hidden = false; $("temaArchivo").hidden = true;
  $("revMsg").textContent = "";
  await armar([primera], medio);
  $("revision").hidden = false; pintar(); mostrarRevision();
}
function mostrarRevision() {
  $("revTitulo").focus({ preventScroll: true });
  $("revision").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/** Arma los videos de esas partes, uno tras otro. Si se cancela, las que faltan quedan para actualizar. */
async function armar(grupos, desde = 0) {
  const signal = cancelable("Cancelar"), titulo = $("titulo").value.trim();
  try {
    for (const [i, g] of grupos.entries()) {
      const de = desde + (1 - desde) * i / grupos.length, ancho = (1 - desde) / grupos.length, cual = v.partes > 1 ? `la parte ${g.n} de ${v.partes}` : "el video";
      avance(`Armando ${cual}…`, de);
      const r = new RoscoRenderer({ titulo, nivel: NOMBRES[v.nivel], parte: g.n, partes: v.partes, segundos: NIVELES[v.nivel], preguntas: g.preguntas });
      const audio = await mixAudio({ total: r.duration, music: v.musica, musicVol: 1, fadeOut: 3, loop: true, sounds: SONIDOS, events: r.events, sfxVol: 1 });
      const blob = await encodeMP4(r, audio, { signal, onProgress: (p, t) => avance(`Armando ${cual}. ${t}`, de + p * ancho) });
      if (g.url) URL.revokeObjectURL(g.url);
      Object.assign(g, { blob, url: URL.createObjectURL(blob), sucio: false });
    }
    return true;
  } catch (e) {
    if (e.name !== "AbortError") throw new Error(`No se pudo armar el video: ${e.message}`);
    return false;
  }
}

// ---------- retomar ----------

async function verPendientes() {
  try {
    const { roscos } = await api({ accion: "pendientes" }), otros = roscos.filter((p) => p.video !== v?.video);
    $("aMedias").hidden = !otros.length;
    $("aMediasLista").replaceChildren(...otros.map((p) => {
      const faltan = new Set(p.preguntas.filter((q) => q.estado === "En revisión").map((q) => q.parte)).size;
      return el("div", { className: "media" }, el("span", { textContent: `Rueda ${p.video}, ${NOMBRES[p.nivel].toLowerCase()}, ${p.partes === 1 ? "1 parte" : `${p.partes} partes`}. Sin confirmar: ${faltan}.` }),
        el("button", { textContent: "Retomar", onclick: () => retomar(p) }));
    }));
  } catch (e) {
    $("aMedias").hidden = true; // es una ayuda: si falla no molesta, salvo que haya que actualizar el script
    if (/script del Sheet/.test(e.message)) $("error").textContent = e.message;
  }
}
async function retomar(p) {
  if (ocupado) return;
  if (v && v.grupos.some((g) => !g.listo) && !confirm("Hay otra rueda abierta con partes sin confirmar. Queda guardada, pero se pierden los cambios sin actualizar. ¿Seguimos?")) return;
  $("error").textContent = ""; $("revision").hidden = $("aMedias").hidden = true;
  trabajando(true); avance("Retomando…", 0);
  try {
    await anotar(p.preguntas.filter((q) => q.estado === "En revisión").map((q) => ({ id: q.id, estado: q.estado }))); // renueva la fecha
    await preparar({ ...p, avisos: [] }, 0);
  } catch (e) { $("error").textContent = e.message; } finally { trabajando(false); verPendientes(); }
}

// ---------- revisión ----------

const grupo = () => v.grupos[v.actual];
const paraRehacer = () => v.grupos.filter((g) => g.url && g.sucio && (!g.listo || g === grupo()));

/** La próxima parte sin video: primero las que vienen después de la que se está viendo. */
function siguiente() {
  const faltan = v.grupos.filter((g) => !g.url && !g.listo && g !== grupo());
  return grupo().url || grupo().listo ? faltan.find((g) => g.n > grupo().n) || faltan[0] : undefined;
}

function pintar() {
  const g = grupo(), sinDibujo = v.grupos.flatMap((x) => x.preguntas).filter((q) => q.falta);
  $("avisos").replaceChildren(...v.avisos.map((a) => el("p", { className: "hint", textContent: a })),
    ...(sinDibujo.length ? [el("p", { className: "hint", textContent: `Sin dibujo: ${sinDibujo.map((q) => q.letra).join(", ")}. En esas letras aparece el búho.${v.motivo ? ` Motivo: ${v.motivo}.` : ""}` })] : []));
  $("faltantes").hidden = !sinDibujo.length || !info.gemini; $("faltantes").textContent = "Dibujar las que faltan";
  $("preguntas").replaceChildren(...g.preguntas.map(tarjeta));
  $("video").hidden = !g.url; $("sinVideo").hidden = !!g.url;
  if (g.url) $("video").src = g.url; else { $("video").removeAttribute("src"); $("video").load(); }
  botones();
}
function botones() {
  const g = grupo(), n = paraRehacer().length;
  $("solapas").hidden = v.partes === 1;
  $("solapas").replaceChildren(...v.grupos.map((x, i) => {
    const b = el("button", { onclick: () => { v.actual = i; $("revMsg").textContent = ""; pintar(); } }, el("b", { textContent: `Parte ${x.n}` }), el("span", { textContent: `${rango(x.preguntas.map((q) => q.letra))}${x.listo ? " · lista" : x.url ? "" : " · sin generar"}` }));
    b.setAttribute("aria-pressed", i === v.actual); return b;
  }));
  $("actualizar").hidden = !g.sucio; $("actualizar").className = g.url ? "" : "primary";
  const s = siguiente();
  $("siguiente").hidden = !s;
  if (s) { $("siguiente").textContent = `Generar la siguiente parte (${s.n}: ${rango(s.preguntas.map((q) => q.letra))})`; $("siguiente").className = g.listo && !g.sucio ? "primary siguiente" : "siguiente"; }
  $("actualizar").textContent = !g.url ? `Generar la parte ${g.n}` : n > 1 ? `Actualizar los ${n} videos` : "Actualizar video con los cambios";
  $("confirmar").hidden = g.sucio || g.listo;
  $("confirmar").textContent = v.partes > 1 ? `Está todo bien, descargar parte ${g.n}` : "Está todo bien, descargar";
  $("bajar").hidden = !g.listo || g.sucio;
  if (g.url) { $("bajar").href = g.url; $("bajar").download = `harry_potter_a_z_${v.video}_parte_${g.n}_${g.preguntas[0].letra}-${g.preguntas.at(-1).letra}.mp4`; }
  $("descartar").hidden = v.grupos.every((x) => x.listo);
}
/** Algo cambió: hay que rehacer el video antes de confirmarlo. */
function cambio(todas = false) {
  for (const g of todas ? v.grupos : [grupo()]) { g.sucio = true; if (!todas) g.listo = false; }
  $("revMsg").textContent = "Hay cambios que todavía no están en el video.";
  botones();
}

function tarjeta(q, i) {
  const tipo = el("span", { className: "hint" });
  const decir = () => { const r = relacion(q.letra, q.respuesta); tipo.textContent = r === "contiene" ? `Contiene la ${q.letra}` : r ? `Empieza con ${q.letra}` : `No tiene la ${q.letra}`; };
  const campo = (k, max, etiqueta) => [el("label", { textContent: etiqueta, htmlFor: `${k}-${i}` }), el("input", { type: "text", value: q[k], maxLength: max, id: `${k}-${i}`, oninput: (e) => { q[k] = e.target.value.trim(); decir(); cambio(); } })];
  decir();
  const foto = q.blob ? el("img", { className: "dib", alt: `Imagen de ${q.respuesta}`, src: URL.createObjectURL(q.blob) }) : el("div", { className: "dib sin", textContent: q.falta ? "Sin dibujo" : "Se dibuja al generar esta parte" });
  return el("article", { className: "pregunta" },
    el("h3", {}, el("span", {}, el("b", { className: "letra", textContent: q.letra }), tipo), el("button", { textContent: "Cambiar pregunta", onclick: () => otra(i) })),
    el("div", {}, foto, el("button", { textContent: "Cambiar imagen", onclick: () => abrirImagenes(i) })),
    el("div", {}, ...campo("pista", 100, "Pista"), ...campo("respuesta", 24, "Respuesta"),
      el("p", { className: "error", id: `err-${i}`, hidden: true }),
      ...(/^https:\/\//.test(q.fuentes) ? [el("p", { className: "hint" }, "Fuente: ", el("a", { href: q.fuentes, target: "_blank", rel: "noopener", textContent: `wiki de Harry Potter, ${decodeURIComponent(q.fuentes.split("/").pop()).replace(/_/g, " ")}` }))] : [])));
}

/** Revisa las partes pedidas. Si hay un error muestra esa parte. */
function validar(grupos) {
  if (!$("titulo").value.trim()) { $("revMsg").textContent = "Falta el título de la portada."; return false; }
  const todas = v.grupos.flatMap((g) => g.preguntas);
  const error = (q) => problemaRosco(q) || (todas.some((o) => o !== q && (mismaRespuesta(o, q) || repetida(o, q))) ? "Se repite con otra letra de esta rueda." : "");
  const mal = grupos.find((g) => g.preguntas.some(error));
  if (mal && mal !== grupo()) { v.actual = v.grupos.indexOf(mal); pintar(); }
  grupo().preguntas.forEach((q, i) => { const p = error(q); $(`err-${i}`).textContent = p; $(`err-${i}`).hidden = !p; });
  if (mal) $("revMsg").textContent = "Hay preguntas para corregir.";
  return !mal;
}

$("actualizar").onclick = async () => {
  if (!ocupado) hacer(grupo().url ? paraRehacer() : [grupo()]);
};
$("siguiente").onclick = async () => {
  if (ocupado) return;
  const g = siguiente();
  v.actual = v.grupos.indexOf(g); pintar(); mostrarRevision();
  await hacer([g]);
};

/** Guarda los cambios de esas partes, dibuja lo que falte y arma sus videos. */
async function hacer(cuales) {
  if (!validar(cuales)) return;
  trabajando(true); $("error").textContent = $("revMsg").textContent = ""; avance("Guardando los cambios…", 0);
  try {
    const abiertas = cuales.filter((g) => !g.listo).flatMap((g) => g.preguntas), titulo = $("titulo").value.trim();
    if (abiertas.length) await anotar(abiertas.map((q) => ({ ...paraHoja(q), estado: "En revisión", titulo })));
    const nuevas = cuales.filter((g) => !g.url), sinImagen = nuevas.flatMap((g) => g.preguntas).filter((q) => !q.img);
    if (sinImagen.length) v.motivo = await buscarImagenes(sinImagen, 0.02, 0.6);
    if (await armar(cuales, sinImagen.length ? 0.6 : 0)) $("revMsg").textContent = nuevas.length ? `Parte ${nuevas[0].n} generada. Revisala.` : cuales.length > 1 ? "Videos actualizados." : "Video actualizado.";
    pintar();
  } catch (e) { $("revMsg").textContent = e.message; pintar(); } finally { trabajando(false); }
}

$("confirmar").onclick = async () => {
  const g = grupo();
  if (ocupado || !validar([g])) return;
  trabajando(true); $("avance").hidden = true; $("revMsg").textContent = "Guardando…";
  try {
    const titulo = $("titulo").value.trim();
    await anotar(g.preguntas.map((q) => ({ ...paraHoja(q), estado: "Confirmada", titulo })));
    g.listo = true; botones(); $("bajar").click();
    const faltan = v.grupos.filter((x) => !x.listo).map((x) => x.n);
    $("revMsg").textContent = `${v.partes > 1 ? `Parte ${g.n} confirmada` : "Video confirmado"} y anotada en el Sheet.${faltan.length ? ` Faltan: ${faltan.join(", ")}.` : ""}`.replace("confirmado y anotada", "confirmado y anotado");
  } catch (e) { $("revMsg").textContent = `No se pudo confirmar. ${e.message}`; } finally { trabajando(false); }
};

$("descartar").onclick = async () => {
  if (ocupado || !confirm("¿Descartás las partes sin confirmar? Sus preguntas quedan disponibles para otra rueda.")) return;
  trabajando(true); $("avance").hidden = true;
  try {
    await anotar(v.grupos.filter((g) => !g.listo).flatMap((g) => g.preguntas).map((q) => ({ id: q.id, estado: "Banco" })));
    v = null; $("revision").hidden = true;
  } catch (e) { $("revMsg").textContent = e.message; } finally { trabajando(false); }
};

async function otra(i) {
  if (ocupado) return;
  const g = grupo(), vieja = g.preguntas[i];
  trabajando(true); $("revMsg").textContent = ""; esperar(`Buscando otra pregunta para la ${vieja.letra}…`, 0, 0.4, 20);
  try {
    const { pregunta } = await api({ accion: "otra", nivel: v.nivel, letra: vieja.letra, video: v.video, parte: g.n, partes: v.partes, titulo: $("titulo").value,
      enUso: v.grupos.flatMap((x) => x.preguntas).map(({ pista, respuesta }) => ({ pista, respuesta })) });
    await anotar([{ id: vieja.id, estado: "Descartada" }]);
    g.preguntas[i] = pregunta;
    v.motivo = await buscarImagenes([pregunta], 0.4, 0.98);
    pintar(); cambio();
  } catch (e) { $("revMsg").textContent = e.message; } finally { trabajando(false); }
}

$("faltantes").onclick = async () => {
  if (ocupado) return;
  const ps = v.grupos.flatMap((g) => g.preguntas).filter((q) => q.falta);
  trabajando(true); $("revMsg").textContent = "";
  try {
    v.motivo = await buscarImagenes(ps, 0, 1);
    for (const g of v.grupos) if (g.preguntas.some((q) => ps.includes(q) && q.img)) g.sucio = true;
    pintar(); if (ps.some((q) => q.img)) $("revMsg").textContent = "Los dibujos nuevos todavía no están en el video.";
  } catch (e) { $("revMsg").textContent = e.message; } finally { trabajando(false); }
};

$("titulo").oninput = () => v && cambio(true);

// ---------- música ----------

$("tema").replaceChildren(...TEMAS.map(([t, u]) => el("option", { value: u, textContent: t })), el("option", { value: "mia", textContent: "Subir mi música…" }), el("option", { value: "", textContent: "Sin música" }));
$("tema").onchange = () => {
  const t = $("tema").value;
  $("temaArchivo").hidden = t !== "mia"; $("escuchar").hidden = !t || t === "mia";
  if (t === "mia") { $("temaArchivo").value = ""; $("temaArchivo").click(); return; }
  v.musica = t || null;
  if (t) $("escuchar").src = t;
  cambio(true);
};
$("temaArchivo").onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  v.musica = f; $("escuchar").src = URL.createObjectURL(f); $("escuchar").hidden = false;
  cambio(true);
};

// ---------- cambiar imagen ----------

let cual = 0;
function abrirImagenes(i) {
  cual = i; $("imgMsg").textContent = ""; $("imgIA").hidden = !info.gemini; $("imgPedido").value = grupo().preguntas[i].dibujo || "";
  $("galeria").replaceChildren(...info.dibujos.map((d) => el("button", { ariaLabel: `Usar dibujo: ${d}`, onclick: () => cambiarImagen((q) => deLista(q, d)) }, el("img", { src: `/contenido/rosco/img/${d}.svg`, alt: "", loading: "lazy" }))));
  $("imagenes").showModal();
}
async function cambiarImagen(f, espera = "") {
  const controles = $("imagenes").querySelectorAll("button, input");
  $("imgMsg").textContent = espera; controles.forEach((b) => (b.disabled = true));
  try { await f(grupo().preguntas[cual]); pintar(); cambio(); $("imagenes").close(); }
  catch (e) { $("imgMsg").textContent = e.message || "No pude abrir esa imagen."; } finally { controles.forEach((b) => (b.disabled = false)); }
}
$("imgCerrar").onclick = () => $("imagenes").close();
$("imgDibujar").onclick = () => { const d = $("imgPedido").value.trim(); if (d) cambiarImagen((q) => dibujar(q, d), "Dibujando. Tarda alrededor de un minuto."); };
$("imgSubir").onchange = (e) => { const f = e.target.files[0]; if (f) cambiarImagen(async (q) => { await ponerImagen(q, f); q.imagen = "propia"; }); e.target.value = ""; };

// ---------- inicio ----------

addEventListener("beforeunload", (e) => { if (ocupado || v?.grupos.some((g) => !g.listo)) e.preventDefault(); });
if (!browserSupported()) $("unsupported").hidden = false;
$("niveles").replaceChildren(...Object.keys(NOMBRES).map((n, i) => el("label", { className: "ficha" }, el("input", { type: "radio", name: "nivel", value: n, checked: !i, onchange: reparto }), el("b", { textContent: NOMBRES[n] }), el("span", { textContent: `${NIVELES[n]} segundos por pregunta` }))));
$("partes").replaceChildren(...Array.from({ length: MAX_PARTES }, (_, i) => el("option", { value: i + 1, textContent: i ? `${i + 1} partes` : "1 parte" })));
$("partes").value = 5; $("partes").onchange = reparto; reparto();
try {
  [info] = await Promise.all([api(), loadFonts()]);
  $("claveCaja").hidden = !info.clave;
  $("estado").textContent = [info.gemini ? "Gemini conectado: crea preguntas y dibujos nuevos." : "Gemini no está conectado: uso las preguntas del banco.", info.hoja ? "Sheet conectado." : "Para usar esta sección hay que conectar el Sheet."].join(" ");
  if (info.hoja) { if (!info.clave) verPendientes(); else $("clave").onchange = verPendientes; }
} catch (e) { $("error").textContent = `No pude abrir la sección. ${e.message}`; }
puedeGenerar();
