// Reglas de las preguntas, compartidas por la página y el servidor.
export const NIVELES_SERIE = ["principiante", "intermedio", "avanzado"];
export const LETRAS = ["a", "b", "c", "d"];
export const POR_VIDEO = 5;

export const normal = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const respuesta = (q) => q[`opcion_${String(q.correcta).toLowerCase()}`] || "";

const VACIAS = new Set("a al algo como con cual cuales cuando cuanto cuantos cuantas de del desde donde el ella en es esta este fue ha hasta hay la las le lo los para por que quien quienes se ser si sin su sus un una y harry potter serie episodio".split(" "));
const palabras = (s) => new Set(normal(s).split(" ").filter((p) => p && !VACIAS.has(p)).map((p) => p.replace(/(es|s)$/, "")));

/** ¿Las dos preguntan lo mismo? Compara las palabras importantes y la respuesta. */
export function parecidas(a, b) {
  if (normal(a.pregunta) === normal(b.pregunta)) return true;
  const x = palabras(a.pregunta), y = palabras(b.pregunta);
  if (!x.size || !y.size) return false;
  let comunes = 0; for (const p of x) if (y.has(p)) comunes++;
  const parecido = comunes / (x.size + y.size - comunes);
  return parecido >= 0.75 || (parecido >= 0.45 && normal(respuesta(a)) === normal(respuesta(b)));
}

/** Devuelve el primer problema de una pregunta, o null si está bien. */
export function problema(q) {
  if (!q.pregunta?.trim()) return "Falta la pregunta.";
  if (q.pregunta.length > 90) return "La pregunta es muy larga (máximo 90 letras).";
  const op = LETRAS.map((l) => String(q[`opcion_${l}`] ?? "").trim());
  if (op.some((o) => !o)) return "Falta una opción.";
  if (op.some((o) => o.length > 26)) return "Hay una opción muy larga (máximo 26 letras).";
  if (new Set(op.map(normal)).size !== 4) return "Hay opciones repetidas.";
  if (!/^[ABCD]$/.test(q.correcta)) return "Falta marcar la respuesta correcta.";
  return null;
}
