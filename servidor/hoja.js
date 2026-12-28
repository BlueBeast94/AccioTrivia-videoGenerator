// Habla con la planilla de Google (ver planilla/Codigo.gs). La dirección va en PLANILLA_URL.
const CAMPOS = ["id", "estado", "video", "titulo", "nivel", "episodio", "pregunta", "opcion_a", "opcion_b", "opcion_c", "opcion_d", "correcta", "imagen", "dibujo", "fuentes"];
export const hayHoja = () => !!process.env.PLANILLA_URL;
export const limpiar = (q) => Object.fromEntries(CAMPOS.filter((c) => q[c] !== undefined).map((c) => [c, typeof q[c] === "number" ? q[c] : String(q[c] ?? "").slice(0, 1000)]));

async function pedir(cuerpo, params) {
  let r;
  const url = new URL(process.env.PLANILLA_URL);
  for (const [k, x] of Object.entries(params || {})) url.searchParams.set(k, x);
  try {
    r = await fetch(url, {
      ...(cuerpo && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }),
      redirect: "follow", signal: AbortSignal.timeout(25000),
    });
  } catch { throw new Error("No pude hablar con el Sheet. Probá de nuevo en un rato."); }
  const j = await r.json().catch(() => null); // si falta el permiso, Google contesta una página web
  if (!j) throw new Error("El Sheet no respondió bien. Revisá que la implementación tenga acceso para cualquier usuario.");
  if (!j.ok) throw new Error(`El Sheet devolvió un error: ${j.error}`);
  return j;
}

export const leerHoja = async () => (await pedir()).preguntas;
/** Agrega o actualiza por id. Devuelve { video, repetidas } */
export const guardarHoja = (preguntas) => pedir({ preguntas: preguntas.map(limpiar) });

// ---------- rosco: pestañas "Rosco" y "Dibujos" ----------
const CAMPOS_ROSCO = ["id", "estado", "video", "nivel", "parte", "partes", "letra", "titulo", "pista", "respuesta", "imagen", "dibujo", "fuentes"];
export const limpiarRosco = (q) => Object.fromEntries(CAMPOS_ROSCO.filter((c) => q[c] !== undefined).map((c) => [c, typeof q[c] === "number" ? q[c] : String(q[c] ?? "").slice(0, 1000)]));

// El script viejo ignora el nombre de la pestaña y anotaría en "Preguntas": antes de escribir se comprueba que sea el nuevo.
let alDia = false;
async function leerPestana(hoja, params) {
  const j = await pedir(null, { hoja, ...params });
  if (j.hoja !== hoja) throw new Error("Falta actualizar el script del Sheet para usar esta sección. Los pasos están en planilla/CONECTAR.md.");
  alDia = true;
  return j.preguntas;
}
export const leerRosco = () => leerPestana("Rosco");
export async function guardarRosco(preguntas) {
  if (!alDia) await leerRosco();
  return pedir({ hoja: "Rosco", preguntas: preguntas.map(limpiarRosco) });
}
/** Dibujos ya hechos, por id (la respuesta sin tildes). */
export const leerDibujos = (ids) => leerPestana("Dibujos", { ids: ids.join(",") });
export async function guardarDibujo(d) {
  if (!alDia) await leerRosco();
  return pedir({ hoja: "Dibujos", preguntas: [d] });
}
