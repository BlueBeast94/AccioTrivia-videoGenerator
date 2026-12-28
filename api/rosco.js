// Función de Vercel del rosco (preguntas de la A a la Z). Usa las mismas variables que api/serie.js.
//   GET  /api/rosco                                              -> estado de las conexiones y dibujos del sitio
//   POST /api/rosco { accion: "preguntas", nivel, partes, titulo } -> 27 preguntas, ya anotadas en el Sheet
//   POST /api/rosco { accion: "otra", nivel, letra, ... }        -> otra pregunta para una letra
//   POST /api/rosco { accion: "pendientes" }                     -> roscos con partes sin confirmar
//   POST /api/rosco { accion: "guardar", preguntas }             -> confirmar, corregir o descartar
//   POST /api/rosco { accion: "dibujos", respuestas }            -> dibujos que ya están hechos
//   POST /api/rosco { accion: "dibujo", respuesta, descripcion } -> un dibujo nuevo, que queda guardado
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../js/sources.js";
import { NIVELES_SERIE, normal } from "../js/preguntas.js";
import { ABECEDARIO, MAX_PARTES, mismaRespuesta, nombreDibujo, partir, problemaRosco, repetida } from "../js/letras.js";
import { dibujar, hayGemini } from "../servidor/gemini.js";
import { crearRosco } from "../servidor/rosco.js";
import { enlace } from "../servidor/wiki.js";
import { guardarDibujo, guardarRosco, hayHoja, leerDibujos, leerRosco, limpiarRosco } from "../servidor/hoja.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "contenido", "rosco");
const ESTADOS = ["Banco", "En revisión", "Confirmada", "Descartada"];
const ESPERA = 14 * 24 * 3600e3; // un rosco se puede publicar de a una parte por día
class Aviso extends Error {}

const banco = async () => parseCSV(await fs.readFile(path.join(DIR, "banco.csv"), "utf8")).map(({ fuente, ...q }) => ({ ...q, fuentes: enlace(fuente) }));
const listaDibujos = async () => (await fs.readdir(path.join(DIR, "img"))).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
/** Los que sirven para cualquier pregunta. Los hechos para una respuesta del banco no se le ofrecen a Gemini. */
const dibujosGenerales = async () => { const propios = new Set((await banco()).map((q) => nombreDibujo(q.respuesta))); return (await listaDibujos()).filter((d) => !propios.has(d)); };
const libre = (q) => q.estado === "Banco" || (q.estado === "En revisión" && Date.now() - Date.parse(q.fecha) > ESPERA);
const clave = (respuesta) => normal(respuesta).slice(0, 60);

/** Una pregunta por letra, sin repetir respuestas. Empieza por las letras con menos para elegir. */
function elegir(letras, candidatas, usadas, nivel, tomadas = []) {
  const out = new Map();
  const de = new Map(letras.map((l) => [l, candidatas.filter((q) => q.letra === l)]));
  const costo = (q) => (q.nivel === nivel ? 0 : 10) + (usadas.some((u) => mismaRespuesta(u, q)) ? 3 : 0) + Math.random();
  for (const l of [...letras].sort((a, b) => de.get(a).length - de.get(b).length)) {
    const ya = [...tomadas, ...out.values()];
    const sirven = de.get(l).filter((q) => !ya.some((o) => mismaRespuesta(o, q) || repetida(o, q))).map((q) => [costo(q), q]).sort((a, b) => a[0] - b[0]);
    if (sirven.length) out.set(l, sirven[0][1]);
  }
  return out;
}

/** Lo que se puede usar: el Sheet manda. Si no responde no se genera nada, para no repetir. */
async function material() {
  if (!hayHoja()) throw new Aviso("Para usar esta sección hay que conectar el Sheet.");
  const hoja = await leerRosco(), ids = new Set(hoja.map((q) => q.id));
  const usadas = hoja.filter((q) => !libre(q)), base = (await banco()).filter((q) => !ids.has(q.id));
  return { usadas, todas: [...hoja, ...base], reserva: [...hoja.filter(libre), ...base].filter((q) => !usadas.some((u) => repetida(u, q))) };
}

