import { TriviaRenderer, loadFonts, NIVELES, FPS } from "./engine.js";
import { listDriveFolder, fetchDriveFiles, buildProject, listReady, fetchReady, parseCSV, decodeImage, typed, IMG_EXT, AUDIO_EXT } from "./sources.js";
import { browserSupported, mixAudio, encodeMP4 } from "./encode.js";

const $ = (id) => document.getElementById(id);
// Cada dirección es un tipo de video: /clasica o /serie
const TIPOS = {
  clasica: { nombre: "Trivia clásica", musica: "/assets/audio/musica.mp3", musicaNombre: "tema de Hedwig (por defecto)" },
  serie: { nombre: "Trivia de la serie", musica: "/assets/audio/musica-serie.mp3", musicaNombre: "tema original de la serie de trivias (por defecto)", preparados: true },
};
const TIPO = location.pathname.replace(/\/+$/, "").endsWith("/serie") ? "serie" : "clasica";
const CONF = TIPOS[TIPO];
document.body.dataset.tema = TIPO;
document.title = CONF.nombre;
$("pagina").textContent = CONF.nombre;

const DEFAULTS = {
  music: CONF.musica,
  sounds: { opcion: "/assets/audio/opcion.wav", correcto: "/assets/audio/correcto.mp3", tick: "/assets/audio/tick.wav" },
  musicVol: 1, fadeOut: 3, sfxVol: 1,
};

let files = [];          // [{name, blob}]
let project = null;      // resultado de buildProject
let decoded = null;      // imágenes ya decodificadas
let renderer = null;
let abort = null;
let lastUrl = null;

const pctx = $("preview").getContext("2d");

// ---------- material ----------

function addFiles(list) {
  for (const f of list) {
    const i = files.findIndex((x) => x.name === f.name);
    if (i >= 0) files[i] = f; else files.push(f);
  }
  refreshProject();
}

async function refreshProject() {
  $("error").hidden = true;
  const checks = $("checks"), thumbs = $("thumbs");
  checks.innerHTML = ""; thumbs.innerHTML = "";
  $("status").hidden = !files.length;
  project = null; decoded = null; renderer = null; updateGen();
  if (!files.length) return;
  const li = (cls, txt) => { const e = document.createElement("li"); e.className = cls; e.textContent = txt; checks.append(e); };
  try {
    project = await buildProject(files);
  } catch (e) {
    li("bad", e.message);
    const imgs = files.filter((f) => IMG_EXT.some((x) => f.name.toLowerCase().endsWith(x))).length;
    li(imgs ? "ok" : "warn", `${imgs} imágenes cargadas`);
    return;
  }
  li("ok", `${project.preguntas.length} preguntas`);
  const conImg = project.preguntas.filter((q) => q.imagenFile).length;
  li(conImg === project.preguntas.length ? "ok" : "warn", `${conImg} de ${project.preguntas.length} respuestas con imagen`);
  li(project.portada ? "ok" : "warn", project.portada ? `Portada: ${project.portada.name}` : "Sin portada");
  for (const a of project.avisos) li("warn", a);
  $("musicInfo").textContent = project.musica ? `Música: ${project.musica.name} (de la carpeta).` : `Música: ${CONF.musicaNombre}.`;

  const thumb = async (f, cap) => {
    const fig = document.createElement("figure");
    const img = document.createElement("img"); img.src = URL.createObjectURL(typed(f));
    const c = document.createElement("figcaption"); c.textContent = cap;
    fig.append(img, c); thumbs.append(fig);
  };
  if (project.portada) thumb(project.portada, "Portada");
  project.preguntas.forEach((q, i) => q.imagenFile && thumb(q.imagenFile, `Resp. ${i + 1}`));

  // decodificar imágenes una sola vez
  const dec = async (f) => (f ? decodeImage(typed(f)) : null);
  decoded = {
    portada: await dec(project.portada),
    imgs: await Promise.all(project.preguntas.map((q) => dec(q.imagenFile))),
  };
  rebuild();
}

