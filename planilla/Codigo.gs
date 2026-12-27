// Va dentro de la planilla de Google: Extensiones > Apps Script.
// Le dice a la página qué preguntas ya se usaron y anota cada video nuevo.
const HOJA = "Videos";
const COLUMNAS = ["Video", "Fecha", "Nivel", "Título", "Pregunta", "A", "B", "C", "D", "Correcta", "Episodio", "Fuentes", "ID"];

function hoja_() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let h = libro.getSheetByName(HOJA);
  if (!h) {
    h = libro.insertSheet(HOJA, 0);
    h.appendRow(COLUMNAS);
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, COLUMNAS.length).setFontWeight("bold");
  }
  return h;
}

function estado_(h) {
  const n = h.getLastRow() - 1;
  const datos = n > 0 ? h.getRange(2, 1, n, COLUMNAS.length).getValues() : [];
  return {
    usadas: datos.map((f) => String(f[COLUMNAS.length - 1])).filter(String),
    videos: datos.reduce((m, f) => Math.max(m, Number(f[0]) || 0), 0),
  };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try { return json_(Object.assign({ ok: true }, estado_(hoja_()))); }
  catch (e) { return json_({ ok: false, error: String(e) }); }
}

function doPost(e) {
  const turno = LockService.getScriptLock();
  try {
    turno.waitLock(8000);
    const pedido = JSON.parse(e.postData.contents);
    const h = hoja_();
    const antes = estado_(h);
    const nuevas = pedido.filas.filter((q) => antes.usadas.indexOf(q.id) < 0); // si se manda dos veces, no se duplica
    if (!nuevas.length) return json_({ ok: true, video: antes.videos });
    const video = antes.videos + 1;
    const filas = nuevas.map((q) => [video, new Date(), pedido.nivel, pedido.titulo, q.pregunta, q.opcion_a, q.opcion_b,
      q.opcion_c, q.opcion_d, q.correcta, Number(q.episodio), q.fuentes, q.id]);
    h.getRange(h.getLastRow() + 1, 1, filas.length, COLUMNAS.length).setValues(filas);
    return json_({ ok: true, video: video });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    turno.releaseLock();
  }
}
