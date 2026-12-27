// Generar con un clic: mira la planilla, elige 5 preguntas que no se usaron, arma el video y las anota.
import { loadBank, bankFiles } from "./sources.js";

const $ = (id) => document.getElementById(id);
const NOMBRES = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
const TITULOS = {
  principiante: ["¿Viste bien la serie?", "¿Cuánto te acordás de la serie?", "¿Podés acertar las cinco?"],
  intermedio: ["¿Prestaste atención a la serie?", "¿Sos fan de la serie?", "¿Cuántos detalles viste?"],
  avanzado: ["Solo para fans de la serie", "¿Viste estos detalles?", "Nadie acierta las cinco"],
};
const POR_VIDEO = 5;
const PENDIENTES = "accio-pendientes";
const HISTORIAL = "accio-usadas";

const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio o bloqueado */ } };

async function planilla(cuerpo) {
  const r = await fetch("/api/planilla", cuerpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) } : { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

/** Primero manda lo que quedó sin anotar y después lee qué preguntas ya se usaron. */
async function estado() {
  let e = await planilla();
  const pend = leer(PENDIENTES);
  if (e.conectada && pend.length) {
    while (pend.length) { await planilla(pend[0]); pend.shift(); guardar(PENDIENTES, pend); }
    e = await planilla();
  }
  if (!e.conectada) {
    const local = leer(HISTORIAL);
    e = { conectada: false, usadas: local, videos: Math.floor(local.length / POR_VIDEO) };
  }
  return { ...e, usadas: new Set(e.usadas) };
}

function mezclar(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function elegir(libres) {
  // Sin repetir ilustración dentro del video, salvo que no quede otra.
  const orden = mezclar(libres), out = [], imgs = new Set();
  for (const q of orden) if (out.length < POR_VIDEO && !imgs.has(q.imagen)) { out.push(q); imgs.add(q.imagen); }
  for (const q of orden) if (out.length < POR_VIDEO && !out.includes(q)) out.push(q);
  return out;
}

function spoilers(preguntas) {
  const eps = [...new Set(preguntas.map((q) => +q.episodio))].sort((a, b) => a - b);
  if (eps.length === 1) return `Con spoilers del episodio ${eps[0]}`;
  return `Con spoilers de los episodios ${eps.slice(0, -1).join(", ")} y ${eps.at(-1)}`;
}

function mostrarUsadas(preguntas) {
  $("usadasLista").replaceChildren(...preguntas.map((q) => {
    const li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span");
    b.textContent = q.pregunta;
    s.textContent = `${q.correcta}) ${q[`opcion_${q.correcta.toLowerCase()}`]}, episodio ${q.episodio}`;
    li.append(b, s);
    for (const u of q.fuentes.split(/\s+/)) {
      const a = document.createElement("a");
      a.href = u; a.target = "_blank"; a.rel = "noopener"; a.textContent = new URL(u).hostname.replace("www.", "");
      li.append(a);
    }
    return li;
  }));
  $("usadas").hidden = false;
}

export async function initAuto({ tipo, segundos, load, generate }) {
  const cuerpo = document.body.classList;
  const msg = (t) => { $("autoMsg").textContent = t; };
  const btn = $("autoBtn");
  let banco = [], ocupado = false;

  $("auto").hidden = false;
  cuerpo.add("auto");
  $("manualBtn").onclick = () => {
    const manual = !cuerpo.toggle("auto");
    $("manualBtn").textContent = manual ? "Volver a generar con un clic" : "Hacerlo con mi propio material";
    $("autoTitulo").hidden = $("niveles").hidden = btn.hidden = $("sheetState").hidden = manual;
    $("usadas").hidden = true;
    msg("");
  };

  $("niveles").replaceChildren(...Object.keys(NOMBRES).map((n, i) => {
    const l = document.createElement("label"); l.className = "nivel";
    const r = document.createElement("input"); r.type = "radio"; r.name = "dificultad"; r.value = n; r.checked = !i;
    const b = document.createElement("b"); b.textContent = NOMBRES[n];
    const t = document.createElement("span"); t.textContent = `${segundos[n]} segundos por pregunta`;
    const q = document.createElement("span"); q.id = `quedan-${n}`;
    l.append(r, b, t, q);
    return l;
  }));

  const libres = (n, e) => banco.filter((q) => q.nivel === n && !e.usadas.has(q.id));
  const pintar = (e) => {
    for (const n of Object.keys(NOMBRES)) {
      const v = Math.floor(libres(n, e).length / POR_VIDEO);
      $(`quedan-${n}`).textContent = v ? `Alcanza para ${v} ${v === 1 ? "video" : "videos"} sin repetir` : "Sin preguntas nuevas";
    }
    $("sheetState").textContent = e.conectada
      ? `Planilla de Drive conectada. Videos anotados: ${e.videos}.`
      : "La planilla de Drive todavía no está conectada. Por ahora las preguntas usadas se recuerdan solo en este navegador.";
  };

  btn.onclick = async () => {
    if (ocupado) return;
    ocupado = btn.disabled = true; $("manualBtn").disabled = true;
    const nivel = document.querySelector("[name=dificultad]:checked").value;
    try {
      msg("Revisando la planilla…");
      if (!banco.length) banco = await loadBank(tipo);
      const e = await estado();
      pintar(e);
      const disponibles = libres(nivel, e);
      if (disponibles.length < POR_VIDEO) {
        msg(`Ya usaste todas las preguntas de nivel ${nivel}. Probá con otra dificultad o sumá preguntas al banco.`);
        return;
      }
      msg("Eligiendo las preguntas…");
      const preguntas = elegir(disponibles);
      const titulo = TITULOS[nivel][e.videos % TITULOS[nivel].length];
      await load(await bankFiles(tipo, preguntas), { titulo, subtitulo: spoilers(preguntas), nivel });
      cuerpo.add("listo");
      mostrarUsadas(preguntas);
      msg("Armando el video…");
      $("step3").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      if (!(await generate())) { msg("El video no se terminó. Estas preguntas siguen disponibles."); return; }

      const anotar = { nivel, titulo, ids: preguntas.map((q) => q.id) };
      if (!e.conectada) {
        guardar(HISTORIAL, [...leer(HISTORIAL), ...anotar.ids]);
        msg("Video listo.");
      } else {
        guardar(PENDIENTES, [...leer(PENDIENTES), anotar]); // queda guardado por si falla la conexión
        try {
          const r = await planilla(anotar);
          guardar(PENDIENTES, leer(PENDIENTES).filter((p) => p.ids[0] !== anotar.ids[0]));
          msg(`Video listo y anotado en la planilla como video ${r.video}.`);
        } catch (err) {
          msg(`Video listo, pero no se anotó en la planilla. Se va a anotar solo antes del próximo video. ${err.message}`);
          return;
        }
      }
      pintar(await estado());
    } catch (err) {
      msg(err.message);
    } finally {
      ocupado = btn.disabled = false; $("manualBtn").disabled = false;
    }
  };

  try {
    banco = await loadBank(tipo);
    pintar(await estado());
  } catch (err) { msg(err.message); }
  btn.disabled = false;
}
