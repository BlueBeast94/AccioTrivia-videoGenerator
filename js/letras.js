// Reglas del rosco (preguntas de la A a la Z), compartidas por la página y el servidor.
import { normal, parecidas } from "./preguntas.js";

export const ABECEDARIO = [..."ABCDEFGHIJKLMNÑOPQRSTUVWXYZ"];
export const MAX_PARTES = 9;

/** Reparte las 27 letras en n partes lo más parejas posible. */
export function partir(n) {
  const base = Math.floor(ABECEDARIO.length / n), sobran = ABECEDARIO.length % n, out = [];
  for (let i = 0, k = 0; i < n; i++) { const c = base + (i < sobran ? 1 : 0); out.push(ABECEDARIO.slice(k, k + c)); k += c; }
  return out;
}

/** Letras en mayúscula y sin tildes, pero cuidando la Ñ, que es otra letra. */
export const enLetras = (s) => String(s ?? "").toUpperCase().replace(/Ñ/g, "\u0001").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0001/g, "Ñ");
/** "empieza", "contiene" o null si la respuesta no tiene la letra. */
export function relacion(letra, respuesta) {
  const r = enLetras(respuesta).trim();
  return r.startsWith(letra) ? "empieza" : r.includes(letra) ? "contiene" : null;
}

const comoTrivia = (q) => ({ pregunta: q.pista, correcta: "A", opcion_a: q.respuesta });
export const repetida = (a, b) => parecidas(comoTrivia(a), comoTrivia(b));
/** Nombre del archivo del dibujo de una respuesta. */
export const nombreDibujo = (r) => normal(r).replace(/ /g, "-");
export const mismaRespuesta = (a, b) => normal(a.respuesta) === normal(b.respuesta);

/** Devuelve el primer problema de una pregunta del rosco, o null si está bien. */
export function problemaRosco(q) {
  if (!ABECEDARIO.includes(q.letra)) return "Falta la letra.";
  const pista = String(q.pista ?? "").trim(), resp = String(q.respuesta ?? "").trim();
  if (pista.length < 10) return "Falta la pista.";
  if (pista.length > 100) return "La pista es muy larga (máximo 100 letras).";
  if (!resp) return "Falta la respuesta.";
  if (resp.length > 24) return "La respuesta es muy larga (máximo 24 letras).";
  if (!relacion(q.letra, resp)) return `La respuesta no tiene la letra ${q.letra}.`;
  const enPista = new Set(normal(pista).split(" "));
  if (normal(resp).split(" ").some((p) => p.length > 3 && enPista.has(p))) return "La pista dice parte de la respuesta.";
  return null;
}
