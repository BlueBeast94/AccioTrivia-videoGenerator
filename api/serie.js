// Función de Vercel de la trivia de la serie.
//   GET  /api/serie                                    -> episodios, estado de las conexiones
//   POST /api/serie { accion: "preguntas", nivel, episodios, cuantas, titulo } -> preguntas nuevas, ya anotadas en el Sheet
//   POST /api/serie { accion: "pendientes" }           -> videos que quedaron sin confirmar
//   POST /api/serie { accion: "guardar", preguntas }   -> actualiza el Sheet (confirmar, corregir, descartar)
//   POST /api/serie { accion: "dibujo", descripcion }  -> un dibujo SVG nuevo
// Variables de entorno: GEMINI_API_KEY, PLANILLA_URL y, si se quiere, CLAVE para que nadie más use la página.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../js/sources.js";
import { NIVELES_SERIE, POR_VIDEO, parecidas, problema, respuesta } from "../js/preguntas.js";
import { episodios, resumenes } from "../servidor/fuentes.js";
import { crearPreguntas, dibujar, hayGemini } from "../servidor/gemini.js";
import { guardarHoja, hayHoja, leerHoja, limpiar } from "../servidor/hoja.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "contenido", "serie");
const ESTADOS = ["Banco", "En revisión", "Confirmada", "Descartada"];
const DIA = 24 * 3600e3;
class Aviso extends Error {}

const banco = async () => parseCSV(await fs.readFile(path.join(DIR, "banco.csv"), "utf8")).map((q) => ({ ...q, episodio: +q.episodio, dibujo: "" }));
const listaDibujos = async () => (await fs.readdir(path.join(DIR, "img"))).filter((f) => f.endsWith(".svg") && f !== "portada.svg").map((f) => f.slice(0, -4));

// Libre = está en el banco, o quedó sin confirmar en un video abandonado hace más de un día.
const libre = (q) => q.estado === "Banco" || (q.estado === "En revisión" && Date.now() - Date.parse(q.fecha) > DIA);