async function nuevas(datos, avisos) {
  if (!hayGemini()) { avisos.push("Gemini no está conectado: usé preguntas del banco."); return []; }
  try {
    const r = await crearRosco({ ...datos, dibujos: await dibujosGenerales(), fin: Date.now() + 230000 });
    const [escritas, formato, wiki, aprobadas] = r.cuenta;
    avisos.push(`Gemini escribió ${escritas} preguntas: ${formato} cumplen las reglas, ${wiki} figuran en la wiki y ${aprobadas} pasaron la revisión.`);
    if (r.fallo) avisos.push(`Para algunas letras no pude crear preguntas nuevas: ${r.fallo}.`);
    return r.preguntas.map((q) => ({ ...q, id: `r${crypto.randomUUID().slice(0, 12)}` }));
  } catch (e) {
    console.error(e);
    avisos.push(`No pude crear preguntas nuevas: ${e instanceof SyntaxError ? "Gemini respondió mal" : e.message}.`);
    return [];
  }
}

const aBanco = (q) => ({ ...limpiarRosco(q), estado: "Banco", video: "", parte: "", partes: "", titulo: "" });

async function preguntas({ nivel, partes, titulo }) {
  if (!NIVELES_SERIE.includes(nivel)) throw new Aviso("Elegí la dificultad.");
  if (!Number.isInteger(partes) || partes < 1 || partes > MAX_PARTES) throw new Aviso("Elegí en cuántas partes va el video.");
  const { usadas, todas, reserva } = await material(), avisos = [];
  // Solo se crean para las letras con menos de dos guardadas: así el banco se llena solo y no se gasta el límite de Gemini.
  const faltan = ABECEDARIO.filter((l) => reserva.filter((q) => q.letra === l && q.nivel === nivel).length < 2);
  const creadas = faltan.length ? await nuevas({ nivel, letras: faltan, previas: todas }, avisos) : [];
  const elegidas = elegir(ABECEDARIO, creadas, usadas, nivel);
  for (const [l, q] of elegir(ABECEDARIO.filter((x) => !elegidas.has(x)), reserva, usadas, nivel, [...elegidas.values()])) elegidas.set(l, q);
  const sin = ABECEDARIO.filter((l) => !elegidas.has(l));
  if (sin.length) throw new Aviso([...avisos, `No quedan preguntas sin usar para: ${sin.join(", ")}. Probá de nuevo en un rato.`].join(" "));
  const otroNivel = [...elegidas.values()].filter((q) => q.nivel !== nivel).map((q) => q.letra);
  if (otroNivel.length) avisos.push(`${otroNivel.length > 6 ? `Para ${otroNivel.length} letras` : `Para ${otroNivel.join(", ")}`} no quedaban preguntas de esta dificultad y usé de otra.`);
  const usaNuevas = [...elegidas.values()].filter((q) => creadas.includes(q)).length;
  avisos.push(`${usaNuevas} preguntas recién creadas y ${ABECEDARIO.length - usaNuevas} del banco.`);

  const filas = partir(partes).flatMap((letras, i) => letras.map((l) => ({
    ...limpiarRosco({ ...elegidas.get(l), nivel: elegidas.get(l).nivel }), estado: "En revisión", video: "nuevo", parte: i + 1, partes, titulo: String(titulo || "").slice(0, 60),
  })));
  const { video, repetidas } = await guardarRosco([...filas, ...creadas.filter((q) => ![...elegidas.values()].includes(q)).map(aBanco)]);
  if (repetidas.some((id) => filas.some((q) => q.id === id))) throw new Aviso("Una de las preguntas ya estaba en el Sheet. Probá de nuevo.");
  return { video, nivel, partes, preguntas: filas.map((q) => ({ ...q, video })), avisos };
}

async function otra({ nivel, letra, video, parte, partes, titulo, enUso }) {
  if (!NIVELES_SERIE.includes(nivel) || !ABECEDARIO.includes(letra) || ![video, parte, partes].every(Number.isInteger)) throw new Aviso("Pedido incompleto.");
  const { usadas, todas, reserva } = await material(), avisos = [];
  const tomadas = Array.isArray(enUso) ? enUso.slice(0, 27).map((q) => ({ pista: String(q?.pista ?? ""), respuesta: String(q?.respuesta ?? "") })) : [];
  let creadas = [], q = elegir([letra], reserva.filter((x) => x.nivel === nivel), usadas, nivel, tomadas).get(letra);
  if (!q) {
    creadas = await nuevas({ nivel, letras: [letra], previas: todas }, avisos);
    q = elegir([letra], [...creadas, ...reserva], usadas, nivel, tomadas).get(letra);
  }
  if (!q) throw new Aviso([...avisos, `No encontré otra pregunta para la ${letra}. Podés escribirla vos.`].join(" "));
  const fila = { ...limpiarRosco(q), estado: "En revisión", video, parte, partes, titulo: String(titulo || "").slice(0, 60) };
  const { repetidas } = await guardarRosco([fila, ...creadas.filter((c) => c !== q).map(aBanco)]);
  if (repetidas.includes(fila.id)) throw new Aviso("Esa pregunta ya estaba en el Sheet. Probá de nuevo.");
  return { pregunta: fila, avisos };
}

