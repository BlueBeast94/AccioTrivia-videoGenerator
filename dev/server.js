// Servidor para probar la página en tu PC (imita a Vercel). No se sube a Vercel.
// Uso:  node dev/server.js   y abrir http://localhost:5180
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import driveHandler from "../api/drive.js";
import serieHandler from "../api/serie.js";
import roscoHandler from "../api/rosco.js";
import { hojaPrueba, geminiPrueba } from "./prueba.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +process.env.PORT || 5180;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json", ".csv": "text/csv; charset=utf-8" };

// Para probar sin cuentas: PLANILLA_URL=prueba y GEMINI_API_KEY=prueba usan versiones de mentira (dev/prueba.js).
if (process.env.PLANILLA_URL === "prueba") process.env.PLANILLA_URL = `http://localhost:${PORT}/api/_hoja`;
if (process.env.GEMINI_API_KEY === "prueba") process.env.GEMINI_URL = `http://localhost:${PORT}/api/_gemini`;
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
  if (url.pathname === "/api/serie" || url.pathname === "/api/rosco") {
    if (req.method === "POST") req.body = JSON.parse(await leer(req) || "{}");
    return (url.pathname === "/api/rosco" ? roscoHandler : serieHandler)(req, vercelRes(res));
  }
  if (url.pathname === "/api/_hoja") return hojaPrueba(req.method === "POST" ? await leer(req) : null, vercelRes(res), Object.fromEntries(url.searchParams));
  if (url.pathname === "/api/_gemini") return geminiPrueba(JSON.parse(await leer(req)), vercelRes(res));
  if (url.pathname === "/api/_guardar" && req.method === "POST") { // solo para pruebas locales
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const out = path.join(ROOT, "dev", "salida", path.basename(url.searchParams.get("nombre") || "prueba.mp4"));
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, Buffer.concat(chunks));
    return res.end(out);
  }
  if (url.pathname === "/clasica") url.pathname = "/generador.html"; // igual que vercel.json
  if (url.pathname === "/serie") url.pathname = "/serie.html";
  if (url.pathname === "/rosco") url.pathname = "/rosco.html";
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