function mezclar(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Suma a "elegidas" hasta llegar a n: reparte episodios y evita repetir dibujo o tema. */
function completar(elegidas, candidatas, n) {
  const quedan = mezclar(candidatas);
  while (elegidas.length < n) {
    const sirven = quedan.filter((q) => !elegidas.some((e) => e.id === q.id || parecidas(e, q)));
    if (!sirven.length) break;
    const costo = (q) => elegidas.filter((e) => e.episodio === q.episodio).length + (q.imagen && elegidas.some((e) => e.imagen === q.imagen) ? 10 : 0);
    elegidas.push(sirven.reduce((m, q) => (costo(q) < costo(m) ? q : m)));
  }
  return elegidas;
}

async function preguntas({ nivel, episodios: pedidos, cuantas, titulo, video, previas, enUso }) {
  if (!NIVELES_SERIE.includes(nivel)) throw new Aviso("Elegí la dificultad.");
  const n = cuantas === 1 ? 1 : POR_VIDEO;
  const eps = (await episodios()).filter((e) => e.alAire && Array.isArray(pedidos) && pedidos.includes(e.numero));
  if (!eps.length) throw new Aviso("Elegí al menos un episodio que ya haya salido.");
  const nums = eps.map((e) => e.numero);

  // 1. El Sheet manda: si está conectado y no responde, no se genera nada, para no repetir.
  const hoja = hayHoja() ? await leerHoja() : (Array.isArray(previas) ? previas.slice(0, 5000) : []);
  const ids = new Set(hoja.map((q) => q.id));
  const usadas = hoja.filter((q) => !libre(q));
  const base = (await banco()).filter((q) => !ids.has(q.id));
  const sirve = (q) => q.nivel === nivel && nums.includes(+q.episodio) && !usadas.some((u) => parecidas(u, q)) && !(Array.isArray(enUso) && enUso.includes(q.id));
  const reserva = [...hoja.filter(libre), ...base].map((q) => ({ ...q, episodio: +q.episodio })).filter(sirve);

  // 2. Preguntas nuevas con Gemini. Para cambiar una sola alcanza con el banco, si hay.
  const avisos = [];
  let nuevas = [];
  if (!hayGemini()) avisos.push("Gemini todavía no está conectado: usé preguntas del banco.");
  else if (n > 1 || !reserva.length) {
    try {
      const fuentes = await resumenes(eps);
      for (const e of eps) if (new Set(fuentes.filter((f) => f.episodio === e.numero).map((f) => f.sitio)).size < 2) avisos.push(`Todavía no hay dos resúmenes del episodio ${e.numero}, así que no hice preguntas nuevas de ese.`);
      const con = nums.filter((x) => new Set(fuentes.filter((f) => f.episodio === x).map((f) => f.sitio)).size >= 2);
      if (con.length) nuevas = (await crearPreguntas({ nivel, eps: con, fuentes, previas: [...hoja, ...base], dibujos: await listaDibujos(), cuantas: 12 }))
        .map((q) => ({ ...q, id: `e${String(q.episodio).padStart(2, "0")}-${crypto.randomUUID().slice(0, 8)}` }));
    } catch (e) {
      console.error(e);
      avisos.push(`No pude crear preguntas nuevas: ${e instanceof SyntaxError ? "Gemini respondió mal" : e.message}.`);
    }
  }

  // 3. Primero las nuevas; si no alcanzan, se completa con el banco. Lo que sobra queda guardado para otro video.
  const elegidas = completar(completar([], nuevas, n), reserva, n);
  if (elegidas.length < n) throw new Aviso([...avisos, "No quedan preguntas sin usar para esta dificultad y estos episodios."].join(" "));
  const deBanco = elegidas.filter((q) => !nuevas.includes(q)).length;
  if (deBanco && nuevas.length) avisos.push(`${elegidas.length - deBanco} preguntas nuevas y ${deBanco} del banco.`);
  const orden = n > 1 ? mezclar(elegidas) : elegidas;
  const numero = n === 1 && Number.isInteger(video) ? video : "nuevo";
  const filas = [
    ...orden.map((q) => ({ ...limpiar(q), estado: "En revisión", video: numero, titulo: String(titulo || "").slice(0, 90) })),
    ...nuevas.filter((q) => !elegidas.includes(q)).map((q) => ({ ...limpiar(q), estado: "Banco", video: "", titulo: "" })),
  ];
  let num = numero;
  if (hayHoja()) {
    const g = await guardarHoja(filas);
    if (g.repetidas.some((id) => orden.some((q) => q.id === id))) throw new Aviso("Una de las preguntas ya estaba en el Sheet. Probá de nuevo.");
    if (numero === "nuevo") num = g.video;
  }
  return { video: num, preguntas: filas.slice(0, n), guardar: filas, nuevas: nuevas.length, avisos };
}

/** Videos generados que no se confirmaron ni se descartaron. */
async function pendientes() {
  const videos = new Map();
  if (hayHoja()) for (const q of await leerHoja()) if (q.estado === "En revisión" && q.video) videos.set(q.video, [...(videos.get(q.video) || []), limpiar({ ...q, episodio: +q.episodio })]);
  return { videos: [...videos].filter(([, ps]) => ps.length === POR_VIDEO).map(([video, ps]) => ({ video, nivel: ps[0].nivel, titulo: ps[0].titulo, preguntas: ps })) };
}

async function guardar({ preguntas: lista }) {
  if (!Array.isArray(lista) || !lista.length || lista.length > 20) throw new Aviso("No hay nada para guardar.");
  for (const q of lista) {
    if (!/^e\d\d-[\w-]{1,40}$/.test(q?.id) || !ESTADOS.includes(q.estado)) throw new Aviso("Hay una pregunta que no es válida.");
    const p = q.pregunta === undefined ? null : problema(q);
    if (p) throw new Aviso(p);
  }
  if (!hayHoja()) return { conectada: false };
  const filas = lista.map(limpiar);
  for (const f of filas) if (f.estado === "Banco") f.video = "";
  const { repetidas } = await guardarHoja(filas);
  if (repetidas.length) throw new Aviso("Una de las preguntas quedó igual a otra que ya está en el Sheet. Cambiala antes de confirmar.");
  return { conectada: true };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const clave = process.env.CLAVE;
  try {
    if (req.method !== "POST") return res.status(200).json({ episodios: await episodios(), gemini: hayGemini(), hoja: hayHoja(), clave: !!clave, dibujos: await listaDibujos() });
    if (clave && req.headers["x-clave"] !== encodeURIComponent(clave)) return res.status(401).json({ error: "La clave no es correcta." });
    const b = req.body || {};
    if (b.accion === "preguntas") return res.status(200).json(await preguntas(b));
    if (b.accion === "pendientes") return res.status(200).json(await pendientes());
    if (b.accion === "guardar") return res.status(200).json(await guardar(b));
    if (b.accion === "dibujo") {
      if (!hayGemini()) throw new Aviso("Para dibujar hace falta conectar Gemini.");
      const d = String(b.descripcion || "").trim().slice(0, 200);
      if (!d) throw new Aviso("Escribí qué querés que dibuje.");
      return res.status(200).json({ svg: await dibujar(d, await fs.readFile(path.join(DIR, "img", "torta.svg"), "utf8")) });
    }
    res.status(400).json({ error: "Pedido desconocido." });
  } catch (e) {
    if (!(e instanceof Aviso)) console.error(e);
    res.status(e instanceof Aviso ? 422 : 502).json({ error: e.message });
  }
}
