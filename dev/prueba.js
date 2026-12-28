// Sheet y Gemini de mentira para probar en la PC. No se usan en Vercel.
import fs from "node:fs/promises";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEV = path.dirname(fileURLToPath(import.meta.url)), LIBRO = path.join(DEV, "salida", "hoja.json");

/** Corre el planilla/Codigo.gs verdadero sobre una hoja guardada en dev/salida/hoja.json. */
let turno = Promise.resolve(); // de a un pedido por vez, como el candado del Sheet verdadero
export const hojaPrueba = (...x) => (turno = turno.catch(() => {}).then(() => usarHoja(...x)));
async function usarHoja(cuerpo, res, parameter) {
  const libro = JSON.parse(await fs.readFile(LIBRO, "utf8").catch(() => "{}"));
  for (const k in libro) libro[k] = libro[k].map((f) => f.map((v, i) => (i === 2 && /^\d{4}-/.test(v) ? new Date(v) : v)));
  const hoja = (filas) => ({ appendRow: (r) => filas.push(r), setFrozenRows() {}, getLastRow: () => filas.length,
    getRange: (f, c, n, m) => ({ setFontWeight() {}, getValues: () => filas.slice(f - 1, f - 1 + n), setValues: (v) => { if (v[0].length !== m) throw new Error("columnas"); v.forEach((x, i) => (filas[f - 1 + i] = x)); } }) });
  const ctx = vm.createContext({ Date, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => libro[n] && hoja(libro[n]), insertSheet: (n) => hoja((libro[n] = [])) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) } });
  vm.runInContext(await fs.readFile(path.join(DEV, "..", "planilla", "Codigo.gs"), "utf8"), ctx);
  const t = cuerpo ? ctx.doPost({ postData: { contents: cuerpo } }) : ctx.doGet({ parameter });
  await fs.mkdir(path.dirname(LIBRO), { recursive: true });
  await fs.writeFile(LIBRO, JSON.stringify(libro));
  res.setHeader("Content-Type", "application/json"); res.end(t);
}

const P = (pregunta, ops, correcta, episodio, citas, imagen = "", dibujo = "") => ({ pregunta, opcion_a: ops[0], opcion_b: ops[1], opcion_c: ops[2], opcion_d: ops[3], correcta, episodio, evidencia: citas.map(([url, cita]) => ({ url, cita })), imagen, dibujo });
const HPS2 = "https://harrypottertvseries.com/episodes/episode-2/", TVL2 = "https://www.tvline.com/2356532/harry-potter-hbo-tv-series-season-1-episode-2-recap/";
const TVL1 = "https://www.tvline.com/2356531/harry-potter-hbo-tv-series-season-1-episode-1-recap/", RSC1 = "https://readysteadycut.com/2026/12/26/harry-potter-season-1-episode-1-recap/";
const TVL2C = ["Malfoy doesn't realize the legend to whom he's speaking"], CASAS = ["Un perro", "Un gato", "Una tortuga", "Un hurón"];
// Buenas y malas a propósito: las malas tienen que quedar afuera.
const LISTA = [
  P("¿Qué usa Harry para llamar por teléfono?", ["Una carta", "Una moneda", "Un reloj", "Un botón"], "B", 1, [[RSC1, "Harry surreptitiously squirrels a coin away so that he can use a payphone"], [TVL1, "The show opens on Halloween night in 1981"]], "monedas"),
  P("¿A dónde se choca Ron antes de subir al tren?", ["La barrera", "Un carrito", "Un banco", "Una columna rota"], "A", 2, [[HPS2, "Ron bumps into the barrier before crossing"], [TVL2, TVL2C[0]]], "", "Un carrito con valijas en una estación de tren de noche"),
  P("Mala: cita inventada", ["Uno", "Dos", "Tres", "Cuatro"], "A", 1, [[TVL1, "this sentence does not exist in the page at all"], [RSC1, "neither does this other sentence right here"]]),
  P("Mala: una sola fuente", ["Uno", "Dos", "Tres", "Cuatro"], "A", 1, [[TVL1, "The show opens on Halloween night in 1981"]]),
  P("¿En qué noche arranca la historia de la serie?", ["Navidad", "Halloween", "Pascuas", "Año Nuevo"], "B", 1, [[TVL1, "The show opens on Halloween night in 1981"], [RSC1, "being killed in Godric's Hollow on Halloween, 1981"]], "calabazas"),
  P("Mala: opciones iguales", ["Uno", "Uno", "Tres", "Cuatro"], "A", 1, [[TVL1, "The show opens on Halloween night in 1981"], [RSC1, "being killed in Godric's Hollow on Halloween, 1981"]]),
  P("¿Qué animal rechaza el revisor?", CASAS, "B", 1, [[TVL1, "The show opens on Halloween night in 1981"], [RSC1, "being killed in Godric's Hollow on Halloween, 1981"]], "gata"),
];

const R = (letra, pista, respuesta, articulo, imagen = "") => ({ letra, pista, respuesta, articulo, imagen, dibujo: "Un baúl antiguo" });
const ROSCO = [
  R("A", "Tren y castillo lejos: isla con la cárcel del Ministerio", "Azkaban", "Azkaban"),
  R("B", "Cerveza dulce que se toma en Las Tres Escobas", "Cerveza de manteca", "Cerveza de mantequilla"),
  R("H", "Lechuza blanca que Hagrid le regala a Harry", "Hedwig", "Hedwig"),
  R("H", "Casa del tejón", "Hufflepuff", "Hufflepuff"),
  R("G", "Mala: artículo inventado, no tendría que pasar", "Gorgonzola", "Artículo que no existe 123"),
  R("Z", "Mala: la respuesta no tiene la letra pedida", "Hedwig", "Hedwig"),
  R("D", "Mala: la rechaza el revisor porque no va", "Draco", "Draco Malfoy"),
  R("F", "Mala: el artículo no nombra la respuesta", "Floripondio", "Hedwig"),
];

export async function geminiPrueba(b, res) {
  const esq = b.response_format?.schema?.properties, falla = process.env.GEMINI_FALLA;
  if (falla) return res.status(+falla).json({ error: { message: "simulado" } });
  await new Promise((r) => setTimeout(r, 800));
  let t;
  if (esq?.preguntas?.items.properties.pista) t = JSON.stringify({ preguntas: ROSCO.filter((q) => b.input.split("\n")[1].includes(q.letra)) });
  else if (esq?.revisiones?.items.properties.cita) t = JSON.stringify({ revisiones: b.input.split(/^### /m).slice(1).map((x) => ({ numero: parseInt(x), aprobada: !/revisor/.test(x), cita: x.split("Artículo:\n")[1].split(" ").slice(0, 8).join(" "), motivo: "" })) });
  else if (esq?.preguntas) t = JSON.stringify({ preguntas: LISTA });
  else if (esq?.revisiones) t = JSON.stringify({ revisiones: [...b.input.split("Para revisar:")[1].matchAll(/^(\d+)\. \[episodio \d+\] (.*)$/gm)].map((m) => ({ numero: +m[1], aprobada: !/revisor/.test(m[2]), motivo: "" })) });
  else t = "```svg\n" + (await fs.readFile(path.join(DEV, "..", "contenido", "serie", "img", "baul.svg"), "utf8")) + "\n```";
  res.json({ status: "completed", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: t }] }] });
}