/** Roscos completos con alguna parte sin confirmar. */
async function pendientes() {
  if (!hayHoja()) return { roscos: [] };
  const m = new Map();
  for (const q of await leerRosco()) if (q.video && (q.estado === "En revisión" || q.estado === "Confirmada")) m.set(q.video, [...(m.get(q.video) || []), limpiarRosco(q)]);
  const roscos = [...m].filter(([, ps]) => new Set(ps.map((q) => q.letra)).size === ABECEDARIO.length && ps.length === ABECEDARIO.length && ps.some((q) => q.estado === "En revisión"))
    .map(([video, ps]) => ({ video, partes: ps[0].partes, titulo: ps[0].titulo, preguntas: ps.sort((a, b) => ABECEDARIO.indexOf(a.letra) - ABECEDARIO.indexOf(b.letra)) }));
  for (const r of roscos) { // el nivel del rosco es el que más se repite: alguna letra puede ser de otro
    const n = r.preguntas.map((q) => q.nivel);
    r.nivel = [...NIVELES_SERIE].sort((a, b) => n.filter((x) => x === b).length - n.filter((x) => x === a).length)[0];
  }
  return { roscos };
}

async function guardar({ preguntas: lista }) {
  if (!Array.isArray(lista) || !lista.length || lista.length > 30) throw new Aviso("No hay nada para guardar.");
  for (const q of lista) {
    if (!/^r[\w-]{1,40}$/.test(q?.id) || !ESTADOS.includes(q.estado)) throw new Aviso("Hay una pregunta que no es válida.");
    const p = q.pista === undefined ? null : problemaRosco(q);
    if (p) throw new Aviso(`${q.letra}: ${p}`);
  }
  const { repetidas } = await guardarRosco(lista.map((q) => (q.estado === "Banco" ? { ...limpiarRosco(q), video: "", parte: "", partes: "", titulo: "" } : q)));
  if (repetidas.length) throw new Aviso("Una de las pistas quedó igual a otra que ya está en el Sheet. Cambiala antes de confirmar.");
  return { ok: true };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const pass = process.env.CLAVE;
  try {
    if (req.method !== "POST") return res.status(200).json({ gemini: hayGemini(), hoja: hayHoja(), clave: !!pass, dibujos: await listaDibujos() });
    if (pass && req.headers["x-clave"] !== encodeURIComponent(pass)) return res.status(401).json({ error: "La clave no es correcta." });
    const b = req.body || {};
    if (b.accion === "preguntas") return res.status(200).json(await preguntas(b));
    if (b.accion === "otra") return res.status(200).json(await otra(b));
    if (b.accion === "pendientes") return res.status(200).json(await pendientes());
    if (b.accion === "guardar") return res.status(200).json(await guardar(b));
    if (b.accion === "dibujos") {
      const pedidas = (Array.isArray(b.respuestas) ? b.respuestas : []).slice(0, 27).map(String);
      const hechos = new Map((await leerDibujos(pedidas.map(clave))).map((d) => [String(d.id), d.svg]));
      return res.status(200).json({ dibujos: pedidas.map((r) => hechos.get(clave(r)) || null) });
    }
    if (b.accion === "dibujo") {
      if (!hayGemini()) throw new Aviso("Para dibujar hace falta conectar Gemini.");
      const d = String(b.descripcion || "").trim().slice(0, 200), id = clave(b.respuesta);
      if (!d || !id) throw new Aviso("Escribí qué querés que dibuje.");
      const svg = await dibujar(d, await fs.readFile(path.join(DIR, "img", "torta.svg"), "utf8"), "luz dorada de atardecer sobre naranjas, marrones y ciruelas oscuros");
      let guardado = true;
      try { await guardarDibujo({ id, descripcion: d, svg }); } catch (e) { console.error(e); guardado = false; } // sirve igual, solo que no queda para otra vez
      return res.status(200).json({ svg, guardado });
    }
    res.status(400).json({ error: "Pedido desconocido." });
  } catch (e) {
    if (!(e instanceof Aviso)) console.error(e);
    res.status(e instanceof Aviso ? 422 : 502).json({ error: e.message });
  }
}
