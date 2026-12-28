// Artículos de la wiki de Harry Potter en español, para comprobar las respuestas del rosco.
import { normal } from "../js/preguntas.js";

const API = "https://harrypotter.fandom.com/es/api.php";
export const enlace = (titulo) => `https://harrypotter.fandom.com/es/wiki/${encodeURIComponent(titulo.replace(/ /g, "_"))}`;

/** Deja solo el texto de un artículo: sin plantillas, tablas, referencias ni enlaces. */
export function limpiarWiki(s) {
  s = s.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref\b[^>]*\/>/gi, "").replace(/<ref\b[\s\S]*?<\/ref>/gi, "");
  for (let i = 0, antes; i < 12 && antes !== s; i++) { antes = s; s = s.replace(/\{\{[^{}]*\}\}/g, ""); }
  return s.replace(/\{\|[\s\S]*?\|\}/g, "").replace(/\[\[(?:Archivo|File|Imagen|Categoría):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]/gi, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[https?:\S+ ([^\]]*)\]/g, "$1").replace(/<[^>]+>/g, "").replace(/'{2,}/g, "")
    .replace(/^=+.*=+$/gm, "").replace(/^[*#:;]+\s*/gm, "").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

/** Map de título pedido -> { titulo, texto }. Los que no existen quedan afuera. */
export async function articulos(titulos) {
  const lista = [...new Set(titulos.map((t) => String(t || "").replace(/[|#<>[\]{}_]/g, " ").trim()).filter(Boolean))], out = new Map();
  const grupos = []; for (let i = 0; i < lista.length; i += 20) grupos.push(lista.slice(i, i + 20));
  await Promise.all(grupos.map(async (g) => {
    const q = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", format: "json", formatversion: "2", titles: g.join("|") });
    const r = await fetch(`${API}?${q}`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`la wiki de Harry Potter no respondió (${r.status})`);
    const { query } = await r.json(), va = new Map([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to]));
    const paginas = new Map(query.pages.filter((p) => p.revisions).map((p) => [p.title, limpiarWiki(p.revisions[0].slots.main.content)]));
    for (const t of g) {
      let a = t; for (let i = 0; i < 3 && va.has(a); i++) a = va.get(a);
      if (paginas.get(a)) out.set(t, { titulo: a, texto: paginas.get(a) });
    }
  }));
  return out;
}

/** El comienzo del artículo y las partes que más hablan de la pista. */
export function extracto(texto, pista) {
  const claves = [...new Set(normal(pista).split(" ").filter((p) => p.length > 3))];
  const partes = texto.split(/\n|(?<=[.!?]) (?=[A-ZÁÉÍÓÚÑ¿¡])/).map((t) => t.trim()).filter((t) => t.length > 25);
  const puntos = partes.map((t, i) => { const n = ` ${normal(t)}`; return { i, p: claves.filter((c) => n.includes(` ${c.slice(0, 6)}`)).length }; });
  const van = new Set([0, 1, ...puntos.filter((x) => x.p).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, 5).map((x) => x.i)]);
  return [...van].sort((a, b) => a - b).map((i) => (partes[i] || "").slice(0, 350)).filter(Boolean).join("\n");
}
