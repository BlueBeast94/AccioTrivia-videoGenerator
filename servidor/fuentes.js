// Busca qué episodios salieron y sus resúmenes en internet.
const UA = { "User-Agent": "Mozilla/5.0" };
const SERIE = 68803; // Harry Potter (HBO) en TVmaze, una base pública de series
const MAX_TEXTO = 14000, MAX_TOTAL = 160000, MAX_POR_EPISODIO = 6;

async function bajar(url, ms = 12000) {
  const r = await fetch(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

let guardado = null;
export async function episodios() {
  if (guardado && Date.now() - guardado.t < 600000) return guardado.v;
  const lista = JSON.parse(await bajar(`https://api.tvmaze.com/shows/${SERIE}/episodes`));
  const v = lista.filter((e) => e.season === 1 && e.number).map((e) => ({
    numero: e.number, nombre: e.name === "TBA" ? "" : e.name, fecha: e.airdate,
    // TVmaze pone el mediodía como hora de relleno: se espera hasta el final de esa noche en EE. UU.
    alAire: !!e.airstamp && Date.now() > Date.parse(e.airstamp) + 14 * 3600e3,
  }));
  guardado = { t: Date.now(), v };
  return v;
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
const entidades = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== "#") return ENTIDADES[e.toLowerCase()] ?? m;
  const n = /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
});

/** Deja solo los párrafos de una página. */
export function texto(html) {
  html = html.replace(/<(script|style|nav|footer|aside|form|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const vistos = new Set(), out = [];
  for (const [, , dentro] of html.matchAll(/<(p|li|h2|h3)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const t = entidades(dentro.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (t.length > 60 && !vistos.has(t)) { vistos.add(t); out.push(t); }
  }
  return out.join("\n");
}

const sitio = (u) => new URL(u).hostname.replace(/^www\./, "");
const PALABRA = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

async function enlaces(ep) {
  const n = ep.numero;
  const fijos = [`https://harrypottertvseries.com/episodes/episode-${n}/`, `https://www.harrypotterfanzone.com/tv-show/season-1/episode-${n}/`];
  const buscas = [
    ...["wizardingpress.com", "readysteadycut.com", "maryandblake.com"].map((h) => `https://${h}/feed/?s=${encodeURIComponent(`harry potter hbo episode ${n}`)}`),
    "https://www.tvline.com/category/recaps/feed/",
  ];
  const es = new RegExp(`episode[\\s-]*(${n}|${PALABRA[n] || n})(?!\\d)|e0?${n}(?!\\d)`, "i");
  const otros = (await Promise.allSettled(buscas.map((u) => bajar(u, 10000)))).flatMap((r) => r.status !== "fulfilled" ? [] :
    [...r.value.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => ({
      titulo: entidades((x.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, ""),
      url: entidades((x.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "").trim(),
    })).filter((i) => /^https:\/\//.test(i.url) && /harry.?potter/i.test(i.titulo + i.url) && es.test(i.titulo + " " + i.url)
      && /recap|review|ending|changes|book|breakdown|explained/i.test(i.titulo + i.url)).map((i) => i.url));
  return [...new Set([...fijos, ...otros])];
}

/** Resúmenes de los episodios pedidos: [{ episodio, sitio, url, texto }], uno por sitio y episodio. */
export async function resumenes(eps) {
  const tope = Math.min(MAX_TEXTO, Math.floor(MAX_TOTAL / (eps.length * MAX_POR_EPISODIO)));
  const todos = await Promise.all(eps.map(async (ep) => {
    const porSitio = new Map();
    for (const u of await enlaces(ep)) { const s = sitio(u); if (!porSitio.has(s)) porSitio.set(s, u); }
    const leidos = await Promise.allSettled([...porSitio].slice(0, 14).map(async ([s, url]) => ({ episodio: ep.numero, sitio: s, url, texto: texto(await bajar(url)).slice(0, tope) })));
    return leidos.filter((r) => r.status === "fulfilled" && r.value.texto.length > 1500 && /harry/i.test(r.value.texto)).map((r) => r.value).slice(0, MAX_POR_EPISODIO);
  }));
  return todos.flat();
}
