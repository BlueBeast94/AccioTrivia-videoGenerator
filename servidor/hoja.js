// Habla con la planilla de Google (ver planilla/Codigo.gs). La dirección va en PLANILLA_URL.
const CAMPOS = ["id", "estado", "video", "titulo", "nivel", "episodio", "pregunta", "opcion_a", "opcion_b", "opcion_c", "opcion_d", "correcta", "imagen", "dibujo", "fuentes"];
export const hayHoja = () => !!process.env.PLANILLA_URL;
export const limpiar = (q) => Object.fromEntries(CAMPOS.filter((c) => q[c] !== undefined).map((c) => [c, typeof q[c] === "number" ? q[c] : String(q[c] ?? "").slice(0, 1000)]));

async function pedir(cuerpo) {
  let r;
  try {
    r = await fetch(process.env.PLANILLA_URL, {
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