$("driveBtn").onclick = async () => {
  const link = $("driveLink").value.trim();
  if (!link) return;
  const btn = $("driveBtn");
  btn.disabled = true; btn.textContent = "Cargando…";
  try {
    if (/\/file\/d\/|spreadsheets\/d\/|[?&]id=/.test(link) && !/folders\//.test(link)) {
      const r = await fetch(`/api/drive?file=${encodeURIComponent(link)}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`);
      let name = decodeURIComponent(r.headers.get("X-File-Name") || "");
      if (!name) name = /spreadsheets/.test(link) ? "hoja.csv" : "archivo";
      addFiles([{ name, blob: await r.blob() }]);
    } else {
      const items = await listDriveFolder(link);
      if (!items.length) throw new Error("La carpeta está vacía o no es pública.");
      const got = await fetchDriveFiles(items, (d, n) => (btn.textContent = `Bajando ${d}/${n}…`));
      addFiles(got);
    }
    $("driveLink").value = "";
  } catch (e) {
    showError(e.message);
  } finally {
    btn.disabled = false; btn.textContent = "Cargar";
  }
};

const accept = (f) => {
  const n = f.name.toLowerCase();
  return n.endsWith(".csv") || IMG_EXT.some((x) => n.endsWith(x)) || AUDIO_EXT.some((x) => n.endsWith(x));
};
$("pickDir").onchange = (e) => addFiles([...e.target.files].filter(accept).map((f) => ({ name: f.name, blob: f })));
$("pickFiles").onchange = (e) => addFiles([...e.target.files].filter(accept).map((f) => ({ name: f.name, blob: f })));
$("clearBtn").onclick = () => { files = []; $("sheet").hidden = true; refreshProject(); };

const drop = $("drop");
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = async (e) => {
  e.preventDefault(); drop.classList.remove("over");
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) {
      const f = await new Promise((r, j) => entry.file(r, j));
      if (accept(f)) out.push({ name: f.name, blob: f });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch;
      do { batch = await new Promise((r, j) => reader.readEntries(r, j)); for (const en of batch) await walk(en); } while (batch.length);
    }
  };
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length) for (const en of entries) await walk(en);
  else for (const f of e.dataTransfer.files) if (accept(f)) out.push({ name: f.name, blob: f });
  addFiles(out);
};

// ---------- videos preparados ----------

async function initReady() {
  if (!CONF.preparados) return;
  $("ready").hidden = false;
  try {
    const videos = await listReady(TIPO);
    $("readyList").replaceChildren(...videos.map((v) => {
      const b = document.createElement("button");
      b.className = "ready-item";
      const t = document.createElement("b"); t.textContent = v.titulo;
      const s = document.createElement("span"); s.textContent = `${v.episodios} · nivel ${v.nivel}`;
      b.append(t, s);
      b.onclick = () => loadReady(v, b);
      return b;
    }));
    if (!videos.length) $("readyList").textContent = "Todavía no hay videos preparados.";
  } catch (e) { $("readyList").textContent = e.message; }
}

async function loadReady(v, btn) {
  document.querySelectorAll(".ready-item").forEach((b) => b.classList.toggle("on", b === btn));
  try {
    files = await fetchReady(TIPO, v);
    $("titulo").value = v.titulo; $("subtitulo").value = v.subtitulo || "";
    $("nivel").value = v.nivel; $("segundos").value = NIVELES[v.nivel];
    $("scrub").value = 0;
    await refreshProject();
    const csv = files.find((f) => f.name.endsWith(".csv"));
    const rows = parseCSV(await csv.blob.text());
    $("sheetRows").replaceChildren(...rows.map((r, i) => {
      const li = document.createElement("li");
      const q = document.createElement("b"); q.textContent = r.pregunta;
      const a = document.createElement("span"); a.textContent = `${r.correcta}) ${r[`opcion_${r.correcta.toLowerCase()}`]} · episodio ${r.episodio}`;
      const f = document.createElement("span"); f.className = "src";
      (r.fuentes || "").split(/\s+/).filter((u) => /^https:\/\//.test(u)).forEach((u) => {
        const l = document.createElement("a"); l.href = u; l.target = "_blank"; l.rel = "noopener"; l.textContent = new URL(u).hostname.replace("www.", ""); f.append(l);
      });
      li.append(q, a, f); return li;
    }));
    $("sheetDl").href = `/contenido/${TIPO}/${v.id}/${csv.name}`; $("sheetDl").download = `${v.id}.csv`;
    $("sheet").hidden = false;
  } catch (e) { showError(e.message); }
}

// ---------- datos del video ----------

$("nivel").onchange = () => { $("segundos").value = NIVELES[$("nivel").value]; rebuildSoon(); };
$("segundos").oninput = rebuildSoon;
$("titulo").oninput = rebuildSoon;
$("subtitulo").oninput = rebuildSoon;

