// Va dentro del Sheet: Extensiones > Apps Script.
// Le pasa a la página todas las preguntas hechas y guarda las nuevas.
const HOJAS = {
  Preguntas: { unico: "pregunta", columnas: [["Estado", "estado"], ["Video", "video"], ["Fecha", "fecha"], ["Nivel", "nivel"], ["Episodio", "episodio"],
    ["Título", "titulo"], ["Pregunta", "pregunta"], ["A", "opcion_a"], ["B", "opcion_b"], ["C", "opcion_c"], ["D", "opcion_d"],
    ["Correcta", "correcta"], ["Imagen", "imagen"], ["Dibujo", "dibujo"], ["Fuentes", "fuentes"], ["ID", "id"]] },
  Rosco: { unico: "pista", columnas: [["Estado", "estado"], ["Rosco", "video"], ["Fecha", "fecha"], ["Nivel", "nivel"], ["Parte", "parte"], ["Partes", "partes"],
    ["Letra", "letra"], ["Título", "titulo"], ["Pista", "pista"], ["Respuesta", "respuesta"], ["Imagen", "imagen"], ["Dibujo", "dibujo"], ["Fuentes", "fuentes"], ["ID", "id"]] },
  Dibujos: { columnas: [["Respuesta", "id"], ["Descripción", "descripcion"], ["Fecha", "fecha"], ["SVG", "svg"]] },
};

function hoja_(nombre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const columnas = HOJAS[nombre].columnas;
  let h = libro.getSheetByName(nombre);
  if (!h) {
    h = libro.insertSheet(nombre, 0);
    h.appendRow(columnas.map((c) => c[0]));
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, columnas.length).setFontWeight("bold");
  }
  return h;
}

function leer_(h, columnas) {
  const n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, columnas.length).getValues().map((f) => {
    const q = {};
    columnas.forEach((c, i) => { q[c[1]] = f[i] instanceof Date ? f[i].toISOString() : f[i]; });
    return q;
  });
}

function plano_(s) {
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {}, nombre = p.hoja || "Preguntas";
    if (!HOJAS[nombre]) throw new Error("No existe la pestaña " + nombre);
    let filas = leer_(hoja_(nombre), HOJAS[nombre].columnas);
    if (p.ids !== undefined) { const ids = p.ids.split(","); filas = filas.filter((f) => ids.indexOf(String(f.id)) >= 0); }
    return json_({ ok: true, hoja: nombre, preguntas: filas });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
}

// Agrega las filas nuevas y actualiza las que ya están (por ID).
function doPost(e) {
  const turno = LockService.getScriptLock();
  try {
    turno.waitLock(20000);
    const pedido = JSON.parse(e.postData.contents), nombre = pedido.hoja || "Preguntas";
    if (!HOJAS[nombre]) throw new Error("No existe la pestaña " + nombre);
    const columnas = HOJAS[nombre].columnas, unico = HOJAS[nombre].unico;
    const h = hoja_(nombre);
    const filas = leer_(h, columnas);
    const habia = filas.length;
    const nuevo = filas.reduce((m, q) => Math.max(m, Number(q.video) || 0), 0) + 1;
    const repetidas = [];
    const valores = (fila) => columnas.map((c) => {
      const v = fila[c[1]] === undefined ? "" : fila[c[1]];
      return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v; // que nada se tome como fórmula
    });
    let video = 0;
    pedido.preguntas.forEach((q) => {
      if (q.video === "nuevo") q.video = video = nuevo;
      const i = filas.findIndex((f) => String(f.id) === String(q.id));
      // Último control: nunca entra dos veces la misma pregunta.
      if (unico && filas.some((f, k) => k !== i && plano_(f[unico]) === plano_(q[unico]))) { repetidas.push(q.id); return; }
      const fila = Object.assign({}, i < 0 ? {} : filas[i], q, { fecha: new Date() });
      if (i < 0) { filas.push(fila); return; }
      filas[i] = fila;
      if (i < habia) h.getRange(i + 2, 1, 1, columnas.length).setValues([valores(fila)]);
    });
    // Las nuevas van todas juntas, que es mucho más rápido.
    if (filas.length > habia) h.getRange(habia + 2, 1, filas.length - habia, columnas.length).setValues(filas.slice(habia).map(valores));
    return json_({ ok: true, hoja: nombre, video: video, repetidas: repetidas });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    turno.releaseLock();
  }
}
