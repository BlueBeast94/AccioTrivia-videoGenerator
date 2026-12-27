// Revisa el banco de preguntas antes de publicarlo.  Uso: node contenido/validar.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../js/sources.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "serie");
const NIVELES = ["principiante", "intermedio", "avanzado"];
const errores = [], ids = new Set(), textos = new Set(), porNivel = {};
const rows = parseCSV(fs.readFileSync(path.join(DIR, "banco.csv"), "utf8"));
for (const r of rows) {
  const mal = (m) => errores.push(`${r.id || r.pregunta}: ${m}`);
  if (!/^e\d\d-[a-z0-9-]+$/.test(r.id)) mal("el id tiene que ser como e03-palabra");
  if (ids.has(r.id)) mal("id repetido"); ids.add(r.id);
  if (textos.has(r.pregunta.toLowerCase())) mal("pregunta repetida"); textos.add(r.pregunta.toLowerCase());
  if (!NIVELES.includes(r.nivel)) mal(`nivel inválido: ${r.nivel}`);
  (porNivel[r.nivel] ||= []).push(r);
  const op = ["a", "b", "c", "d"].map((l) => r[`opcion_${l}`]);
  if (op.some((o) => !o || o.length > 24)) mal("falta una opción o pasa de 24 caracteres");
  if (new Set(op.map((o) => o.toLowerCase())).size !== 4) mal("hay opciones repetidas");
  if (!r.pregunta || r.pregunta.length > 80) mal("falta la pregunta o pasa de 80 caracteres");
  if (!/^[ABCD]$/.test(r.correcta)) mal("correcta tiene que ser A, B, C o D");
  if (!/^\d+$/.test(r.episodio) || +r.id.slice(1, 3) !== +r.episodio) mal("el episodio no coincide con el id");
  if (!fs.existsSync(path.join(DIR, "img", `${r.imagen}.svg`))) mal(`falta img/${r.imagen}.svg`);
  if (new Set(r.fuentes.split(/\s+/).filter((u) => /^https:\/\//.test(u)).map((u) => new URL(u).hostname)).size < 2) mal("necesita 2 fuentes de sitios distintos");
}
for (const f of fs.readdirSync(path.join(DIR, "img"))) {
  const s = fs.readFileSync(path.join(DIR, "img", f), "utf8");
  if (!/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(s)) errores.push(`${f}: necesita width y height en números`);
  if (/<image|<script|<foreignObject|href="(?!#)/i.test(s)) errores.push(`${f}: no puede traer imágenes externas ni scripts`);
}
for (const n of NIVELES) if ((porNivel[n] || []).length % 5) errores.push(`${n}: hay ${porNivel[n].length} preguntas; conviene un múltiplo de 5`);
if (errores.length) { console.error(errores.join("\n")); process.exit(1); }
console.log(`Todo bien: ${rows.length} preguntas (${NIVELES.map((n) => `${n} ${porNivel[n].length}`).join(", ")}).`);