let timer = null;
function rebuildSoon() { clearTimeout(timer); timer = setTimeout(rebuild, 350); }

function rebuild() {
  if (!project || !decoded) return;
  renderer = new TriviaRenderer({
    tema: TIPO,
    portadaTitulo: $("titulo").value.trim(),
    portadaSubtitulo: $("subtitulo").value.trim(),
    nivel: $("nivel").value,
    segundos: Math.max(1, parseFloat($("segundos").value) || NIVELES[$("nivel").value]),
    portada: decoded.portada,
    preguntas: project.preguntas.map((q, i) => ({ pregunta: q.pregunta, opciones: q.opciones, correcta: q.correcta, img: decoded.imgs[i] })),
  });
  const scrub = $("scrub");
  scrub.max = renderer.totalFrames - 1;
  if (+scrub.value > +scrub.max) scrub.value = 0;
  if (+scrub.value === 0) scrub.value = renderer.frameAt("Portada", 2.9);
  drawPreview();
  updateGen();
}

function drawPreview() {
  if (!renderer) return;
  const f = +$("scrub").value;
  renderer.drawFrame(pctx, f);
  const s = f / FPS, tot = renderer.duration;
  $("scrubInfo").textContent = `${s.toFixed(1)} s de ${tot.toFixed(1)} s`;
}
$("scrub").oninput = drawPreview;
document.querySelectorAll("[data-jump]").forEach((b) => (b.onclick = () => {
  if (!renderer) return;
  $("scrub").value = renderer.frameAt(b.dataset.jump, +b.dataset.t);
  drawPreview();
}));

function updateGen() {
  const ok = !!renderer && $("titulo").value.trim().length > 0 && browserSupported();
  $("genBtn").disabled = !ok || !!abort;
  $("genBtn").title = !renderer ? "Primero cargá el material" : !$("titulo").value.trim() ? "Escribí el título de la portada" : "";
}
$("titulo").addEventListener("input", updateGen);

// ---------- generar ----------

function showError(msg) { $("error").textContent = msg; $("error").hidden = false; }

function slug(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "").toLowerCase().slice(0, 60) || "trivia";
}

$("genBtn").onclick = async () => {
  if (!renderer) return;
  rebuild();
  $("error").hidden = true; $("result").hidden = true; $("progress").hidden = false;
  abort = new AbortController(); updateGen();
  const prog = (p, t) => { $("barFill").style.width = `${(p * 100).toFixed(1)}%`; $("progText").textContent = t; };
  try {
    prog(0, "Mezclando la música y los sonidos…");
    const audio = await mixAudio({
      total: renderer.duration, music: project.musica?.blob || DEFAULTS.music, musicVol: DEFAULTS.musicVol, fadeOut: DEFAULTS.fadeOut,
      sounds: DEFAULTS.sounds, events: renderer.events, sfxVol: DEFAULTS.sfxVol,
    });
    const blob = await encodeMP4(renderer, audio, { onProgress: prog, signal: abort.signal });
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    $("video").src = lastUrl;
    $("download").href = lastUrl;
    $("download").download = `trivia_${TIPO === "serie" ? "serie_" : ""}${slug($("titulo").value)}.mp4`;
    $("download").textContent = `Descargar MP4 (${(blob.size / 1e6).toFixed(1)} MB)`;
    $("result").hidden = false;
    window.__lastVideo = blob; // para pruebas
  } catch (e) {
    if (e.name !== "AbortError") showError(`No se pudo generar el video: ${e.message}`);
  } finally {
    $("progress").hidden = true; abort = null; updateGen();
  }
};
$("cancelBtn").onclick = () => abort?.abort();

// ---------- inicio ----------

if (!browserSupported()) $("unsupported").hidden = false;
$("musicInfo").textContent = `Música: ${CONF.musicaNombre}.`;
initReady();
await loadFonts();
pctx.fillStyle = TIPO === "serie" ? "#0a2a24" : "#0c1632"; pctx.fillRect(0, 0, 1080, 1920);
pctx.fillStyle = "#a8a3b8"; pctx.font = "600 52px system-ui"; pctx.textAlign = "center";
pctx.fillText("Cargá el material", 540, 940);
pctx.fillText("para ver la vista previa", 540, 1010);
