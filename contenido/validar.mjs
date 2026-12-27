// Revisa los videos preparados antes de publicarlos.  Uso: node contenido/validar.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../js/sources.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const NIVELES = ["principiante", "intermedio", "avanzado"];
const errores = [];
const vistas = new Map();
let total = 0;

for (const tipo of ["serie"]) {
  const { videos } = JSON.parse(fs.readFileSync(path.join(ROOT, tipo, "index.json"), "utf8"));
  const ids = new Set();
  for (const v of videos) {
    total++;
    const mal = (m) => errores.push(`${v.id}: ${m}`);
    if (!/^[a-z0-9-]+$/.test(v.id || "")) mal("el id solo puede tener minúsculas, números y guiones");
    if (ids.has(v.id)) mal("id repetido"); ids.add(v.id);
    if (!v.titulo || v.titulo.length > 55) mal("falta el título o pasa de 55 caracteres");
    if (!/spoiler/i.test(v.subtitulo || "")) mal("el subtítulo tiene que avisar de los spoilers");
    if (!NIVELES.includes(v.nivel)) mal(`nivel inválido: ${v.nivel}`);
    if (!v.episodios) mal("falta el campo episodios");
    const dir = path.join(ROOT, tipo, v.id);
    for (const a of v.archivos) if (!fs.existsSync(path.join(dir, a))) mal(`falta el archivo ${a}`);
    for (const a of v.archivos.filter((x) => x.endsWith(".svg") && fs.existsSync(path.join(dir, x)))) {
      const s = fs.readFileSync(path.join(dir, a), "utf8");
      if (!/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(s)) mal(`${a}: necesita width y height en números`);
      if (/<image|<script|<foreignObject|href="(?!#)/i.test(s)) mal(`${a}: no puede traer imágenes externas ni scripts`);
    }
    if (!v.archivos.some((a) => /^portada\./.test(a))) mal("falta la portada");
    const csv = path.join(dir, "preguntas.csv");
    if (!fs.existsSync(csv)) { mal("falta preguntas.csv"); continue; }
    const rows = parseCSV(fs.readFileSync(csv, "utf8"));
    if (rows.length !== 5) mal(`tiene ${rows.length} preguntas y van 5`);
    rows.forEach((r, i) => {
      const n = `pregunta ${i + 1}`;
      const op = ["a", "b", "c", "d"].map((l) => r[`opcion_${l}`]);
      if (op.some((o) => !o)) mal(`${n}: faltan opciones`);
      if (new Set(op.map((o) => (o || "").toLowerCase())).size !== 4) mal(`${n}: hay opciones repetidas`);
      if (op.some((o) => (o || "").length > 24)) mal(`${n}: hay una opción de más de 24 caracteres`);
      if (!r.pregunta || r.pregunta.length > 85) mal(`${n}: falta el texto o pasa de 85 caracteres`);
      if (!/^[ABCD]$/.test(r.correcta)) mal(`${n}: "correcta" tiene que ser A, B, C o D`);
      if (!r.episodio) mal(`${n}: falta el episodio`);
      if (!v.archivos.some((a) => a.replace(/\.[^.]+$/, "") === r.imagen)) mal(`${n}: la imagen "${r.imagen}" no está en archivos`);
      const sitios = new Set((r.fuentes || "").split(/\s+/).filter((u) => /^https:\/\//.test(u)).map((u) => new URL(u).hostname));
      if (sitios.size < 2) mal(`${n}: necesita 2 fuentes de sitios distintos`);
      const k = (r.pregunta || "").toLowerCase();
      if (vistas.has(k)) mal(`${n}: ya se usó en ${vistas.get(k)}`); vistas.set(k, v.id);
    });
    if (new Set(rows.map((r) => r.correcta)).size < 3) mal("las respuestas correctas caen casi siempre en la misma letra");
  }
}
if (errores.length) { console.error(errores.join("\n")); process.exit(1); }
console.log(`Todo bien: ${total} video(s) preparados.`);
