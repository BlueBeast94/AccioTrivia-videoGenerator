// Servidor para probar la página en tu PC (imita a Vercel). No se sube a Vercel.
// Uso:  node dev/server.js   y abrir http://localhost:5180
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import driveHandler from "../api/drive.js";
import planillaHandler from "../api/planilla.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +process.env.PORT || 5180;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json", ".csv": "text/csv; charset=utf-8" };

// Planilla de mentira para probar sin Google: PLANILLA_URL=prueba node dev/server.js
if (process.env.PLANILLA_URL === "prueba") process.env.PLANILLA_URL = `http://localhost:${PORT}/api/_planilla`;
const LIBRO = path.join(ROOT, "dev", "salida", "planilla.json");
const leer = async (req) => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c).toString("utf8"); };

function vercelRes(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); return res; };
  res.send = (b) => { res.end(b); return res; };
  return res;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/api/drive") {
    req.query = Object.fromEntries(url.searchParams);
    return driveHandler(req, vercelRes(res));
  }
  if (url.pathname === "/api/planilla") {
    if (req.method === "POST") req.body = JSON.parse(await leer(req) || "{}");
    return planillaHandler(req, vercelRes(res));
  }
  if (url.pathname === "/api/_planilla") { // hace lo mismo que planilla/Codigo.gs
    const filas = JSON.parse(await fs.readFile(LIBRO, "utf8").catch(() => "[]"));
    const videos = filas.reduce((m, f) => Math.max(m, f.video), 0);
    if (req.method !== "POST") return vercelRes(res).json({ ok: true, usadas: filas.map((f) => f.id), videos });
    const p = JSON.parse(await leer(req));
    const nuevas = p.filas.filter((q) => !filas.some((f) => f.id === q.id));
    filas.push(...nuevas.map((q) => ({ video: videos + 1, nivel: p.nivel, titulo: p.titulo, ...q })));
    await fs.mkdir(path.dirname(LIBRO), { recursive: true });
    await fs.writeFile(LIBRO, JSON.stringify(filas, null, 1));
    return vercelRes(res).json({ ok: true, video: videos + (nuevas.length ? 1 : 0) });
  }
  if (url.pathname === "/api/_guardar" && req.method === "POST") { // solo para pruebas locales
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const out = path.join(ROOT, "dev", "salida", path.basename(url.searchParams.get("nombre") || "prueba.mp4"));
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, Buffer.concat(chunks));
    return res.end(out);
  }
  if (/^\/(clasica|serie)\/?$/.test(url.pathname)) url.pathname = "/generador.html"; // igual que vercel.json
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
  if (!p || p.endsWith(path.sep)) p = path.join(p, "index.html");
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}dev${path.sep}`)) { res.statusCode = 403; return res.end(); }
  try {
    const data = await fs.readFile(file);
    res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.end(data);
  } catch {
    res.statusCode = 404; res.end("No encontrado");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Generador de trivias: http://localhost:${PORT}`));
