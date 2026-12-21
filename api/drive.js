// Función de Vercel: lee una carpeta pública de Google Drive y pasa los archivos al navegador.
// (El navegador no puede pedirle archivos a Google Drive directamente por seguridad / CORS.)
//
//   GET /api/drive?folder=<link o id de carpeta>  -> lista de archivos { name, id, kind }
//   GET /api/drive?file=<link o id de archivo>    -> el archivo (nombre en el header X-File-Name)
//   GET /api/drive?sheet=<id>                     -> una Hoja de cálculo de Google exportada como CSV

const UA = { "User-Agent": "Mozilla/5.0" };

function folderId(s) {
  s = String(s || "").trim();
  const m = s.match(/folders\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/);
  return m ? m[1] : /^[\w-]{10,}$/.test(s) ? s : null;
}

function unescapeHtml(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

async function listFolder(id) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`, { headers: UA });
  if (!r.ok) throw new Error(`Google Drive respondió ${r.status}. ¿La carpeta está compartida como "cualquier persona con el enlace"?`);
  const page = await r.text();
  const items = [];
  const rx = /href="https:\/\/(?:drive|docs)\.google\.com\/(file\/d|drive\/folders|spreadsheets\/d|document\/d)\/([\w-]+)[^"]*"[^>]*>[\s\S]*?flip-entry-title">([^<]+)</g;
  let m;
  while ((m = rx.exec(page))) {
    const kind = { "file/d": "file", "drive/folders": "folder", "spreadsheets/d": "sheet", "document/d": "doc" }[m[1]];
    items.push({ kind, id: m[2], name: unescapeHtml(m[3]).trim() });
  }
  return items;
}

async function sendUpstream(res, url, filename) {
  const r = await fetch(url, { headers: UA, redirect: "follow" });
  if (!r.ok) {
    res.status(502).json({ error: `No pude bajar el archivo de Google Drive (${r.status}).` });
    return;
  }
  const buf = Buffer.from(await r.arrayBuffer());
  const cd = r.headers.get("content-disposition") || "";
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="([^"]+)"/i);
  if (m) res.setHeader("X-File-Name", encodeURIComponent(decodeURIComponent(m[1])));
  res.setHeader("Access-Control-Expose-Headers", "X-File-Name");
  res.setHeader("Content-Type", r.headers.get("content-type") || "application/octet-stream");
  res.setHeader("Cache-Control", "private, max-age=600");
  if (filename) res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  res.status(200).send(buf);
}

export default async function handler(req, res) {
  try {
    const q = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
    if (q.folder) {
      const id = folderId(q.folder);
      if (!id) return res.status(400).json({ error: "Ese link no parece una carpeta de Google Drive." });
      const items = await listFolder(id);
      return res.status(200).json({ id, items });
    }
    if (q.file) {
      const s = String(q.file);
      const id = (s.match(/\/d\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/) || [null, /^[\w-]+$/.test(s) ? s : null])[1];
      if (!id) return res.status(400).json({ error: "Ese link no parece un archivo de Google Drive." });
      if (/spreadsheets\//.test(s)) return await sendUpstream(res, `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`, "hoja.csv");
      return await sendUpstream(res, `https://drive.google.com/uc?export=download&id=${id}`);
    }
    if (q.sheet && /^[\w-]+$/.test(q.sheet)) {
      return await sendUpstream(res, `https://docs.google.com/spreadsheets/d/${q.sheet}/export?format=csv`, "hoja.csv");
    }
    res.status(400).json({ error: "Falta ?folder=, ?file= o ?sheet=." });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
}
