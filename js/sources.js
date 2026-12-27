// Material del video: viene de una carpeta de Google Drive (link) o de archivos subidos/arrastrados.
// Todo termina como una lista de { name, blob }.

export const IMG_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"];
export const AUDIO_EXT = [".mp3", ".wav", ".m4a", ".aac", ".ogg"];

const ext = (n) => (n.match(/\.[^.]+$/) || [""])[0].toLowerCase();
const stem = (n) => n.replace(/\.[^.]+$/, "");
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_\-]/g, "");
const respNum = (s) => { const m = s.match(/^\s*(?:respuesta|resp|r|p)\s*_?(\d+)/i); return m ? +m[1] : null; };

// ---------- Google Drive (a través de /api/drive) ----------

export async function listDriveFolder(link) {
  const r = await fetch(`/api/drive?folder=${encodeURIComponent(link)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j.items;
}

export async function fetchDriveFiles(items, onProgress) {
  const wanted = items.filter((i) => (i.kind === "file" && (IMG_EXT.includes(ext(i.name)) || AUDIO_EXT.includes(ext(i.name)) || ext(i.name) === ".csv"))
    || i.kind === "sheet");
  const out = [];
  let done = 0;
  await Promise.all(wanted.map(async (i) => {
    const url = i.kind === "sheet" ? `/api/drive?sheet=${i.id}` : `/api/drive?file=${i.id}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`No pude bajar "${i.name}" del Drive.`);
    const blob = await r.blob();
    out.push({ name: i.kind === "sheet" ? `${i.name}.csv` : i.name, blob });
    onProgress?.(++done, wanted.length);
  }));
  return out;
}

// ---------- Videos ya preparados (carpeta contenido/ del sitio) ----------

export async function listReady(tipo) {
  const r = await fetch(`/contenido/${tipo}/index.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error("No pude leer la lista de videos preparados.");
  return (await r.json()).videos;
}

export async function fetchReady(tipo, video) {
  return Promise.all(video.archivos.map(async (name) => {
    const r = await fetch(`/contenido/${tipo}/${video.id}/${name}`, { cache: "no-cache" });
    if (!r.ok) throw new Error(`No pude abrir "${name}".`);
    return { name, blob: await r.blob() };
  }));
}

// ---------- CSV ----------

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/)[0];
  const delim = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, k) => [h, (r[k] || "").trim()])));
}

// ---------- Armar el proyecto a partir de los archivos ----------

/** files: [{name, blob}] -> { preguntas, portada, musica, avisos } */
export async function buildProject(files) {
  const avisos = [];
  const csvs = files.filter((f) => ext(f.name) === ".csv");
  const imgs = files.filter((f) => IMG_EXT.includes(ext(f.name)));
  const audios = files.filter((f) => AUDIO_EXT.includes(ext(f.name)));
  if (!csvs.length) throw new Error("No encontré el CSV con las preguntas.");
  if (csvs.length > 1) avisos.push(`Hay ${csvs.length} CSV; uso "${csvs[0].name}".`);
  const rows = parseCSV(await csvs[0].blob.text());

  const byStem = new Map(imgs.map((f) => [norm(stem(f.name)), f]));
  const byNum = new Map();
  for (const f of imgs) { const n = respNum(stem(f.name)); if (n != null && !byNum.has(n)) byNum.set(n, f); }

  const preguntas = [];
  rows.forEach((r, i) => {
    if (!r.pregunta) return;
    const opciones = ["a", "b", "c", "d"].map((l) => r[`opcion_${l}`] || "");
    while (opciones.length && !opciones[opciones.length - 1]) opciones.pop();
    const letra = (r.correcta || "").trim().toUpperCase()[0];
    const correcta = "ABCD".indexOf(letra);
    if (correcta < 0 || correcta >= opciones.length) throw new Error(`Pregunta ${i + 1}: la columna "correcta" dice "${r.correcta}" (tiene que ser A, B, C o D).`);
    const nombre = r.imagen || "";
    const n = preguntas.length + 1;
    let img = nombre ? byStem.get(norm(IMG_EXT.includes(ext(nombre)) ? stem(nombre) : nombre)) : null;
    if (!img) img = byNum.get(respNum(nombre) ?? n) || null;
    if (!img) avisos.push(`Pregunta ${n}: no encontré su imagen${nombre ? ` ("${nombre}")` : ""}.`);
    preguntas.push({ pregunta: r.pregunta, opciones, correcta, imagenFile: img });
  });
  if (!preguntas.length) throw new Error("El CSV no tiene preguntas.");

  const usadas = new Set(preguntas.map((q) => q.imagenFile).filter(Boolean));
  let portada = imgs.find((f) => /portada|cover/i.test(f.name))
    || imgs.find((f) => !usadas.has(f) && respNum(stem(f.name)) == null)
    || null;
  if (!portada) avisos.push("No encontré la portada (un archivo que diga \"portada\").");
  return { preguntas, portada, musica: audios[0] || null, avisos };
}

// ---------- Imágenes (también GIF / WEBP animados) ----------

/** Devuelve { frames: [ImageBitmap], durs: [segundos] } */
export async function decodeImage(blob) {
  const type = blob.type || "";
  if (/svg/.test(type)) { // el navegador no pasa SVG a bitmap directo: se dibuja primero en un canvas
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image(); im.src = url; await im.decode();
      const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      return { frames: [await createImageBitmap(c)], durs: [1] };
    } finally { URL.revokeObjectURL(url); }
  }
  if ("ImageDecoder" in window && /gif|webp/.test(type)) {
    try {
      const dec = new ImageDecoder({ data: blob.stream(), type });
      await dec.tracks.ready;
      const n = dec.tracks.selectedTrack.frameCount;
      if (n > 1) {
        const frames = [], durs = [];
        for (let k = 0; k < n; k++) {
          const { image } = await dec.decode({ frameIndex: k });
          durs.push(Math.max(0.02, (image.duration || 100000) / 1e6));
          frames.push(await createImageBitmap(image));
          image.close();
        }
        dec.close();
        return { frames, durs };
      }
      dec.close();
    } catch (e) { /* si falla, se usa como imagen fija */ }
  }
  return { frames: [await createImageBitmap(blob)], durs: [1] };
}

/** Le pone el tipo correcto al blob según la extensión (Drive a veces manda octet-stream). */
export function typed(file) {
  const map = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" };
  const t = map[ext(file.name)];
  return t && file.blob.type !== t ? new Blob([file.blob], { type: t }) : file.blob;
}
