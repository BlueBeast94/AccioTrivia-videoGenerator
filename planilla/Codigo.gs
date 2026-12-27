// Va dentro del Sheet: Extensiones > Apps Script.
// Le pasa a la página todas las preguntas hechas y guarda las nuevas.
const HOJA = "Preguntas";
const COLUMNAS = [["Estado", "estado"], ["Video", "video"], ["Fecha", "fecha"], ["Nivel", "nivel"], ["Episodio", "episodio"],
  ["Título", "titulo"], ["Pregunta", "pregunta"], ["A", "opcion_a"], ["B", "opcion_b"], ["C", "opcion_c"], ["D", "opcion_d"],
  ["Correcta", "correcta"], ["Imagen", "imagen"], ["Dibujo", "dibujo"], ["Fuentes", "fuentes"], ["ID", "id"]];

function hoja_() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let h = libro.getSheetByName(HOJA);
  if (!h) {
    h = libro.insertSheet(HOJA, 0);
    h.appendRow(COLUMNAS.map((c) => c[0]));
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, COLUMNAS.length).setFontWeight("bold");
  }
  return h;
}

function leer_(h) {
  const n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, COLUMNAS.length).getValues().map((f) => {
    const q = {};
    COLUMNAS.forEach((c, i) => { q[c[1]] = f[i] instanceof Date ? f[i].toISOString() : f[i]; });
    return q;
  });
}

function plano_(s) {
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try { return json_({ ok: true, preguntas: leer_(hoja_()) }); }
  catch (e) { return json_({ ok: false, error: String(e) }); }
}

// Agrega las preguntas nuevas y actualiza las que ya están (por ID).
function doPost(e) {
  const turno = LockService.getScriptLock();
  try {
    turno.waitLock(20000);
    const pedidas = JSON.parse(e.postData.contents).preguntas;
    const h = hoja_();
    const filas = leer_(h);
    const nuevo = filas.reduce((m, q) => Math.max(m, Number(q.video) || 0), 0) + 1;
    const repetidas = [];
    let video = 0;
    pedidas.forEach((q) => {
      if (q.video === "nuevo") q.video = video = nuevo;
      const i = filas.findIndex((f) => f.id === q.id);
      // Último control: nunca entra dos veces la misma pregunta.
      if (filas.some((f, k) => k !== i && plano_(f.pregunta) === plano_(q.pregunta))) { repetidas.push(q.id); return; }
      const fila = Object.assign({}, i < 0 ? {} : filas[i], q, { fecha: new Date() });
      const valores = COLUMNAS.map((c) => {
        const v = fila[c[1]] === undefined ? "" : fila[c[1]];
        return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v; // que nada se tome como fórmula
      });
      const r = i < 0 ? filas.length : i;
      h.getRange(r + 2, 1, 1, COLUMNAS.length).setValues([valores]);
      filas[r] = fila;
    });
    return json_({ ok: true, video: video, repetidas: repetidas });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    turno.releaseLock();
  }
}
