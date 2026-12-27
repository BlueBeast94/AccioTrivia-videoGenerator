// Función de Vercel: puente entre la página y la planilla de Google Drive (ver planilla/Codigo.gs).
//   GET  /api/planilla                     -> { conectada, usadas: [ids], videos }
//   POST /api/planilla { nivel, titulo, ids } -> anota un video nuevo
// La dirección de la planilla va en la variable de entorno PLANILLA_URL, para que no quede a la vista en el repo.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../js/sources.js";

const BANCO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "contenido", "serie", "banco.csv");

async function pedir(url, opciones) {
  const r = await fetch(url, { ...opciones, redirect: "follow", signal: AbortSignal.timeout(9000) });
  const j = await r.json().catch(() => null); // si falta el permiso, Google contesta una página web
  if (!r.ok || !j?.ok) throw new Error(j?.error || `la planilla respondió ${r.status}`);
  return j;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = process.env.PLANILLA_URL;
  if (!url) return res.status(200).json({ conectada: false, usadas: [], videos: 0 });
  try {
    if (req.method === "POST") {
      const { nivel, titulo, ids } = req.body || {};
      // Las preguntas salen siempre del banco: de afuera solo se aceptan los ids.
      const banco = new Map(parseCSV(await fs.readFile(BANCO, "utf8")).map((q) => [q.id, q]));
      const filas = Array.isArray(ids) && ids.length === 5 && new Set(ids).size === 5 ? ids.map((id) => banco.get(id)) : [];
      if (filas.length !== 5 || filas.some((q) => !q || q.nivel !== nivel)) return res.status(400).json({ error: "Las preguntas no son válidas." });
      const limpio = String(titulo || "").slice(0, 90).replace(/^[=+\-@\s]+/, "");
      const j = await pedir(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nivel, titulo: limpio, filas }) });
      return res.status(200).json({ conectada: true, video: j.video });
    }
    const j = await pedir(url);
    res.status(200).json({ conectada: true, usadas: j.usadas, videos: j.videos });
  } catch (e) {
    res.status(502).json({ error: `No pude hablar con la planilla de Drive (${e.message}).` });
  }
}
