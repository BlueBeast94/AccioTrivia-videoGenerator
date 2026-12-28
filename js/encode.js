// Arma el MP4 dentro del navegador: WebCodecs comprime el video y el audio, mp4-muxer arma el archivo.
import { Muxer, ArrayBufferTarget } from "./vendor/mp4-muxer.mjs";
import { W, H, FPS } from "./engine.js";

const SR = 48000;

export function browserSupported() {
  return "VideoEncoder" in window && "AudioEncoder" in window && "OffscreenCanvas" in window;
}

async function decodeAudio(src) {
  const buf = src instanceof Blob ? await src.arrayBuffer() : await (await fetch(src)).arrayBuffer();
  const ctx = new OfflineAudioContext(2, SR, SR);
  return ctx.decodeAudioData(buf);
}

/** Mezcla la música (recortada, con fade) y los sonidos en un AudioBuffer estéreo. */
export async function mixAudio({ total, music, musicVol = 1, fadeOut = 3, loop = false, sounds, events, sfxVol = 1 }) {
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  if (music) {
    const m = await decodeAudio(music);
    const end = loop ? total : Math.min(total, m.duration);
    const fade = Math.min(fadeOut, end / 3);
    const src = ctx.createBufferSource(); src.buffer = m; src.loop = loop;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(musicVol, 0.4);
    g.gain.setValueAtTime(musicVol, end - fade);
    g.gain.linearRampToValueAtTime(0, end);
    src.connect(g).connect(ctx.destination);
    src.start(0); src.stop(end);
  }
  const decoded = {};
  for (const [k, v] of Object.entries(sounds || {})) if (v) decoded[k] = await decodeAudio(v);
  const sg = ctx.createGain(); sg.gain.value = sfxVol; sg.connect(ctx.destination);
  for (const [t, kind] of events) {
    if (!decoded[kind]) continue;
    const s = ctx.createBufferSource(); s.buffer = decoded[kind]; s.connect(sg); s.start(t);
  }
  return ctx.startRendering();
}

async function pickVideoCodec() {
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.420028", "avc1.640033"]) {
    const cfg = { codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS, avc: { format: "avc" } };
    if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
  }
  throw new Error("Este navegador no puede comprimir video H.264. Probá con Chrome o Edge actualizado.");
}

async function pickAudioCodec() {
  for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate: 192_000 };
    if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux };
  }
  return null;
}

/**
 * renderer: TriviaRenderer. audio: AudioBuffer (o null).
 * onProgress(fracción, texto). Devuelve un Blob video/mp4.
 */
export async function encodeMP4(renderer, audio, { onProgress, signal } = {}) {
  const vcfg = await pickVideoCodec();
  const acodec = audio ? await pickAudioCodec() : null;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: W, height: H, frameRate: FPS },
    audio: acodec ? { codec: acodec.mux, numberOfChannels: 2, sampleRate: SR } : undefined,
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (err = e) });
  venc.configure(vcfg);

  // audio primero (es rápido)
  if (acodec) {
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => (err = e) });
    aenc.configure(acodec.cfg);
    const L = audio.getChannelData(0), R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L;
    const CH = 4800;
    for (let i = 0; i < L.length; i += CH) {
      const n = Math.min(CH, L.length - i);
      const data = new Float32Array(n * 2);
      data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
      aenc.encode(ad); ad.close();
    }
    await aenc.flush(); aenc.close();
  }

  const cv = new OffscreenCanvas(W, H);
  const ctx = cv.getContext("2d", { alpha: false });
  const total = renderer.totalFrames;
  const t0 = performance.now();
  for (let f = 0; f < total; f++) {
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    if (err) throw err;
    renderer.drawFrame(ctx, f);
    const vf = new VideoFrame(cv, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(vf, { keyFrame: f % (FPS * 2) === 0 });
    vf.close();
    while (venc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1));
    if (f % 6 === 0) {
      const el = (performance.now() - t0) / 1000, left = (el / (f + 1)) * (total - f - 1);
      onProgress?.((f + 1) / total, `Cuadro ${f + 1} de ${total} · faltan ~${Math.ceil(left)} s`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await venc.flush(); venc.close();
  if (err) throw err;
  muxer.finalize();
  onProgress?.(1, "Listo");
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}
