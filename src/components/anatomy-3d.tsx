import { diffEdges } from "@/lib/arcieri/ghost-outline";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boneCal, buildModel, depthMemo, isStickBow, setBowInches, setBowKind, v3, type BoneCal, type Build, type ImageFrame, type Model, type PrePose, type V3 } from "@/lib/arcieri/anatomy-model";
import { readMainGear } from "@/lib/arcieri/main-gear";
import { solveMotion } from "@/lib/arcieri/motion-solve";
import { aimScene, type AimInfo, type AimSetup } from "@/lib/arcieri/aim-view";
import { useArcherSetup } from "@/lib/arcieri/setup";
import { bodySlices, buildFrom, overlap, rasterAura, sliceWidth, type Aura } from "@/lib/arcieri/aura";
import { createAnatomyRenderer, lookAt, mul4, perspective } from "@/lib/arcieri/anatomy-render";
import { BODY_CREDIT, loadBody } from "@/lib/arcieri/anatomy-body";
import { AVATAR_KEY } from "@/lib/arcieri/avatar";
import { useLocalState } from "@/lib/arcieri/local-store";
import { mixLm, sideEvidence, swapSides, type Gear, type Hand, type Landmark } from "@/lib/arcieri/pose-analysis";
import { unpackLm, type PackedLm } from "@/lib/arcieri/gesture-record";
import { saveFile } from "@/lib/arcieri/native";
import { withPosture } from "@/lib/arcieri/posture-ref";
import { watchOnScreen } from "@/lib/arcieri/on-screen";
import { cx } from "./kit";
import { Glyph } from "./icons";

const lerpN = (a: number | undefined, b: number | undefined, k: number) => (a == null ? b : b == null ? a : a + (b - a) * k);
/** punti del video tra due campioni */
function lerpLm(a: Landmark[], b: Landmark[], k: number): Landmark[] {
  return a.map((p, j) => {
    const q = b[j];
    if (!p || !q) return p ?? q;
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: lerpN(p.z, q.z, k), visibility: lerpN(p.visibility, q.visibility, k), xw: lerpN(p.xw, q.xw, k), yw: lerpN(p.yw, q.yw, k), zw: lerpN(p.zw, q.zw, k), zd: lerpN(p.zd, q.zd, k) };
  });
}
const lerpV = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** posa risolta tra due campioni: ossa, arco e palmi interpolati (i versi rinormalizzati) */
function lerpPre(a: PrePose, b: PrePose, k: number): PrePose {
  const J: Record<number, V3> = {};
  for (const key of Object.keys(a.J)) {
    const id = Number(key);
    const q = b.J[id];
    J[id] = q ? lerpV(a.J[id], q, k) : a.J[id];
  }
  const bow = a.bow && b.bow ? { n: v3.norm(lerpV(a.bow.n, b.bow.n, k)), u: v3.norm(lerpV(a.bow.u, b.bow.u, k)), half: a.bow.half + (b.bow.half - a.bow.half) * k, nocked: k < 0.5 ? a.bow.nocked : b.bow.nocked } : k < 0.5 ? a.bow : b.bow;
  const pl = (x?: V3, y?: V3) => (x && y ? v3.norm(lerpV(x, y, k)) : k < 0.5 ? x : y);
  const palms = a.palms || b.palms ? { L: pl(a.palms?.L, b.palms?.L), R: pl(a.palms?.R, b.palms?.R) } : undefined;
  return { ...(k < 0.5 ? a : b), J, bow, palms };
}

/** punti con sinistra e destra scambiate, una volta sola per fotogramma (la stessa posa resta la stessa) */
const mirrored = new WeakMap<Landmark[], Landmark[]>();
function mirrorCache(lm: Landmark[]) {
  let m = mirrored.get(lm);
  if (!m) {
    m = swapSides(lm);
    mirrored.set(lm, m);
  }
  return m;
}

/**
 * Analisi del gesto in 3D: corpo traslucido con scheletro e muscoli al lavoro, arco e freccia,
 * quote come in un laboratorio (angoli dei gomiti, spalle, testa, anca, allungo, ancoraggio).
 * Segue i punti registrati: dal vivo, dal video o dalla sequenza salvata nello storico.
 * Le profondità arrivano da una ripresa 2D: sono stime.
 */

type Layer = "pelle" | "muscolo" | "osso" | "nervo" | "punti" | "quote";
type Seq = { t: number; lm: PackedLm }[];

/** punti al tempo t della sequenza salvata, interpolati */
function seqAt(seq: Seq, t: number): Landmark[] | null {
  if (!seq.length) return null;
  if (seq.length === 1 || t <= seq[0].t) return unpackLm(seq[0].lm);
  for (let i = 1; i < seq.length; i++) {
    if (t <= seq[i].t) {
      const a = seq[i - 1], b = seq[i];
      const k = (t - a.t) / Math.max(1e-3, b.t - a.t);
      const la = unpackLm(a.lm);
      const lb = unpackLm(b.lm);
      if (!la || !lb || la.length !== lb.length) return la ?? lb;
      return la.map((p, j) => mixLm(p, lb[j], k));
    }
  }
  return unpackLm(seq[seq.length - 1].lm);
}

/** camera che inquadra il corpo da un angolo (yaw, pitch) con lo zoom scelto */
function sceneCamera(camSm: { c: V3; h: number }, c: { yaw: number; pitch: number; zoom: number }, W: number, H: number) {
  const target3: V3 = camSm.c;
  const fov = (34 * Math.PI) / 180;
  const fit = (camSm.h * 0.62) / Math.tan(fov / 2) / Math.min(1, W / H + 0.15);
  const dist = Math.max(1.6, fit) / c.zoom;
  const eye: V3 = [target3[0] + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, target3[1] + Math.sin(c.pitch) * dist, target3[2] + Math.cos(c.yaw) * Math.cos(c.pitch) * dist];
  return { eye, VP: mul4(perspective(fov, W / H, 0.05, 30), lookAt(eye, target3)) };
}

/** ingrandimento del video nel riquadro (pizzico sullo scheletro): la sagoma lo segue */
export type View2d = { z: number; x: number; y: number };

/**
 * Camera "come il video": proiezione parallela del fotogramma, così ogni punto della sagoma cade
 * esattamente sul punto trovato nel video (larghezza e altezza della sagoma vengono dal video, la
 * profondità no: una prospettiva qualsiasi li spostava). Girando con il dito ruota attorno al corpo
 * e il fotogramma resta allineato; v2d riporta lo stesso ingrandimento del video nel riquadro.
 */
function videoCamera(fr: ImageFrame, pivot: V3, c: { yaw: number; pitch: number; zoom: number }, W: number, H: number, v2d?: View2d | null) {
  const fw = Math.max(0.1, fr.x1 - fr.x0);
  const fh = Math.max(0.1, fr.yTop - fr.yBot);
  const ca = W / H;
  // il fotogramma intero nel riquadro, come object-contain del video
  let hw = fw / 2;
  let hh = fh / 2;
  if (ca > fw / fh) hw = hh * ca;
  else hh = hw / ca;
  const ox = (fr.x0 + fr.x1) / 2 - pivot[0];
  const oy = (fr.yTop + fr.yBot) / 2 - pivot[1];
  const z = c.zoom;
  const l = (ox - hw) / z;
  const r = (ox + hw) / z;
  const b = (oy - hh) / z;
  const t = (oy + hh) / z;
  const dist = 8;
  const near = 0.5;
  const far = 16;
  const eye: V3 = [pivot[0] + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, pivot[1] + Math.sin(c.pitch) * dist, pivot[2] + Math.cos(c.yaw) * Math.cos(c.pitch) * dist];
  const P = new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (far - near), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(far + near) / (far - near), 1]);
  let VP = mul4(P, lookAt(eye, pivot));
  if (v2d && (v2d.z !== 1 || v2d.x || v2d.y)) {
    // lo stesso translate+scale (origine in alto a sinistra) del video, in coordinate dello schermo
    const M = new Float32Array([v2d.z, 0, 0, 0, 0, v2d.z, 0, 0, 0, 0, 1, 0, v2d.z - 1 + (2 * v2d.x) / Math.max(1, W), 1 - v2d.z - (2 * v2d.y) / Math.max(1, H), 0, 1]);
    VP = mul4(M, VP);
  }
  return { eye, VP };
}

/** sguardo nella visuale dell'arciere: ingrandimento e quanto ci si scosta dall'oro (radianti) */
export type AimCam = { zoom: number; yaw: number; pitch: number };
const AIM_FOV = (30 * Math.PI) / 180;

/** la camera nell'occhio di mira, che guarda l'oro (o poco accanto, se si è spostato lo sguardo) */
function aimCamera(info: AimInfo, c: AimCam, W: number, H: number) {
  const d0 = v3.norm(v3.sub(info.gold, info.eye));
  const yaw = Math.atan2(d0[0], d0[2]) + c.yaw;
  const pitch = Math.asin(Math.max(-1, Math.min(1, d0[1]))) + c.pitch;
  const dir: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const fov = AIM_FOV / Math.max(0.3, c.zoom);
  const VP = mul4(perspective(fov, W / H, 0.03, 170), lookAt(info.eye, v3.add(info.eye, dir)));
  return { VP, eye: info.eye, dir };
}

/**
 * Campo di tiro dietro il paglione (sotto il 3D): cielo, foschia all'orizzonte e una fila di alberi
 * lontani (a 165 m, fissi nel mondo). Il prato e il paglione li disegna il 3D sopra.
 */
function paintField(ctx: CanvasRenderingContext2D, VP: Float32Array, eye: V3, dir: V3, W: number, H: number) {
  const proj = (p: V3): [number, number, number] => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12];
    const y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    return [((x / w) * 0.5 + 0.5) * W, (1 - ((y / w) * 0.5 + 0.5)) * H, w];
  };
  const flat = v3.norm([dir[0], 0, dir[2]]);
  const hz = proj(v3.add([eye[0], eye[1], eye[2]], v3.mul(flat, 5000)))[1];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sky = ctx.createLinearGradient(0, Math.min(0, hz - H), 0, Math.max(hz, 1));
  sky.addColorStop(0, "#6f95b3");
  sky.addColorStop(0.75, "#a9bfcc");
  sky.addColorStop(1, "#cdd7da");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, Math.max(0, Math.min(H, hz)));
  ctx.fillStyle = "#b3c2c7";
  ctx.fillRect(0, Math.max(0, hz), W, Math.max(0, H - hz));
  // alberi lontani: chiome irregolari, già velate dall'aria
  const az0 = Math.atan2(flat[0], flat[2]);
  const span = 1.4;
  const N = 700;
  const top: [number, number][] = [];
  const base: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const az = az0 - span + (2 * span * i) / N;
    // chiome tonde larghe 6-9 m su una linea che sale e scende piano
    const ph = (az * Math.PI * 165) / 7.5 + 1.4 * Math.sin(az * 17);
    const bump = Math.sqrt(Math.abs(Math.sin(ph)));
    const h = 7 + 1.1 * Math.sin(az * 5 + 0.4) + 0.8 * Math.sin(az * 13 + 1.3) + 2.6 * bump * (0.65 + 0.35 * Math.sin(az * 41 + 2.1));
    const at: V3 = [eye[0] + Math.sin(az) * 165, h, eye[2] + Math.cos(az) * 165];
    const pt = proj(at);
    const pb = proj([at[0], -1, at[2]]);
    if (pt[2] <= 0) continue;
    top.push([pt[0], pt[1]]);
    base.push([pb[0], pb[1]]);
  }
  if (top.length > 1) {
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (const q of top) ctx.lineTo(q[0], q[1]);
    for (let i = base.length - 1; i >= 0; i--) ctx.lineTo(base[i][0], base[i][1]);
    ctx.closePath();
    const tg = ctx.createLinearGradient(0, Math.min(...top.map((q) => q[1])), 0, hz);
    tg.addColorStop(0, "#617669");
    tg.addColorStop(1, "#7b8d84");
    ctx.fillStyle = tg;
    ctx.fill();
  }
}

/** come si guarda nella visuale: tiro istintivo (si guarda l'oro) o mira con la punta della freccia (gap) */
export type AimMode = "istintivo" | "punta";

/**
 * Sopra il 3D, con le scritte: la traiettoria tratteggiata, dove l'asta punta (sopra l'oro, la freccia poi
 * scende), dove si vede la punta della freccia sul bersaglio e dove si guarda. Nel tiro istintivo lo sguardo
 * resta sull'oro e la punta si vede solo di lato; nella mira con la punta si mette la punta sul suo punto.
 */
function paintAimHud(ctx: CanvasRenderingContext2D, VP: Float32Array, info: AimInfo, W: number, H: number, dpr: number, mode: AimMode = "istintivo") {
  const proj = (p: V3): [number, number] | null => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12];
    const y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    if (w < 0.05) return null;
    return [((x / w) * 0.5 + 0.5) * W, (1 - ((y / w) * 0.5 + 0.5)) * H];
  };
  const cm = (v: number) => `${Math.abs(Math.round(v))} cm ${v < 0 ? "sotto" : "sopra"} l'oro`;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineCap = "round";
  // traiettoria
  ctx.beginPath();
  let on = false;
  for (const p of info.path) {
    const q = proj(p);
    if (!q) {
      on = false;
      continue;
    }
    if (on) ctx.lineTo(q[0], q[1]);
    else ctx.moveTo(q[0], q[1]);
    on = true;
  }
  ctx.setLineDash([5 * dpr, 4 * dpr]);
  ctx.lineWidth = 1.4 * dpr;
  ctx.strokeStyle = "rgba(255, 224, 140, 0.85)";
  ctx.stroke();
  ctx.setLineDash([]);
  /** etichetta su fondo scuro, accanto a un punto, a destra se c'è posto */
  const label = (q: [number, number], text: string, col: string, dy = 0) => {
    ctx.font = `600 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    const w = ctx.measureText(text).width + 12 * dpr;
    const h = 18 * dpr;
    let x = q[0] + 12 * dpr;
    let below = 0;
    if (x + w > W - 4 * dpr) x = q[0] - 12 * dpr - w;
    if (x < 4 * dpr) {
      // non ci sta né a destra né a sinistra: sotto il punto, dentro lo schermo
      x = Math.max(4 * dpr, Math.min(W - w - 4 * dpr, q[0] - w / 2));
      below = 14 * dpr + h / 2;
    }
    const y = Math.max(4 * dpr, Math.min(H - h - 4 * dpr, q[1] - h / 2 + dy + below));
    ctx.fillStyle = "rgba(10, 14, 18, 0.72)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 9 * dpr);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + 6 * dpr, y + h / 2 + 0.5 * dpr);
  };
  const ring = (q: [number, number], r: number, col: string, wdt: number) => {
    ctx.beginPath();
    ctx.arc(q[0], q[1], r * dpr, 0, Math.PI * 2);
    ctx.lineWidth = wdt * dpr;
    ctx.strokeStyle = col;
    ctx.stroke();
  };
  const g = proj(info.gold);
  const a = proj(info.aimPt);
  const sh = proj(info.shaftPt);
  // dove punta l'asta: sopra l'oro (in entrambe le viste, piccolo)
  if (sh) {
    ctx.beginPath();
    ctx.moveTo(sh[0] - 5 * dpr, sh[1]);
    ctx.lineTo(sh[0] + 5 * dpr, sh[1]);
    ctx.moveTo(sh[0], sh[1] - 5 * dpr);
    ctx.lineTo(sh[0], sh[1] + 5 * dpr);
    ctx.lineWidth = 1.4 * dpr;
    ctx.strokeStyle = "rgba(255, 224, 140, 0.95)";
    ctx.stroke();
    label(sh, `L'asta punta qui: ${cm(info.shaftCm)}`, "#ffe08c");
  }
  if (mode === "istintivo") {
    // lo sguardo sull'oro; la punta si vede solo di lato
    if (a) {
      ring(a, 5, "rgba(120, 225, 255, 0.55)", 1.2);
      label(a, "La punta: la vedi solo di lato", "rgba(175, 235, 255, 0.85)");
    }
    if (g) {
      ring(g, 9, "rgba(255, 255, 255, 0.95)", 2);
      ring(g, 15, "rgba(255, 255, 255, 0.45)", 1);
      label(g, "Guardi qui: il centro del bersaglio", "#ffffff");
    }
  } else {
    // mira con la punta: la punta va sul suo punto, a questa distanza dall'oro
    if (a && g) {
      ctx.beginPath();
      ctx.moveTo(a[0] + 18 * dpr, a[1]);
      ctx.lineTo(g[0] + 18 * dpr, g[1]);
      ctx.lineWidth = 1.2 * dpr;
      ctx.strokeStyle = "rgba(120, 225, 255, 0.9)";
      ctx.stroke();
      for (const q of [a, g]) {
        ctx.beginPath();
        ctx.moveTo(q[0] + 13 * dpr, q[1]);
        ctx.lineTo(q[0] + 23 * dpr, q[1]);
        ctx.stroke();
      }
    }
    if (g) ring(g, 6, "rgba(255, 255, 255, 0.7)", 1.2);
    if (a) {
      ring(a, 7, "rgba(120, 225, 255, 0.98)", 2);
      label(a, `Metti qui la punta: ${cm(info.gapCm)}`, "#9fe9ff", 0);
    }
  }
  ctx.restore();
}

/** dall'occhio si vede il proprio corpo come è: pelle vera e opaca, niente muscoli né ossa */
const AIM_LAYERS: Record<Layer, boolean> = { pelle: true, muscolo: false, osso: false, nervo: false, punti: false, quote: false };
/** il tono di pelle scelto nell'avatar (se c'è), altrimenti quello del personaggio della prova 3D */
/** con la pelle vera la sagoma è chiusa: dentro non si vedono muscoli e ossa, non si disegnano */
// pelle vera: muscoli e scheletro restano come scelti, sotto la pelle che li riveste (trasparente se accesi)
const realLayers = (L: Record<Layer, boolean>): Record<Layer, boolean> => ({ ...L, pelle: true });
/** una sola pelle: senza la pelle vera non si disegna nessuna pelle (il velo dell'atlante era una seconda pelle, più grossolana) */
const shownLayers = (L: Record<Layer, boolean>, real: boolean | undefined): Record<Layer, boolean> => (real ? realLayers(L) : { ...L, pelle: false });
function avatarSkin(): string | null {
  try {
    const raw = localStorage.getItem(AVATAR_KEY);
    const v = raw ? (JSON.parse(raw) as { skin?: unknown }) : null;
    return typeof v?.skin === "string" ? v.skin : null;
  } catch {
    return null;
  }
}

/** la sagoma nella visuale dell'arciere: scena girata con l'angolo balistico, camera nell'occhio */
function aimFrame(model: Model, setup: AimSetup, distanceM: number, hand: Hand, c: AimCam, W: number, H: number) {
  const sc = aimScene(model, setup, distanceM, hand);
  if (!sc) return null;
  return { ...sc, ...aimCamera(sc.info, c, W, H) };
}

/** la vista scelta nella sagoma 3D: la usano anche foto e video in alta definizione */
export const sagomaView: { yaw: number; pitch: number; zoom: number; layers: Record<Layer, boolean>; style?: SagomaStyle; /** pelle vera, chiusa e opaca, al posto del velo sopra muscoli e ossa */ real?: boolean; /** sagoma con la postura corretta secondo le tavole (non il gesto del video) */ fix?: boolean } = {
  yaw: 0,
  pitch: 0.06,
  zoom: 1,
  style: 0,
  layers: { pelle: false, muscolo: true, osso: true, nervo: true, punti: true, quote: true },
};

/**
 * Stile della tavola: 0 = studio (grafite, come i visori anatomici), 1 = tavola chiara (come un atlante
 * stampato). Sfondo, inchiostro delle quote e velo della pelle cambiano insieme.
 */
export type SagomaStyle = 0 | 1;
const BG: Record<SagomaStyle, [number, string][]> = {
  0: [
    [0, "#454c54"],
    [0.45, "#2b3035"],
    [0.8, "#191c20"],
    [1, "#101214"],
  ],
  1: [
    [0, "#fbfaf7"],
    [0.5, "#ecebe6"],
    [1, "#d6d4cd"],
  ],
};
const bgCss = (st: SagomaStyle) => `radial-gradient(ellipse at 45% 35%, ${BG[st].map(([k, c]) => `${c} ${Math.round(k * 100)}%`).join(", ")})`;
/** inchiostro sopra la sagoma: chiaro su fondo scuro, scuro su fondo chiaro */
const INK: Record<SagomaStyle, { ring: string; line: string; hand: string; dot: string; gold: string; cyan: string; warn: string }> = {
  0: { ring: "255,255,255", line: "rgba(255,255,255,0.55)", hand: "rgba(255,255,255,0.45)", dot: "rgba(255,255,255,0.8)", gold: "rgba(255,214,120,0.85)", cyan: "rgba(170,215,255,0.75)", warn: "rgba(255,160,110,0.8)" },
  1: { ring: "24,28,32", line: "rgba(24,28,32,0.5)", hand: "rgba(24,28,32,0.4)", dot: "rgba(24,28,32,0.75)", gold: "rgba(150,100,12,0.9)", cyan: "rgba(28,88,138,0.85)", warn: "rgba(190,75,35,0.9)" },
};

/**
 * Aura: la sagoma prende la corporatura dell'arciere. Su alcuni fotogrammi la silhouette della sagoma
 * vista come il video (che non si mostra) si confronta con la silhouette dell'arciere: larghezza a
 * fette di busto, testa, braccio dell'arco e gambe. Il rapporto mediano dà lo spessore di ogni parte,
 * poi si ricontrolla quanto le due silhouette coincidono (prima e dopo, 0..1).
 */
export async function auraFit(o: { frames: { lm: Landmark[]; aura: Aura }[]; aspect: number; hand: Hand; cal: BoneCal | null; /** per le prove: le due silhouette e le fette di ogni fotogramma */ debug?: (d: { S: Uint8Array; A: Uint8Array; W: number; H: number; slices: { p: [number, number]; d: [number, number]; wa: number; ws: number; g: string }[] }) => void }): Promise<{ build: Build; before: number; after: number; n: number } | null> {
  if (o.frames.length < 3) return null;
  const long = 320;
  const W = o.aspect >= 1 ? long : Math.max(16, Math.round(long * o.aspect));
  const H = o.aspect >= 1 ? Math.max(16, Math.round(long / o.aspect)) : long;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const R = createAnatomyRenderer(canvas, true);
  if (!R) return null;
  try {
    const body = (await loadBody("leggero")) ?? (await loadBody("pieno"));
    if (!body) return null;
    R.setBody(body, "leggero");
    const view = { yaw: 0, pitch: 0, zoom: 1 };
    const sil = (lm: Landmark[], build: Build | null) => {
      const model = buildModel(lm, o.aspect, o.hand, null, { ...(o.cal ?? {}), build: build ?? undefined });
      if (!model?.frame) return null;
      const { VP, eye } = videoCamera(model.frame, model.center, view, W, H);
      return R.silhouette(model, VP, eye, W, H);
    };
    const archers = o.frames.map((f) => ({ lm: f.lm, A: rasterAura(f.aura, W, H) }));
    /** quanto le due auree coincidono in media con una corporatura */
    const score = (build: Build | null) => {
      let sum = 0;
      let n = 0;
      for (const a of archers) {
        const S = sil(a.lm, build);
        if (!S) continue;
        sum += overlap(S, a.A);
        n += 1;
      }
      return n ? sum / n : 0;
    };
    const one: Build = { torso: 1, arm: 1, leg: 1, head: 1 };
    const before = score(null);
    // 1) quanto credere alla girata del busto stimata dal video: quella che fa coincidere meglio le auree
    let best = { turn: 1, s: before };
    for (const turn of [0.65, 0.3, 0]) {
      const sc = score({ ...one, turn });
      if (sc > best.s + 0.002) best = { turn, s: sc };
    }
    // 2) corporatura: per ogni parte (busto, braccia, gambe, testa) lo spessore che fa coincidere meglio le
    //    auree, a piccoli passi, due giri. Le fette dicono da che parte provare per prima
    const ratios: Record<"torso" | "arm" | "leg" | "head", number[]> = { torso: [], arm: [], leg: [], head: [] };
    for (const a of archers.slice(0, 4)) {
      const S = sil(a.lm, { ...one, turn: best.turn });
      if (!S) continue;
      const dbg: { p: [number, number]; d: [number, number]; wa: number; ws: number; g: string }[] = [];
      for (const sl of bodySlices(a.lm, o.hand, W, H)) {
        const wa = sliceWidth(a.A, W, H, sl);
        const ws = sliceWidth(S, W, H, sl);
        dbg.push({ p: sl.p, d: sl.d, wa, ws, g: sl.g });
        if (wa >= 3 && ws >= 3 && wa / ws > 0.5 && wa / ws < 2.2) ratios[sl.g].push(wa / ws);
      }
      o.debug?.({ S, A: a.A, W, H, slices: dbg });
    }
    const hint = buildFrom(ratios);
    let cur: Build = { ...one, turn: best.turn };
    let curS = best.s;
    for (let pass = 0; pass < 2; pass++) {
      for (const g of ["torso", "leg", "arm", "head"] as const) {
        // primo giro: quello che dicono le fette, poi un passo per parte; secondo giro: ritocchi
        const steps = pass === 0 ? [hint[g], hint[g] >= 1 ? 1.1 : 0.9] : [cur[g] * 0.95, cur[g] * 1.05];
        for (const k of steps) {
          const v = Math.max(0.7, Math.min(1.45, k));
          if (Math.abs(v - cur[g]) < 0.01) continue;
          const trial: Build = { ...cur, [g]: v };
          const sc = score(trial);
          if (sc > curS + 0.002) {
            cur = trial;
            curS = sc;
          }
        }
      }
    }
    const n = archers.length;
    const build = cur;
    const after = curS;
    return { build, before, after: Math.max(after, best.s), n };
  } finally {
    R.dispose();
  }
}

/**
 * Pittore della sagoma 3D fuori schermo, in alta definizione (foto 4K, video 1080p): stesso corpo,
 * stessa luce, stessa vista dello schermo, con lo sfondo e i crediti dell'atlante anatomico.
 */
export async function sagomaPainter(W: number, H: number, quality: "hd" | "pieno" = "hd", /** scala di testi e linee (come lo schermo); se manca, come un telefono largo 440 punti */ hudScale?: number) {
  const gl = document.createElement("canvas");
  gl.width = W;
  gl.height = H;
  const R = createAnatomyRenderer(gl, true);
  if (!R) return null;
  // il corpo in piena definizione dell'atlante (si scarica la prima volta), altrimenti quello dello schermo;
  // per preparare il play fluido basta quello dello schermo (più veloce)
  const body = (quality === "hd" ? await loadBody("hd") : null) ?? (await loadBody("pieno")) ?? (await loadBody("leggero"));
  if (body) R.setBody(body, "pieno");
  await R.gearLoaded();
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  // il testo e le linee come sullo schermo di un telefono largo 400 punti
  const dpr = hudScale ?? Math.min(W, H) / 440;
  let camSm: { c: V3; h: number } | null = null;
  let lastT = 0;
  const memo = depthMemo();
  return {
    canvas: out,
    /** articolazioni del corpo dell'ultima immagine (per le prove e per chi disegna sopra) */
    joints: () => R.joints(),
    /** disegna la posa; smooth: inquadratura che segue piano (video), altrimenti esatta (foto) */
    paint(o: { lm: Landmark[]; aspect: number; hand: Hand; gear: Gear | null; cal: BoneCal | null; time: number; smooth?: boolean; view?: typeof sagomaView; /** centro dell'inquadratura scelto dal modello (es. una mano), per i dettagli */ at?: (m: Model) => V3; /** inquadratura "come il video" (con l'eventuale ingrandimento, in frazioni del riquadro) */ frameView?: { z: number; nx: number; ny: number } | null; /** crediti scritti sull'immagine (no per i fotogrammi del play: sotto c'è già la riga) */ credit?: boolean; /** posa già risolta sull'intero video (motion-solve) */ pre?: PrePose | null; /** visuale dell'arciere con il paglione */ aim?: { setup: AimSetup; distanceM: number; cam?: AimCam; mode?: AimMode } | null }) {
      const view = o.view ?? sagomaView;
      const model = withPosture(Boolean(view.fix), () => buildModel(o.lm, o.aspect, o.hand, o.gear, o.cal, o.pre ? null : o.smooth ? memo : null, o.time, o.pre ?? null));
      if (o.aim) {
        const af = model ? aimFrame(model, o.aim.setup, o.aim.distanceM, o.hand, o.aim.cam ?? { zoom: 1, yaw: 0, pitch: 0 }, W, H) : null;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (!af) return false;
        R.setStyle(2);
        R.setSkin(avatarSkin());
        paintField(ctx, af.VP, af.eye, af.dir, W, H);
        R.clear(W, H);
        R.draw(af.model, af.VP, af.eye, o.time, AIM_LAYERS, null, false, af.info.cut);
        ctx.drawImage(gl, 0, 0);
        paintAimHud(ctx, af.VP, af.info, W, H, dpr, o.aim.mode ?? "istintivo");
        if (o.credit === false) return true;
        ctx.font = `500 ${Math.round(9 * dpr)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillText(BODY_CREDIT, W / 2, H - 8 * dpr);
        return true;
      }
      const g = ctx.createRadialGradient(W * 0.45, H * 0.35, 0, W * 0.45, H * 0.35, Math.max(W, H) * 0.8);
      const st: SagomaStyle = view.style ?? 0;
      R.setStyle(st);
      if (view.real) {
        R.setStyle(2);
        R.setSkin(avatarSkin());
      }
      const lay = shownLayers(view.layers, view.real);
      for (const [k, c] of BG[st]) g.addColorStop(k, c);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (!model) return false;
      const dt = Math.max(0, Math.min(0.2, o.time - lastT));
      lastT = o.time;
      const kc = camSm && o.smooth ? 1 - Math.exp(-dt / 0.35) : 1;
      camSm = camSm && o.smooth
        ? { c: [camSm.c[0] + (model.center[0] - camSm.c[0]) * kc, camSm.c[1] + (model.height * 0.5 - camSm.c[1]) * kc, camSm.c[2] + (model.center[2] - camSm.c[2]) * kc], h: camSm.h + (model.height - camSm.h) * kc }
        : { c: [model.center[0], model.height * 0.5, model.center[2]], h: model.height };
      const fv = o.frameView;
      const { VP, eye } = fv && model.frame && !o.at
        ? videoCamera(model.frame, camSm.c, view, W, H, { z: fv.z, x: fv.nx * W, y: fv.ny * H })
        : sceneCamera(o.at ? { c: o.at(model), h: camSm.h } : camSm, view, W, H);
      R.clear(W, H);
      R.draw(model, VP, eye, o.time, lay, null, false);
      paintStage(ctx, model, VP, W, H, st);
      ctx.drawImage(gl, 0, 0);
      paintHud(ctx, model, VP, W, H, dpr, lay, o.time, st, R.joints());
      // crediti dell'atlante (licenze CC BY e CC BY-SA): restano sull'immagine
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (o.credit === false) return true;
      ctx.font = `500 ${Math.round(9 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = st ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.55)";
      ctx.fillText(BODY_CREDIT, W / 2, H - 8 * dpr);
      return true;
    },
    /** paglione, visuale e prato pronti per la visuale dell'arciere */
    aimReady() {
      return R.loadTarget();
    },
    dispose() {
      R.dispose();
    },
  };
}


export function Anatomy3D({
  lm = null,
  lmRef,
  gearRef,
  seq,
  calFrames,
  aspect,
  hand,
  className = "h-[26rem]",
  inBox = false,
  mirror = false,
  transport,
  view2d,
  build,
  track,
  clock,
  phase = null,
  marks = null,
  onSkeleton,
  bowGuess = null,
}: {
  /** arco visto nel video (bow-kind): «bastone» = un legno solo, sottile sopra e sotto la mano */
  bowGuess?: "bastone" | "ricurvo" | null;
  /** fase del tiro adesso (es. «Ancoraggio · tiro 1»), mostrata a schermo intero sopra la figura */
  phase?: string | null;
  /** inizio delle fasi in frazioni della durata: tacche sulla barra del video */
  marks?: number[] | null;
  /** a schermo intero: torna al video con lo scheletro */
  onSkeleton?: () => void;
  /**
   * Tutti i fotogrammi dell'analisi: la sagoma si prepara una volta (immagine per immagine, come il video)
   * e durante il play si mostrano quelle, sincronizzate con il video: fluida anche sui telefoni più lenti
   */
  track?: { t: number[]; at: (i: number) => { lm: Landmark[] | null; gear: Gear | null; /** dentro un tiro (freccia sulla corda) */ armed?: boolean } } | null;
  /** il tempo del video, letto a ogni immagine dello schermo */
  clock?: () => number;
  /** corporatura presa dall'aura dell'arciere (silhouette nel video): spessore di busto, braccia, gambe, testa */
  build?: Build | null;
  /** ingrandimento del video nel riquadro: la sagoma "come il video" lo segue */
  view2d?: View2d | null;
  /** sinistra e destra del modello scambiate rispetto al video (lette al contrario): si raddrizzano per il 3D */
  mirror?: boolean;
  /** comandi del video, per guardarlo anche a schermo intero */
  transport?: { playing: boolean; time: number; duration: number; onToggle: () => void; onSeek: (t: number) => void; step?: number };
  /** arco e freccia trovati nel video (quando è fermo): il 3D li usa al posto di quelli stimati */
  gearRef?: { current: Gear | null };
  /** dentro il riquadro del video: i comandi vanno in basso, in alto a destra c'è la scelta della vista */
  inBox?: boolean;
  lm?: Landmark[] | null;
  lmRef?: { current: Landmark[] | null };
  seq?: Seq | null;
  /** tutti i fotogrammi letti dal video: danno le lunghezze vere delle ossa dell'arciere */
  calFrames?: (Landmark[] | null)[] | null;
  aspect: number;
  hand: Hand;
  className?: string;
}) {
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const hudCanvas = useRef<HTMLCanvasElement>(null);
  /** sotto il corpo: fondo da studio, luce e ombre a terra */
  const stageCanvas = useRef<HTMLCanvasElement>(null);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ pelle: false, muscolo: true, osso: true, nervo: true, punti: false, quote: false });
  // punti e misure partono spenti: la sagoma si apre pulita, le scritte si accendono dal tasto «Punti e misure»
  const layersRef = useRef(layers);
  layersRef.current = layers;
  // stile della tavola (studio scuro o tavola chiara), ricordato sul telefono
  const [style, setStyleS] = useState<SagomaStyle>(() => {
    try {
      return localStorage.getItem("sagoma-stile") === "1" ? 1 : 0;
    } catch {
      return 0;
    }
  });
  const styleRef = useRef(style);
  styleRef.current = style;
  // pelle vera (il corpo chiuso del personaggio, con la grana della pelle) o velo di vetro sull'anatomia
  const [real, setRealS] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sagoma-pelle-vera") === "1";
    } catch {
      return false;
    }
  });
  const realRef = useRef(real);
  realRef.current = real;
  const setReal = (v: boolean) => {
    setRealS(v);
    try {
      localStorage.setItem("sagoma-pelle-vera", v ? "1" : "0");
    } catch {
      /* niente memoria: vale per ora */
    }
  };
  // postura corretta: la sagoma si mette come nelle tavole (busto, braccio, gomito, piedi), il video resta com'è
  const [fixPose, setFixPoseS] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sagoma-postura-corretta") === "1";
    } catch {
      return false;
    }
  });
  const fixRef = useRef(fixPose);
  fixRef.current = fixPose;
  const setFixPose = (v: boolean) => {
    setFixPoseS(v);
    try {
      localStorage.setItem("sagoma-postura-corretta", v ? "1" : "0");
    } catch {
      /* niente memoria: vale per ora */
    }
  };
  // postura corretta in trasparenza: il corpo resta il tuo, il contorno verde è lo stesso corpo messo come si deve
  const [ghost, setGhostS] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sagoma-postura-ombra") === "1";
    } catch {
      return false;
    }
  });
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const setPosture = (mode: "tu" | "corretta" | "insieme") => {
    setFixPose(mode === "corretta");
    setGhostS(mode === "insieme");
    try {
      localStorage.setItem("sagoma-postura-ombra", mode === "insieme" ? "1" : "0");
    } catch {
      /* niente memoria: vale per ora */
    }
  };
  const setStyle = (v: SagomaStyle) => {
    setStyleS(v);
    try {
      localStorage.setItem("sagoma-stile", String(v));
    } catch {
      /* niente memoria: vale per ora */
    }
  };
  // si parte come la ripresa del video (di fronte), fermi: si gira con il dito
  // nel riquadro del video si parte "come il video": stessa inquadratura, punto su punto
  const homePitch = inBox ? 0 : 0.06;
  const cam = useRef({ yaw: 0, pitch: homePitch, zoom: 1, auto: false, home: false });
  /** girata rispetto al video: compare «Come il video» per tornare davanti */
  const [turned, setTurned] = useState(false);
  const turnedRef = useRef(false);
  /** si sta girando o avvicinando con le dita: si usa il corpo leggero */
  const dragging = useRef(false);
  const [auto, setAuto] = useState(false);
  /** a tutto schermo: il riquadro copre l'app (e, dove il telefono lo permette, anche le barre del sistema) */
  const [full, setFull] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    // uscendo dal vero schermo intero del telefono (tasto indietro) si chiude anche la vista grande
    const out = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    window.addEventListener("keydown", esc);
    document.addEventListener("fullscreenchange", out);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.removeEventListener("fullscreenchange", out);
      document.body.style.overflow = prev;
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    };
  }, [full]);
  // A schermo intero il riquadro va direttamente nel body: dentro la pagina restava sotto la testata e la barra
  // dell'app (i pannelli fanno un loro piano), quindi «schermo intero» copriva solo la scheda. Uscendo torna al suo
  // posto; prima di togliere il componente (pulizia dell'effetto di layout, prima che React stacchi il nodo) anche
  const home = useRef<{ parent: Node; next: Node | null } | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (full && el.parentNode && el.parentNode !== document.body) {
      home.current = { parent: el.parentNode, next: el.nextSibling };
      document.body.appendChild(el);
    } else if (!full && home.current) {
      const h = home.current;
      home.current = null;
      h.parent.insertBefore(el, h.next && h.next.parentNode === h.parent ? h.next : null);
    }
  }, [full]);
  useLayoutEffect(
    () => () => {
      const el = boxRef.current;
      const h = home.current;
      if (el && h) {
        home.current = null;
        h.parent.insertBefore(el, h.next && h.next.parentNode === h.parent ? h.next : null);
      }
    },
    [],
  );
  function toggleFull() {
    if (full) {
      setFull(false);
      return;
    }
    setFull(true);
    setChrome(true);
    // il vero schermo intero dove c'è (barre del telefono nascoste); altrimenti il riquadro fisso sopra l'app
    void boxRef.current?.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
  }
  /** comandi a vista: un tocco sul corpo (senza trascinare) li nasconde o li rimette, per guardare la forma */
  const [chrome, setChrome] = useState(true);
  const tapRef = useRef<() => void>(() => {});
  tapRef.current = () => setChrome((v) => !v);
  /** gli strati meno usati (punti, postura corretta) in una seconda riga */
  const [more, setMore] = useState(false);
  /** lunghezza dell'arco nel 3D (pollici): scelta a mano, altrimenti quella misurata nel video */
  const [bowIn, setBowIn] = useState<number | null>(null);
  const bowInRef = useRef<number | null>(null);
  const myBow = useMemo(() => {
    const v = parseFloat(String(readMainGear()?.bowSpecs?.length ?? "").replace(",", "."));
    return v >= 40 && v <= 80 ? Math.round(v) : null;
  }, []);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem("aa-bow-in"));
      if (v >= 40 && v <= 80) {
        setBowIn(v);
        bowInRef.current = v;
        setBowInches(v);
      }
    } catch {
      /* niente */
    }
  }, []);
  // tipo di arco scelto nell'analisi (longbow, storico, flatbow e asiatico sono un legno solo): cambia l'arco disegnato
  const [proSetup] = useLocalState<{ bowType: string }>("aa-pose-pro-setup", { bowType: "ricurvo" });
  const bowKindRef = useRef("");
  // subito, non in un effetto: il primo disegno deve già avere l'arco giusto
  // Se nel video l'arco è chiaramente un legno solo (2-3,5 cm appena sopra e sotto la mano, dove un ricurvo ha il
  // riser) si disegna a bastone anche se nelle impostazioni c'è ancora il ricurvo. Il contrario no: la soglia del
  // ricurvo non è stata provata su video veri, lì vale la scelta dell'arciere
  const bowKindNow = bowGuess === "bastone" && !isStickBow(proSetup.bowType) ? "longbow" : proSetup.bowType;
  if (bowKindRef.current !== bowKindNow) {
    bowKindRef.current = bowKindNow;
    setBowKind(bowKindNow);
  }
  const chooseBow = (v: number | null) => {
    setBowIn(v);
    bowInRef.current = v;
    setBowInches(v);
    try {
      if (v) localStorage.setItem("aa-bow-in", String(v));
      else localStorage.removeItem("aa-bow-in");
    } catch {
      /* niente */
    }
  };
  // ---- visuale dell'arciere: dall'occhio di mira, con il paglione alla distanza scelta ----
  const archer = useArcherSetup();
  const aimSetup = useMemo<AimSetup>(() => {
    const drawIn = archer.drawIn || 28;
    const typical = archer.grains ? Math.round((archer.grains.min + archer.grains.max) / 2) : 330;
    return {
      drawLb: archer.lb || 30,
      drawIn,
      grains: archer.arrow.weight || typical,
      lengthIn: archer.arrow.lengthIn || drawIn + 1,
      bowType: archer.bowType,
      known: archer.has && archer.arrow.weight > 0,
    };
  }, [archer.lb, archer.drawIn, archer.grains, archer.arrow.weight, archer.arrow.lengthIn, archer.bowType, archer.has]);
  const [aim, setAim] = useState(false);
  const [aimD, setAimD] = useState(18);
  const [aimInfo, setAimInfo] = useState<AimInfo | null>(null);
  const [aimMode, setAimMode] = useState<AimMode>("istintivo");
  const aimRef = useRef({ on: aim, D: aimD, setup: aimSetup, mode: aimMode });
  aimRef.current = { on: aim, D: aimD, setup: aimSetup, mode: aimMode };
  const aimCam = useRef<AimCam>({ zoom: 1, yaw: 0, pitch: 0 });
  const [failed, setFailed] = useState(false);
  /** il corpo anatomico vero è pronto (prima di allora non si mostra la sagoma semplice a tubi) */
  const [bodyReady, setBodyReady] = useState(false);
  const [empty, setEmpty] = useState(false);
  const emptyRef = useRef(false);
  // analisi salvate prima della correzione: se il gesto dice che sinistra e destra sono scambiate
  // (video specchiato o arciere di spalle), si raddrizzano qui
  const swap = useMemo(() => {
    if (lmRef) return false;
    const frames = seq && seq.length ? seq.map((f) => unpackLm(f.lm)) : [lm];
    let score = 0;
    for (const f of frames) if (f) score += sideEvidence(f, hand, aspect);
    return score < 0;
  }, [seq, lm, lmRef, hand, aspect]);
  // i punti restano come nel video; cambia solo quale braccio tiene l'arco
  const flipHand = swap !== mirror;
  const effHand: Hand = flipHand ? (hand === "destro" ? "mancino" : "destro") : hand;
  // lunghezze vere delle ossa: dalla sequenza salvata o dai fotogrammi dell'analisi; dal vivo si
  // imparano dai fotogrammi che passano
  const fixedCal = useMemo<BoneCal | null>(() => {
    const withBuild = (c: BoneCal) => (build ? { ...c, build } : c);
    if (calFrames && calFrames.length >= 8) return withBuild(boneCal(mirror ? calFrames.map((f) => (f ? swapSides(f) : f)) : calFrames, aspect));
    if (seq && seq.length >= 8) return withBuild(boneCal(seq.map((f) => unpackLm(f.lm)), aspect));
    return null;
  }, [calFrames, seq, aspect, mirror, build]);
  const live = useRef<{ frames: Landmark[][]; cal: BoneCal | null; n: number }>({ frames: [], cal: null, n: 0 });
  useEffect(() => {
    live.current = { frames: [], cal: null, n: 0 };
  }, [calFrames, aspect]);
  /** l'ultima posa disegnata: serve alla foto in alta definizione */
  const lastShot = useRef<{ lm: Landmark[] | null; aspect: number; hand: Hand; gear: Gear | null; cal: BoneCal | null; time: number; pre?: PrePose | null } | null>(null);
  const [shooting, setShooting] = useState(false);
  const [shotMsg, setShotMsg] = useState("");
  /**
   * Foto della sagoma in alta definizione (4K sul lato lungo, come il riquadro sullo schermo), con la
   * vista, i livelli e le quote scelti; si salva o si condivide come immagine PNG
   */
  async function photoHD() {
    const shot = lastShot.current;
    const box = glCanvas.current;
    if (!shot?.lm || !box || shooting) return;
    setShooting(true);
    setShotMsg("Preparo la foto in alta definizione…");
    try {
      const ratio = (box.clientWidth || 9) / (box.clientHeight || 16);
      const long = 3840;
      const W = ratio >= 1 ? long : Math.round((long * ratio) / 2) * 2;
      const H = ratio >= 1 ? Math.round(long / ratio / 2) * 2 : long;
      const painter = await sagomaPainter(W, H);
      if (!painter) throw new Error("3D");
      const v2 = input.current.view2d;
      const frameView = inBox ? { z: v2?.z ?? 1, nx: (v2?.x ?? 0) / Math.max(1, box.clientWidth), ny: (v2?.y ?? 0) / Math.max(1, box.clientHeight) } : null;
      const am = aimRef.current;
      if (am.on) await painter.aimReady();
      painter.paint({ lm: shot.lm, aspect: shot.aspect, hand: shot.hand, gear: shot.gear, cal: shot.cal, time: shot.time, frameView, pre: shot.pre ?? null, aim: am.on ? { setup: am.setup, distanceM: am.D, cam: { ...aimCam.current }, mode: am.mode } : null });
      const blob = await new Promise<Blob | null>((res) => painter.canvas.toBlob(res, "image/png"));
      painter.dispose();
      if (!blob) throw new Error("vuota");
      await saveFile(blob, `sagoma-${W}x${H}.png`);
      setShotMsg(`Foto ${W}×${H} salvata`);
    } catch {
      setShotMsg("Foto non riuscita su questo telefono");
    } finally {
      setShooting(false);
      window.setTimeout(() => setShotMsg(""), 3500);
    }
  }
  const input = useRef({ lm, lmRef, seq, aspect, hand: effHand, gearRef, cal: fixedCal, mirror, inBox, view2d: full ? null : (view2d ?? null), playing: Boolean(transport?.playing), clock, full });
  input.current = { lm, lmRef, seq, aspect, hand: effHand, gearRef, cal: fixedCal, mirror, inBox, view2d: full ? null : (view2d ?? null), playing: Boolean(transport?.playing), clock, full };

  // ---- movimento ricostruito sull'intero video (ossa intere, niente scatti né compenetrazioni) ----
  const [solved, setSolved] = useState<{ key: string; t: number[]; lm: (Landmark[] | null)[]; gear: (Gear | null)[]; pre: (PrePose | null)[] } | null>(null);
  const solvedRef = useRef(solved);
  solvedRef.current = solved;
  useEffect(() => {
    if (!track || track.t.length < 4) {
      setSolved(null);
      return;
    }
    let alive = true;
    const id = window.setTimeout(() => {
      const lm: (Landmark[] | null)[] = [];
      const gear: (Gear | null)[] = [];
      const fr = track.t.map((t, i) => {
        const a = track.at(i);
        const l = a.lm ? (mirror ? swapSides(a.lm) : a.lm) : null;
        lm.push(l);
        gear.push(a.gear);
        return { t, lm: l, gear: a.gear, armed: a.armed };
      });
      let pre: (PrePose | null)[] = [];
      try {
        pre = solveMotion(fr, aspect, effHand, fixedCal ?? null);
      } catch {
        pre = fr.map(() => null);
      }
      if (!alive) return;
      const key = `${mirror}|${effHand}|${aspect.toFixed(4)}|${JSON.stringify(fixedCal ?? null)}|${track.t.length}|${track.t[0]}|${track.t[track.t.length - 1]}`;
      setSolved({ key, t: track.t, lm, gear, pre });
    }, 30);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [track, fixedCal, mirror, effHand, aspect]);

  // ---- play fluido: la sagoma di ogni fotogramma dell'analisi preparata una volta, come immagini ----
  const cacheRef = useRef<{ key: string; t: number[]; blobs: (Blob | null)[] } | null>(null);
  const cacheCanvas = useRef<HTMLCanvasElement>(null);
  const [prep, setPrep] = useState<number | null>(null);
  const layersKey = `${layers.pelle}${layers.muscolo}${layers.osso}${layers.nervo}${layers.punti}${layers.quote}`;
  useEffect(() => {
    if (!track || !inBox || full || track.t.length < 2 || !solved) return;
    let alive = true;
    const run = async () => {
      const box = glCanvas.current;
      if (!box || !box.clientWidth || !box.clientHeight) return;
      const k = Math.min(1.5, window.devicePixelRatio || 1);
      const W = Math.round((box.clientWidth * k) / 2) * 2;
      const H = Math.round((box.clientHeight * k) / 2) * 2;
      const key = `${W}x${H}|${style}|${layersKey}|${real ? 1 : 0}${fixPose ? 1 : 0}|${solved.key}`;
      if (cacheRef.current?.key === key) return;
      cacheRef.current = null;
      const painter = await sagomaPainter(W, H, "pieno", k).catch(() => null);
      if (!painter || !alive) {
        painter?.dispose();
        return;
      }
      const blobs: (Blob | null)[] = new Array(track.t.length).fill(null);
      cacheRef.current = { key, t: track.t, blobs };
      setPrep(0);
      const view = { yaw: 0, pitch: 0, zoom: 1, layers: { ...layers }, style, real, fix: fixPose };
      try {
        for (let i = 0; i < track.t.length && alive; i++) {
          const fl = solved.lm[i];
          const gear = solved.gear[i];
          if (fl) {
            painter.paint({ lm: fl, aspect, hand: effHand, gear, cal: fixedCal, time: track.t[i], smooth: true, view, frameView: { z: 1, nx: 0, ny: 0 }, credit: false, pre: solved.pre[i] });
            blobs[i] = await new Promise<Blob | null>((res) => painter.canvas.toBlob(res, "image/jpeg", 0.86));
          }
          if (i % 8 === 0) setPrep(i / track.t.length);
          // lascia respirare lo schermo tra un fotogramma e l'altro
          await new Promise((r) => setTimeout(r, 0));
        }
      } finally {
        painter.dispose();
        if (alive) setPrep(null);
      }
    };
    const id = window.setTimeout(() => void run(), 500);
    return () => {
      alive = false;
      window.clearTimeout(id);
      setPrep(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, solved, fixedCal, style, layersKey, real, fixPose, mirror, effHand, aspect, inBox, full]);

  useEffect(() => {
    const canvas = glCanvas.current;
    const hud = hudCanvas.current;
    if (!canvas || !hud) return;
    const R = createAnatomyRenderer(canvas);
    const ctx = hud.getContext("2d");
    if (!R || !ctx) {
      setFailed(true);
      return;
    }
    let raf = 0;
    const seen = watchOnScreen(canvas);
    // corpo anatomico vero (muscoli e ossa da atlante): si scarica la prima volta, poi resta in memoria
    let bodyTick = 0;
    let alive = true;
    // il corpo pieno si scarica subito insieme a quello leggero (che arriva prima): si mostra il primo pronto.
    // Se nessuno arriva entro 15 secondi (rete assente) si mostra la sagoma semplice, meglio di niente
    let ready = false;
    const markReady = () => {
      if (ready || !alive) return;
      ready = true;
      setBodyReady(true);
    };
    const fallback = window.setTimeout(markReady, 15000);
    void loadBody("leggero").then((b) => {
      if (!alive || !b) return;
      R.setBody(b, "leggero");
      bodyTick += 1;
      markReady();
    });
    void loadBody("pieno").then((f) => {
      if (!alive) return;
      if (f) {
        R.setBody(f, "pieno");
        bodyTick += 1;
      }
      markReady();
    });
    // in movimento si usa il corpo pieno se il telefono ce la fa (almeno ~24 immagini al secondo);
    // se no quello leggero solo mentre si muove
    let slowDevice = false;
    const moveDts: number[] = [];
    let smooth: Landmark[] | null = null;
    let model: Model | null = null;
    // profondità che insegue piano: niente braccia che scattano avanti e indietro
    const memo = depthMemo();
    let last = performance.now();
    const t0 = last;

    // si ridisegna solo quando cambia qualcosa (posa, camera, livelli, dimensioni): niente scatti
    // e niente batteria consumata a vuoto
    let lastTarget: Landmark[] | null = null;
    let lastCal: BoneCal | null = null;
    // play fluido: le immagini preparate già decodificate (della preparazione bmpKey)
    let bmpKey = "";
    let decoding = false;
    /** immagini dei fotogrammi successivi, già decodificate */
    const ahead = new Map<number, ImageBitmap>();
    let drawnI = -1;
    let cacheVisible = false;
    let lastKey = "";
    let lastFix = fixRef.current;
    let moving = false;
    let lastChange = -1e9;
    let lastFast = false;
    let camSm: { c: V3; h: number } | null = null;
    let scale = 1; // risoluzione adattiva: scende se il telefono non sta al passo
    let slow = 0;
    // visuale dell'arciere: l'ultima posa con la freccia sulla corda (dopo il rilascio resta quella)
    let aimSrc: Model | null = null;
    let aimSrcPre: PrePose | null = null;
    let targetAsked = false;
    let aimShown = "";
    // il tono di pelle dell'avatar, letto una volta all'apertura
    const skinTone = avatarSkin();
    let usedPre: PrePose | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const time = (now - t0) / 1000;
      // nascosto (vista non attiva o pagina scorsa oltre): non lavora
      if (!canvas.clientWidth || !canvas.clientHeight || !seen.on) return;
      const { lm: still, lmRef: ref, seq: sq, aspect: asp, hand: hd, gearRef: gr, cal: fc, mirror: mir } = input.current;
      // punti da mostrare: sequenza salvata (in ciclo), poi quelli dal vivo, poi quelli fissi
      let target: Landmark[] | null = null;
      const playing = Boolean(sq && sq.length > 1);
      if (playing && sq) {
        const end = sq[sq.length - 1].t + 0.9;
        target = seqAt(sq, time % end);
      } else target = ref?.current ?? still;
      if (target && mir) target = mirrorCache(target);
      // ossa o corporatura nuove (fine dell'analisi, aura): si ricostruisce il corpo anche da fermi
      if (fc !== lastCal) {
        lastCal = fc;
        moving = true;
        lastChange = now;
      }
      // postura corretta accesa o spenta: il corpo si ricostruisce anche da fermi
      if (fixRef.current !== lastFix) {
        lastFix = fixRef.current;
        moving = true;
        lastChange = now;
      }
      if (target && target !== lastTarget) {
        lastTarget = target;
        moving = true;
        lastChange = now;
        if (!fc) {
          const lv = live.current;
          lv.n += 1;
          if (lv.n % 2 === 0) {
            lv.frames.push(target);
            if (lv.frames.length > 300) lv.frames.shift();
            if (lv.frames.length >= 8 && lv.frames.length % 15 === 8) lv.cal = boneCal(lv.frames, asp);
          }
        }
      }
      const c = cam.current;
      const { inBox: boxed, view2d: v2 } = input.current;
      const homeP = boxed ? 0 : 0.06;
      if (c.auto) c.yaw += dt * 0.35;
      else if (c.home) {
        // dopo «Ferma» si torna piano davanti, come nel video
        const tw = Math.round(c.yaw / (Math.PI * 2)) * Math.PI * 2;
        const k = 1 - Math.exp(-dt / 0.25);
        c.yaw += (tw - c.yaw) * k;
        c.pitch += (homeP - c.pitch) * k;
        c.zoom += (1 - c.zoom) * k;
        if (Math.abs(tw - c.yaw) < 0.002 && Math.abs(homeP - c.pitch) < 0.002 && Math.abs(1 - c.zoom) < 0.002) {
          c.yaw = tw;
          c.pitch = homeP;
          c.zoom = 1;
          c.home = false;
        }
      }
      const L0 = layersRef.current;
      const off = Math.abs(Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw))) > 0.03 || Math.abs(c.pitch - homeP) > 0.03 || Math.abs(c.zoom - 1) > 0.03;
      if (off !== turnedRef.current && !c.auto) {
        turnedRef.current = off;
        setTurned(off);
      }
      // durante il play: le immagini preparate, sincronizzate con il video (niente 3D da calcolare)
      {
        const cache = cacheRef.current;
        const { playing: vPlaying, clock: clk, full: isFull } = input.current;
        const v2ok = !v2 || (v2.z === 1 && !v2.x && !v2.y);
        const cc = cacheCanvas.current;
        let used = false;
        if (cc && cache && vPlaying && clk && !isFull && v2ok && !turnedRef.current && !c.auto && !dragging.current && !aimRef.current.on) {
          const tNow = clk();
          let lo = 0;
          let hi = cache.t.length - 1;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (cache.t[mid] <= tNow) lo = mid;
            else hi = mid;
          }
          // tra due fotogrammi preparati si sfuma dall'uno all'altro: al rallentatore (0,5× e 0,25×) le immagini
          // cambiavano a scatti, 15 o 7 volte al secondo; ora il passaggio scorre
          const gap = cache.t[hi] - cache.t[lo];
          const frac = hi > lo && gap > 1e-4 ? Math.max(0, Math.min(1, (tNow - cache.t[lo]) / gap)) : 0;
          const i = lo;
          const blob = cache.blobs[i];
          if (cache.key !== bmpKey) {
            for (const b of ahead.values()) b.close();
            ahead.clear();
            bmpKey = cache.key;
            // un'altra preparazione (altra vista o stile): si ridisegna da capo, mai un'immagine della vecchia
            drawnI = -1;
          }
          // le immagini di questo fotogramma e dei prossimi si decodificano prima: quando servono sono già pronte
          if (typeof createImageBitmap === "function" && !decoding) {
            for (const j of [i, i + 1, i + 2, i + 3, i + 4]) {
              const bj = cache.blobs[j];
              if (!bj || ahead.has(j)) continue;
              decoding = true;
              const key = cache.key;
              void createImageBitmap(bj)
                .then((bmp) => {
                  if (key !== cacheRef.current?.key) bmp.close();
                  else ahead.set(j, bmp);
                })
                .catch(() => {})
                .finally(() => {
                  decoding = false;
                });
              break;
            }
          }
          // quelle rimaste indietro (o troppo avanti) si liberano
          for (const [j, bmp] of ahead) {
            if (j < i - 1 || j > i + 6) {
              bmp.close();
              ahead.delete(j);
            }
          }
          const a = ahead.get(i);
          const b = frac > 0.03 ? ahead.get(hi) : undefined;
          if (blob && a) {
            // si ridisegna solo se cambia il fotogramma o la sfumatura (a sedicesimi)
            const step = b ? Math.round(frac * 16) : 0;
            const tag = i * 32 + step;
            if (drawnI !== tag) {
              drawnI = tag;
              if (cc.width !== a.width || cc.height !== a.height) {
                cc.width = a.width;
                cc.height = a.height;
              }
              const g = cc.getContext("2d");
              if (g) {
                g.globalAlpha = 1;
                g.drawImage(a, 0, 0);
                if (b && b.width === a.width && b.height === a.height) {
                  g.globalAlpha = step / 16;
                  g.drawImage(b, 0, 0);
                  g.globalAlpha = 1;
                }
              }
            }
            used = true;
          } else if (drawnI >= 0 && Math.floor(drawnI / 32) >= i - 2 && Math.floor(drawnI / 32) <= i + 2) {
            // l'immagine giusta non è ancora pronta: resta quella di prima (vicina), niente salto al 3D dal vivo
            used = true;
          }
        }
        if (used !== cacheVisible && cc) {
          cacheVisible = used;
          cc.style.visibility = used ? "visible" : "hidden";
        }
        if (used) {
          // al termine del play si ridisegna subito dal vivo
          lastKey = "";
          return;
        }
      }
      const am = aimRef.current;
      const ac = aimCam.current;
      if (am.on && !targetAsked) {
        targetAsked = true;
        void R.loadTarget().then(() => {
          lastKey = "";
        });
      }
      const aimKey = am.on ? `${am.mode}|${am.D}|${ac.zoom.toFixed(3)}|${ac.yaw.toFixed(4)}|${ac.pitch.toFixed(4)}|${R.targetReady()}|${am.setup.drawLb},${am.setup.drawIn},${am.setup.grains},${am.setup.lengthIn},${am.setup.bowType}` : "";
      const key = `${aimKey}|${ready}|${styleRef.current}|${c.yaw.toFixed(4)}|${c.pitch.toFixed(4)}|${c.zoom.toFixed(3)}|${v2 ? `${v2.z},${v2.x},${v2.y}` : ""}|${L0.pelle}${L0.muscolo}${L0.osso}${L0.nervo}${L0.punti}${L0.quote}${realRef.current ? 1 : 0}${fixRef.current ? 1 : 0}|${canvas.clientWidth}x${canvas.clientHeight}|${scale}|${bodyTick}|${R.gearReady()}|${bowInRef.current ?? 0}|${bowKindRef.current}|${ghostRef.current ? 1 : 0}`;
      // dopo un movimento si disegna ancora un attimo con il corpo leggero, poi una volta con quello pieno; durante il
      // play dal vivo (vista girata) sempre quello leggero: sul telefono il pieno andava a 8-12 immagini al secondo
      const fast = now - lastChange < 450 || dragging.current || playing || Boolean(input.current.playing);
      if (!moving && key === lastKey && !playing && fast === lastFast) return;
      // fermo: alla risoluzione piena dello schermo (fino a 3×), nitido come una tavola anatomica;
      // in movimento a 2× e, se il telefono non sta al passo, un po' meno
      const resting = !fast && !playing;
      const dprBase = Math.min(resting ? 3 : 2, window.devicePixelRatio || 1);
      lastKey = key;
      lastFast = fast;
      if (target && moving) {
        // inseguimento continuo nel tempo: tra un rilevamento e l'altro il corpo scorre, non salta
        const t = target;
        const a = playing ? 1 : 1 - Math.exp(-dt / 0.075);
        let far = 0;
        if (!smooth || smooth.length !== t.length) smooth = t.map((p) => ({ ...p }));
        else
          smooth = smooth.map((p, i) => {
            far = Math.max(far, Math.abs(t[i].x - p.x), Math.abs(t[i].y - p.y));
            return mixLm(p, t[i], a, t[i].visibility);
          });
        if (far < 0.0006 && !playing) moving = false;
        // video analizzato: la posa ricostruita sull'intero video nel fotogramma più vicino (la stessa del play)
        const sv = solvedRef.current;
        const clk = input.current.clock;
        let fromSolved: Model | null = null;
        if (sv && clk) {
          const tNow = clk();
          let lo = 0;
          let hi = sv.t.length - 1;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (sv.t[mid] <= tNow) lo = mid;
            else hi = mid;
          }
          const i = Math.abs(sv.t[hi] - tNow) < Math.abs(sv.t[lo] - tNow) ? hi : lo;
          // tra due campioni la posa si interpola (punti, ossa, arco, palmi): il movimento scorre senza scatti
          // anche quando lo schermo disegna più fotogrammi di quelli analizzati
          const gap = sv.t[hi] - sv.t[lo];
          const kk = gap > 1e-4 ? Math.max(0, Math.min(1, (tNow - sv.t[lo]) / gap)) : 0;
          const la = sv.lm[lo];
          const lb = sv.lm[hi];
          const pa = sv.pre[lo];
          const pb = sv.pre[hi];
          const between = la && lb && pa && pb && hi === lo + 1 && gap < 0.15 && tNow >= sv.t[lo] && tNow <= sv.t[hi];
          const l = between ? lerpLm(la, lb, kk) : sv.lm[i];
          const pr = between ? lerpPre(pa, pb, kk) : sv.pre[i];
          if (l && pr && (between || Math.abs(sv.t[i] - tNow) < 0.06)) {
            fromSolved = withPosture(fixRef.current, () => buildModel(l, asp, hd, sv.gear[i], fc ?? live.current.cal, null, between ? tNow : sv.t[i], pr));
            if (fromSolved) usedPre = pr;
          }
        }
        if (!fromSolved) usedPre = null;
        model = fromSolved ?? withPosture(fixRef.current, () => buildModel(smooth!, asp, hd, gr?.current ?? null, fc ?? live.current.cal, memo, time)) ?? model;
        if (model?.arrow) {
          aimSrc = model;
          aimSrcPre = usedPre;
        }
      }
      if (emptyRef.current !== !model) {
        emptyRef.current = !model;
        setEmpty(!model);
      }
      const t1 = performance.now();

      const dpr = dprBase * (resting ? 1 : scale);
      const W = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const H = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      if (hud.width !== W || hud.height !== H) {
        hud.width = W;
        hud.height = H;
      }
      const stage = stageCanvas.current;
      const sctx = stage?.getContext("2d") ?? null;
      if (stage && (stage.width !== W || stage.height !== H)) {
        stage.width = W;
        stage.height = H;
      }
      R.clear(W, H);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!model) return;
      // se un disegno in movimento costa troppo, la volta dopo si disegna a risoluzione più bassa
      if (!resting) queueMicrotask(() => {
        const cost = performance.now() - t1;
        slow = cost > 28 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 3 && scale > 0.6) {
          scale = Math.round((scale - 0.15) * 100) / 100;
          slow = 0;
        }
      });

      // inquadratura morbida: centro e altezza del corpo cambiano un poco a ogni rilevamento
      const kc = camSm ? 1 - Math.exp(-dt / 0.35) : 1;
      camSm = camSm
        ? { c: [camSm.c[0] + (model.center[0] - camSm.c[0]) * kc, camSm.c[1] + (model.height * 0.5 - camSm.c[1]) * kc, camSm.c[2] + (model.center[2] - camSm.c[2]) * kc], h: camSm.h + (model.height - camSm.h) * kc }
        : { c: [model.center[0], model.height * 0.5, model.center[2]], h: model.height };
      if (Math.abs(camSm.h - model.height) > 0.002) lastChange = now;
      // nel riquadro del video: inquadratura del video, punto su punto; altrimenti il corpo al centro
      const { VP, eye } = boxed && model.frame
        ? videoCamera(model.frame, camSm.c, c, W, H, v2 ? { z: v2.z, x: (v2.x * W) / Math.max(1, canvas.clientWidth), y: (v2.y * H) / Math.max(1, canvas.clientHeight) } : null)
        : sceneCamera(camSm, c, W, H);
      const L = shownLayers(layersRef.current, realRef.current);
      // la vista scelta (angolo, distanza, livelli) vale anche per foto e video in alta definizione
      sagomaView.yaw = c.yaw;
      sagomaView.pitch = c.pitch;
      sagomaView.zoom = c.zoom;
      sagomaView.layers = { ...layersRef.current };
      sagomaView.style = styleRef.current;
      sagomaView.real = realRef.current;
      sagomaView.fix = fixRef.current;
      R.setStyle(realRef.current ? 2 : styleRef.current);
      if (realRef.current) R.setSkin(skinTone);
      lastShot.current = { lm: smooth, aspect: asp, hand: hd, gear: gr?.current ?? null, cal: fc ?? live.current.cal, time, pre: usedPre };
      if (!ready && !R.hasBody()) return;
      if (am.on) {
        // visuale dell'arciere: niente quote né studio, il campo di tiro visto dall'occhio di mira
        const af = aimSrc ? aimFrame(aimSrc, am.setup, am.D, hd, ac, W, H) : null;
        if (sctx) {
          sctx.setTransform(1, 0, 0, 1, 0, 0);
          if (af) paintField(sctx, af.VP, af.eye, af.dir, W, H);
          else {
            sctx.fillStyle = "#9fb4bf";
            sctx.fillRect(0, 0, W, H);
          }
        }
        if (aimSrc && lastShot.current && aimSrc !== model) lastShot.current = { ...lastShot.current, pre: aimSrcPre };
        const sig = af ? `${af.info.distanceM}|${af.info.thetaDeg.toFixed(1)}|${af.info.videoDeg.toFixed(1)}|${af.info.gapCm.toFixed(0)}|${af.info.v0.toFixed(0)}|${af.info.tof.toFixed(2)}` : "none";
        if (sig !== aimShown) {
          aimShown = sig;
          setAimInfo(af ? af.info : null);
        }
        if (!af) return;
        R.setStyle(2);
        R.setSkin(skinTone);
        R.draw(af.model, af.VP, af.eye, time, AIM_LAYERS, null, fast && slowDevice, af.info.cut);
        paintAimHud(ctx, af.VP, af.info, W, H, dpr, am.mode);
        return;
      }
      if (fast && !slowDevice && R.hasBody()) {
        moveDts.push(dt);
        if (moveDts.length >= 40) {
          const sorted = [...moveDts].sort((x, y) => x - y);
          if (sorted[Math.floor(sorted.length / 2)] > 0.042) slowDevice = true;
          moveDts.length = 0;
        }
      }
      // postura corretta in trasparenza: da fermi si prende la silhouette del corpo corretto (a metà risoluzione) e
      // se ne disegna il solo contorno sopra il corpo vero; in movimento si salta, per non rallentare
      let ghostEdges: number[] | null = null;
      let gW = 0;
      let gH = 0;
      const shot = lastShot.current;
      if (ghostRef.current && !fixRef.current && !fast && shot?.lm) {
        const gm = withPosture(true, () => buildModel(shot.lm!, shot.aspect, shot.hand, shot.gear, shot.cal, null, shot.time, shot.pre ?? null));
        gW = Math.max(1, Math.round(W / 2));
        gH = Math.max(1, Math.round(H / 2));
        // le due silhouette alla pari (stessa pelle, stesse mani): resta il contorno solo dove la postura cambia
        const own = gm ? R.silhouette(model, VP, eye, gW, gH) : null;
        const mask = own && gm ? R.silhouette(gm, VP, eye, gW, gH) : null;
        if (own && mask) ghostEdges = diffEdges(own, mask, gW, gH, 4);
        R.clear(W, H);
      }
      R.draw(model, VP, eye, time, L, null, fast && slowDevice);
      if (ghostEdges) {
        const kx = W / gW;
        const ky = H / gH;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "rgba(124, 240, 168, 0.95)";
        for (let i = 0; i < ghostEdges.length; i += 2) ctx.fillRect(ghostEdges[i] * kx - kx * 0.25, ghostEdges[i + 1] * ky - ky * 0.25, kx * 1.5, ky * 1.5);
      }

      if (sctx) {
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        paintStage(sctx, model, VP, W, H, styleRef.current);
      }
      paintHud(ctx, model, VP, W, H, dpr, L, time, styleRef.current, R.joints());
    };
    raf = requestAnimationFrame(frame);

    // gira con un dito, avvicina con due
    const ptrs = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    // un tocco breve e fermo (non un giro con il dito né due dita) mostra o nasconde i comandi
    let tap: { x: number; y: number; t: number; ok: boolean } | null = null;
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      tap = ptrs.size ? null : { x: e.clientX, y: e.clientY, t: performance.now(), ok: true };
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragging.current = true;
      cam.current.auto = false;
      cam.current.home = false;
      setAuto(false);
    };
    const move = (e: PointerEvent) => {
      const prev = ptrs.get(e.pointerId);
      if (!prev) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tap && (ptrs.size > 1 || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8)) tap.ok = false;
      const ac = aimCam.current;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch && aimRef.current.on) ac.zoom = Math.max(1, Math.min(6, ac.zoom * (d / pinch)));
        else if (pinch) cam.current.zoom = Math.max(0.7, Math.min(4, cam.current.zoom * (d / pinch)));
        pinch = d;
        return;
      }
      if (aimRef.current.on) {
        // nella visuale si sposta lo sguardo (come trascinare il campo), poco attorno all'oro
        const k = 0.0028 / ac.zoom;
        ac.yaw = Math.max(-0.6, Math.min(0.6, ac.yaw + (e.clientX - prev.x) * k));
        ac.pitch = Math.max(-0.45, Math.min(0.45, ac.pitch + (e.clientY - prev.y) * k));
        return;
      }
      cam.current.yaw -= (e.clientX - prev.x) * 0.01;
      cam.current.pitch = Math.max(-0.2, Math.min(1.3, cam.current.pitch + (e.clientY - prev.y) * 0.006));
    };
    const up = (e: PointerEvent) => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = 0;
      if (!ptrs.size) dragging.current = false;
      if (!ptrs.size && tap && tap.ok && e.type === "pointerup" && performance.now() - tap.t < 350) tapRef.current();
      if (!ptrs.size) tap = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (aimRef.current.on) {
        aimCam.current.zoom = Math.max(1, Math.min(6, aimCam.current.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
        return;
      }
      cam.current.zoom = Math.max(0.7, Math.min(4, cam.current.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      alive = false;
      seen.stop();
      window.clearTimeout(fallback);
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      for (const b of ahead.values()) b.close();
      ahead.clear();
      R.dispose();
    };
  }, []);

  if (failed) return <p className="rounded-2xl bg-white/[0.04] p-3 text-sm text-muted">Il 3D non parte su questo telefono: le misure restano nell'analisi qui sopra.</p>;
  /** accende o spegne insieme gli strati di una voce (come il primo: se era acceso si spengono tutti) */
  const togglePair = (ks: readonly Layer[]) =>
    setLayers((l) => {
      const on = !l[ks[0]];
      const n = { ...l };
      for (const k of ks) n[k] = on;
      return n;
    });
  // comandi sobri, leggibili su tutti e due i fondi: grafite su chiaro, vetro scuro su scuro
  const pill = style ? "bg-[#22303a]/85" : "bg-black/45";
  const chipOn = style ? "bg-[#22303a] text-white ring-1 ring-[#22303a]" : "bg-white/20 text-white ring-1 ring-white/55";
  const chipOff = style ? "bg-black/10 text-[#22303a]/70" : "bg-black/40 text-white/60";
  const railBtn = "flex w-11 flex-col items-center gap-0.5 rounded-[0.85rem] pb-1 pt-1.5 text-[0.6rem] font-semibold leading-none";
  const railOn = "bg-[#e6b325]/25 text-[#f3cf6a]";
  const layerBtn = "min-h-9 min-w-0 flex-1 rounded-[0.7rem] px-1 text-[0.72rem] font-semibold";
  const layerOn = "bg-[#f1ece0] text-[#14181c]";
  const layerOff = "bg-white/10 text-white/60";
  const chip = "min-h-7 shrink-0 rounded-full px-2.5 text-[0.68rem] font-semibold backdrop-blur";
  return (
    <div ref={boxRef} className={cx("overflow-hidden", full ? "fixed inset-0 z-[90] h-[100dvh] w-screen" : cx("relative w-full", inBox ? "" : "rounded-2xl", className))} style={{ background: bgCss(style) }}>
      <canvas ref={stageCanvas} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
      <canvas ref={glCanvas} className={cx("absolute inset-0 h-full w-full", inBox && !full ? "touch-pan-y" : "touch-none")} aria-label="Analisi del gesto in 3D: corpo, scheletro e muscoli, da girare con il dito" />
      <canvas ref={hudCanvas} className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas ref={cacheCanvas} className="pointer-events-none absolute inset-0 h-full w-full" style={{ visibility: "hidden" }} aria-hidden />
      {prep != null && !aim ? (
        <p className={cx("pointer-events-none absolute inset-x-0 mx-auto w-fit rounded-full px-3 py-1 text-[0.7rem] font-semibold text-white backdrop-blur", full ? "bottom-[calc(max(0.6rem,env(safe-area-inset-bottom))+8.4rem)]" : "bottom-16", style ? "bg-[#22303a]/80" : "bg-black/50")}>
          Preparo il play fluido… {Math.round(prep * 100)}%
        </p>
      ) : null}
      {full ? null : <p className={cx("pointer-events-none absolute inset-x-0 bottom-0 truncate px-2 text-center text-[0.45rem] leading-[0.7rem]", style ? "text-black/45" : "text-white/50")}>{BODY_CREDIT}</p>}
      {!bodyReady && !empty ? <p className={cx("pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm", style ? "text-black/60" : "text-white/75")}>Preparo il corpo anatomico…</p> : null}
      {empty ? <p className={cx("absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm", style ? "text-black/70" : "text-white/80")}>In attesa della posa: avvia il video o scegli un fotogramma.</p> : null}
      {/* Comandi: a destra in basso (dove arriva il pollice, fuori dalla testa della figura), ognuno con la sua
          scritta; in basso un solo pannello con il video e gli strati. Un tocco sul corpo li nasconde tutti */}
      {full ? (
        // a schermo intero: in alto si esce (sempre visibile) e si torna al video con lo scheletro; sotto, la fase del tiro
        <div className="absolute inset-x-2 top-[max(0.5rem,env(safe-area-inset-top))] z-[2] flex items-center gap-2">
          <button type="button" onClick={toggleFull} aria-label="Esci dallo schermo intero" className={cx("flex h-10 shrink-0 items-center gap-1 rounded-full pl-2.5 pr-3.5 text-sm font-semibold text-white backdrop-blur", pill)}>
            <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
            Esci
          </button>
          {onSkeleton ? (
            <div className={cx("flex h-10 min-w-0 flex-1 rounded-full p-[3px] text-[0.8rem] font-semibold backdrop-blur transition-opacity duration-200", pill, chrome ? "" : "pointer-events-none opacity-0")} role="group" aria-label="Cosa guardare">
              <button type="button" onClick={() => { toggleFull(); onSkeleton(); }} className="flex-1 rounded-full text-white/75">Scheletro</button>
              <button type="button" aria-pressed className="flex-1 rounded-full bg-[#e6b325] text-[#14181c]">Sagoma</button>
            </div>
          ) : null}
        </div>
      ) : null}
      {full && phase && !aim ? (
        <p className={cx("pointer-events-none absolute inset-x-0 top-[calc(max(0.5rem,env(safe-area-inset-top))+3rem)] z-[2] mx-auto w-fit rounded-full px-3 py-1 text-[0.72rem] font-semibold text-white backdrop-blur", pill)}>{phase}</p>
      ) : null}
      {!chrome ? (
        <p className={cx("pointer-events-none absolute inset-x-0 mx-auto w-fit rounded-full px-2.5 py-0.5 text-[0.62rem] font-semibold text-white/85", full ? "bottom-[max(0.6rem,env(safe-area-inset-bottom))]" : "bottom-3", style ? "bg-[#22303a]/60" : "bg-black/40")}>
          Tocca il corpo per i comandi
        </p>
      ) : null}
      {aim ? <AimPanel info={aimInfo} mode={aimMode} onMode={setAimMode} known={aimSetup.known} summary={aimSetup.known ? `${archer.summary}, frecce da ${aimSetup.grains} gr` : ""} full={full} /> : null}
      {/* in fondo, impilati: la colonna dei comandi e sotto il pannello; se il pannello cresce (Altro) la colonna sale */}
      <div className={cx("pointer-events-none absolute inset-x-2 z-[2] flex flex-col gap-2 transition-opacity duration-200", full ? "bottom-[max(0.6rem,env(safe-area-inset-bottom))]" : "bottom-3.5", chrome ? "" : "opacity-0")}>
        <div className={cx("flex flex-col gap-0.5 self-end rounded-[1.1rem] p-1 backdrop-blur", pill, chrome ? "pointer-events-auto" : "")}>
          {!aim ? (
            <button
              type="button"
              aria-pressed={auto}
              onClick={() => {
                // ferma: torna piano alla vista del video
                cam.current.auto = !cam.current.auto;
                cam.current.home = !cam.current.auto;
                setAuto(cam.current.auto);
              }}
              aria-label={auto ? "Ferma il giro" : "Fai girare il corpo"}
              className={cx(railBtn, auto ? railOn : "text-white")}
            >
              {auto ? (
                <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden><path d="M8 6v12M16 6v12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" width={19} height={19} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v4.5h-4.5" /></svg>
              )}
              <span>{auto ? "Ferma" : "Gira"}</span>
            </button>
          ) : null}
          {!aim ? (
            // girata o avvicinata con le dita: si torna all'inquadratura del video, punto su punto
            <button
              type="button"
              disabled={!turned || auto}
              onClick={() => {
                cam.current.auto = false;
                cam.current.home = true;
              }}
              aria-label={inBox ? "Torna all'inquadratura del video" : "Torna di fronte"}
              className={cx(railBtn, "text-white disabled:opacity-40")}
            >
              <svg viewBox="0 0 24 24" width={19} height={19} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="7" r="3" /><path d="M6 21v-5a6 6 0 0 1 12 0v5" /></svg>
              <span>Fronte</span>
            </button>
          ) : null}
          <button
            type="button"
            aria-pressed={aim}
            disabled={empty}
            onClick={() => {
              // visuale dell'arciere: si parte guardando l'oro, senza ingrandimento
              aimCam.current = { zoom: 1, yaw: 0, pitch: 0 };
              cam.current.auto = false;
              setAuto(false);
              setAim(!aim);
            }}
            aria-label={aim ? "Torna alla sagoma" : "Visuale dell'arciere: il paglione visto dall'occhio di mira"}
            className={cx(railBtn, "disabled:opacity-40", aim ? railOn : "text-white")}
          >
            <Glyph name={aim ? "archer" : "crosshair"} size={18} />
            <span>{aim ? "Sagoma" : "Mira"}</span>
          </button>
          <button type="button" disabled={shooting || empty} onClick={() => void photoHD()} aria-label="Foto della sagoma in alta definizione" className={cx(railBtn, "text-white disabled:opacity-40")}>
            <Glyph name="camera" size={18} className={shooting ? "animate-pulse" : ""} />
            <span>Foto</span>
          </button>
          {!full ? (
            <button type="button" onClick={toggleFull} aria-label="Guarda a schermo intero" className={cx(railBtn, "text-white")}>
              <Glyph name="expand" size={18} />
              <span>Intero</span>
            </button>
          ) : null}
        </div>
        <div className={cx("flex flex-col gap-1.5 rounded-[1.1rem] p-1.5 backdrop-blur", pill, chrome ? "pointer-events-auto" : "")}>
        {full && transport ? (
          // a schermo intero anche il video: play, pausa, fotogramma per fotogramma e la linea del tempo con le fasi
          <div className="flex items-center gap-1.5 px-0.5 text-white">
            <button type="button" onClick={() => transport.onSeek(transport.time - (transport.step ?? 1 / 30))} aria-label="Fotogramma indietro" className="grid h-9 w-9 shrink-0 place-items-center rounded-full"><TrIcon k="prev" /></button>
            <button type="button" onClick={transport.onToggle} aria-label={transport.playing ? "Pausa" : "Play"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e6b325] text-base text-[#14181c]"><TrIcon k={transport.playing ? "pause" : "play"} /></button>
            <button type="button" onClick={() => transport.onSeek(transport.time + (transport.step ?? 1 / 30))} aria-label="Fotogramma avanti" className="grid h-9 w-9 shrink-0 place-items-center rounded-full"><TrIcon k="next" /></button>
            <div className="relative min-w-0 flex-1">
              <input type="range" min={0} max={Math.max(0.01, transport.duration)} step={0.01} value={Math.min(transport.time, transport.duration)} onChange={(e) => transport.onSeek(Number(e.currentTarget.value))} aria-label="Tempo del video" className="block w-full accent-[#e6b325]" />
              {(marks ?? []).map((m, i) => (
                <span key={i} aria-hidden className="pointer-events-none absolute -bottom-1 h-1.5 w-0.5 rounded bg-[#9fd08a]" style={{ left: `calc(8px + (100% - 16px) * ${m})` }} />
              ))}
            </div>
            <span className="w-10 shrink-0 text-right text-[0.7rem] tabular-nums text-white/80">{transport.time.toFixed(1)} s</span>
          </div>
        ) : null}
        {aim ? (
          <div className="flex flex-wrap justify-center gap-1">
            {[18, 25, 30, 50, 70, 90].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={aimD === d}
                aria-label={`Paglione a ${d} metri`}
                onClick={() => {
                  aimCam.current = { zoom: aimCam.current.zoom, yaw: 0, pitch: 0 };
                  setAimD(d);
                }}
                className={cx("min-h-8 min-w-11 rounded-full px-2.5 text-[0.7rem] font-semibold tabular-nums backdrop-blur", aimD === d ? "bg-[#e6b325] text-[#14181c]" : "bg-white/10 text-white/85")}
              >
                {d} m
              </button>
            ))}
          </div>
        ) : (
          <>
            {more ? (
              <div className="flex flex-wrap justify-center gap-1 px-0.5 pt-0.5">
                {/* la sagoma come nelle tavole di postura: le parti fuori misura si correggono e restano segnate in oro */}
                <button type="button" aria-pressed={fixPose} onClick={() => setPosture(fixPose ? "tu" : "corretta")} className={cx(chip, fixPose ? layerOn : layerOff)}>
                  Postura corretta
                </button>
                {/* le due insieme: il corpo è il tuo, il contorno verde è lo stesso corpo nella postura corretta */}
                <button type="button" aria-pressed={ghost && !fixPose} onClick={() => setPosture(ghost && !fixPose ? "tu" : "insieme")} className={cx(chip, ghost && !fixPose ? layerOn : layerOff)}>
                  Corretta in trasparenza
                </button>
                {/* lunghezza dell'arco: dal video (le punte trovate nei fotogrammi) o scelta a mano */}
                <label className={cx(chip, "relative inline-flex cursor-pointer items-center", bowIn ? layerOn : layerOff)}>
                  {bowIn ? `Arco ${bowIn}″` : "Arco: dal video"}
                  <select aria-label="Lunghezza dell'arco nel 3D" value={bowIn ?? ""} onChange={(e) => chooseBow(e.target.value ? Number(e.target.value) : null)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                    <option value="">Lunghezza dal video</option>
                    {myBow ? <option value={myBow}>Il mio arco ({myBow}″)</option> : null}
                    {Array.from({ length: 13 }, (_, k) => 48 + k * 2).filter((v) => v !== myBow).map((v) => (
                      <option key={v} value={v}>{v}″ ({Math.round(v * 2.54)} cm)</option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => setStyle(style ? 0 : 1)} className={cx(chip, layerOff)}>
                  {style ? "Sfondo scuro" : "Sfondo chiaro"}
                </button>
                {full ? <p className={cx("w-full truncate px-1 text-center text-[0.5rem] leading-3", style ? "text-white/60" : "text-white/55")}>{BODY_CREDIT}</p> : null}
              </div>
            ) : null}
            <div className="flex gap-1">
              {/* pelle vera: il corpo chiuso, con la pelle scelta per l'avatar; spenta, niente pelle (solo muscoli e ossa) */}
              <button type="button" aria-pressed={real} onClick={() => setReal(!real)} className={cx(layerBtn, real ? layerOn : layerOff)}>
                Pelle
              </button>
              {/* una voce per coppia: muscoli con i loro nervi, punti delle articolazioni con le misure */}
              {([[["muscolo", "nervo"], "Muscoli", "Muscoli e nervi"], [["osso"], "Ossa", "Scheletro"], [["punti", "quote"], "Punti", "Punti e misure"]] as const).map(([ks, label, long]) => (
                <button key={label} type="button" aria-pressed={layers[ks[0]]} aria-label={long} onClick={() => togglePair(ks)} className={cx(layerBtn, layers[ks[0]] ? layerOn : layerOff)}>
                  {label}
                </button>
              ))}
              <button type="button" aria-expanded={more} aria-label={more ? "Chiudi le altre scelte" : "Altro: postura corretta, lunghezza dell'arco, sfondo"} onClick={() => setMore(!more)} className={cx(layerBtn, more ? layerOn : layerOff)}>
                Altro
              </button>
            </div>
          </>
        )}
      </div>
      </div>
      {shotMsg ? <p className="pointer-events-none absolute inset-x-0 top-14 mx-auto w-fit rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">{shotMsg}</p> : null}
    </div>
  );
}

/**
 * Studio "infinito": sfondo senza orizzonte (pavimento e parete si fondono), una pozza di luce a terra
 * sotto l'arciere e le ombre morbide di piedi e corpo, che lo appoggiano al suolo. Disegnato sotto il corpo.
 */
function paintStage(ctx: CanvasRenderingContext2D, model: Model, VP: Float32Array, W: number, H: number, style: SagomaStyle) {
  const proj = (p: V3): [number, number] => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12];
    const y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    return [((x / w) * 0.5 + 0.5) * W, (1 - ((y / w) * 0.5 + 0.5)) * H];
  };
  // fondo: luce più chiara dietro il corpo, che sfuma nei bordi (nessuna linea dell'orizzonte)
  const ctr = proj(model.center);
  const g = ctx.createRadialGradient(ctr[0], ctr[1], 0, ctr[0], ctr[1] + H * 0.1, Math.max(W, H) * 0.95);
  for (const [k, c] of BG[style]) g.addColorStop(k, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // un cerchio a terra (raggio r attorno a c) visto dalla camera: centro e semiassi sullo schermo
  const disc = (c: V3, r: number) => {
    const o = proj([c[0], 0, c[2]]);
    let rx = 1;
    let ry = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const q = proj([c[0] + Math.cos(a) * r, 0, c[2] + Math.sin(a) * r]);
      rx = Math.max(rx, Math.abs(q[0] - o[0]));
      ry = Math.max(ry, Math.abs(q[1] - o[1]));
    }
    // camera all'altezza del pavimento: il cerchio sarebbe una riga, si tiene un filo di spessore
    ry = Math.max(ry, rx * 0.14);
    return { o, rx, ry };
  };
  const blob = (c: V3, r: number, stops: [number, string][]) => {
    const d = disc(c, r);
    if (!Number.isFinite(d.o[0] + d.o[1] + d.rx + d.ry)) return;
    ctx.save();
    ctx.translate(d.o[0], d.o[1]);
    ctx.scale(d.rx, d.ry);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [k, col] of stops) rg.addColorStop(k, col);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const feet = model.hud.feet;
  // pozza di luce: il pavimento sotto l'arciere un po' più chiaro, che si perde nel fondo
  blob(feet, 1.6, style ? [[0, "rgba(255,255,255,0.75)"], [0.5, "rgba(255,255,255,0.25)"], [1, "rgba(255,255,255,0)"]] : [[0, "rgba(255,255,255,0.10)"], [0.55, "rgba(255,255,255,0.035)"], [1, "rgba(255,255,255,0)"]]);
  // ombra del corpo e dei piedi: morbide, più scure dove il corpo tocca terra
  const sh = style ? 0.2 : 0.42;
  blob(feet, 0.42, [[0, `rgba(0,0,0,${sh * 0.55})`], [0.6, `rgba(0,0,0,${sh * 0.2})`], [1, "rgba(0,0,0,0)"]]);
  const J = model.J;
  if (J) {
    for (const [ank, toe] of [[27, 31], [28, 32]] as const) {
      if (!J[ank] || !J[toe]) continue;
      const m: V3 = [(J[ank][0] + J[toe][0]) / 2, 0, (J[ank][2] + J[toe][2]) / 2];
      blob(m, 0.13, [[0, `rgba(0,0,0,${sh})`], [0.55, `rgba(0,0,0,${sh * 0.35})`], [1, "rgba(0,0,0,0)"]]);
    }
  }
}

/** quote, punti e anelli a terra disegnati sopra la scena (2D), per lo schermo e per le immagini HD */
function paintHud(ctx: CanvasRenderingContext2D, model: Model, VP: Float32Array, W: number, H: number, dpr: number, L: Record<Layer, boolean>, time: number, style: SagomaStyle = 0, /** articolazioni del corpo disegnato (se c'è il corpo vero) */ joints: Record<number, V3> | null = null) {
  const ink = INK[style];
  const proj = (p: V3): [number, number, number] => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12];
    const y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    return [((x / w) * 0.5 + 0.5) * W, (1 - ((y / w) * 0.5 + 0.5)) * H, w];
  };
  const hudD = model.hud;
  ctx.lineWidth = 0.55 * dpr;
  // sul corpo vero i punti sono le sue articolazioni (stanno su ossa, mani e viso disegnati); con la sagoma
  // semplice quelli stimati dal video
  if (L.punti && model.J) drawJoints(ctx, joints ?? model.J, proj, dpr, ink);
  if (!L.quote) return;
  // archi degli angoli ai gomiti
  for (const a of hudD.arcs) {
    const o = proj(a.at);
    const p1 = proj(a.a);
    const p2 = proj(a.b);
    const a1 = Math.atan2(p1[1] - o[1], p1[0] - o[0]);
    let a2 = Math.atan2(p2[1] - o[1], p2[0] - o[0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    a2 = a1 + d;
    ctx.strokeStyle = ink.gold;
    ctx.lineWidth = 0.75 * dpr;
    ctx.beginPath();
    ctx.arc(o[0], o[1], 8.5 * dpr, Math.min(a1, a2), Math.max(a1, a2));
    ctx.stroke();
  }
  // quota dell'allungo
  for (const d of hudD.dims) {
    const a = proj(d.a);
    const b = proj(d.b);
    const nx = -(b[1] - a[1]);
    const ny = b[0] - a[0];
    const nl = Math.hypot(nx, ny) || 1;
    const off = 10 * dpr;
    const ox = (nx / nl) * off * (ny / nl > 0 ? -1 : 1);
    const oy = (ny / nl) * off * (ny / nl > 0 ? -1 : 1);
    ctx.strokeStyle = ink.gold;
    ctx.lineWidth = 0.55 * dpr;
    ctx.setLineDash([2.4 * dpr, 2.4 * dpr]);
    ctx.beginPath();
    ctx.moveTo(a[0] + ox, a[1] + oy);
    ctx.lineTo(b[0] + ox, b[1] + oy);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const q of [a, b]) {
      ctx.beginPath();
      ctx.moveTo(q[0], q[1]);
      ctx.lineTo(q[0] + ox * 1.2, q[1] + oy * 1.2);
      ctx.stroke();
    }
  }
  // etichette con linea guida: a sinistra o a destra della figura, senza sovrapporsi tra loro.
  // Le misure il cui punto è fuori dall'inquadratura (zoom su una mano) non si disegnano.
  const mid = proj(model.center)[0];
  const H2 = ctx.canvas.height;
  ctx.font = TAG_FONT(dpr);
  const gap = 2.5 * dpr;
  const th = TAG_H * dpr;
  const items = [...hudD.labels, ...hudD.dims.map((d) => ({ at: v3.lerp(d.a, d.b, 0.55), text: d.text, tone: "gold" as const }))]
    .map((l) => {
      const p = proj(l.at);
      // sulla figura va solo il valore: l'intervallo di riferimento («rif. …») resta nell'elenco dell'analisi
      const text = l.text.replace(/\s*\(rif\.[\s\S]*$/, "");
      const tw = ctx.measureText(text).width + 8 * dpr;
      let side = p[0] < mid ? -1 : 1;
      // dal lato scelto non c'è posto: l'etichetta va dall'altra parte
      if (side < 0 && p[0] - LEAD * dpr - tw < 4 * dpr) side = 1;
      else if (side > 0 && p[0] + LEAD * dpr + tw > W - 4 * dpr) side = -1;
      return { ...l, text, p, tw, side };
    })
    .filter((it) => it.p[2] > 0 && it.p[0] >= 0 && it.p[0] <= W && it.p[1] >= 0 && it.p[1] <= H2)
    .sort((a, b) => a.p[1] - b.p[1]);
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const it of items) {
    // la casella resta dentro il riquadro: la linea guida arriva al suo bordo
    const tx = it.side < 0 ? Math.max(4 * dpr + it.tw, it.p[0] - LEAD * dpr) : Math.min(W - 4 * dpr - it.tw, it.p[0] + LEAD * dpr);
    const x0 = it.side < 0 ? tx - it.tw : tx;
    const x1 = x0 + it.tw;
    let ty = it.p[1] - 9 * dpr;
    for (let guard = 0; guard < 40; guard++) {
      const hit = placed.find((b) => x0 < b.x1 + gap && x1 > b.x0 - gap && ty - th / 2 < b.y1 + gap && ty + th / 2 > b.y0 - gap);
      if (!hit) break;
      ty = hit.y1 + gap + th / 2;
    }
    placed.push({ x0, x1, y0: ty - th / 2, y1: ty + th / 2 });
    ctx.strokeStyle = it.tone === "warn" ? ink.warn : it.tone === "gold" ? ink.gold : ink.cyan;
    ctx.lineWidth = 0.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(it.p[0], it.p[1]);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(it.p[0], it.p[1], 1.1 * dpr, 0, Math.PI * 2);
    ctx.fill();
    tag(ctx, it.text, tx, ty, it.tone, dpr, false, it.side);
  }
}

/** collegamenti dei punti: corpo, piedi, mani (21 punti per mano) */
const BODY_LINKS: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [17, 19], [16, 18], [16, 20], [16, 22], [18, 20],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
  [7, 8], [0, 7], [0, 8],
];
const HAND_LINKS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

/**
 * Lo scheletro dei punti rilevati nel video, sopra il corpo 3D: ogni articolazione è un punto
 * (lato dell'arco in azzurro, lato della corda in oro), le linee sono quelle dello scheletro del video
 */
function drawJoints(ctx: CanvasRenderingContext2D, J: Record<number, V3>, proj: (p: V3) => [number, number, number], dpr: number, ink: { line: string; hand: string; dot: string }) {
  // come lo scheletro sopra il video: linee bianche, sottili e trasparenti, per vedere il corpo sotto
  const P: Record<number, [number, number, number]> = {};
  for (const k of Object.keys(J)) {
    const i = Number(k);
    if (J[i]) P[i] = proj(J[i]);
  }
  ctx.lineCap = "round";
  const line = (a: number, b: number, col: string, w: number) => {
    const p = P[a];
    const q = P[b];
    if (!p || !q || p[2] <= 0 || q[2] <= 0) return;
    ctx.strokeStyle = col;
    ctx.lineWidth = w * dpr;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  };
  for (const [a, b] of BODY_LINKS) line(a, b, ink.line, 0.7);
  for (const base of [33, 54]) {
    if (!J[base]) continue;
    for (const [a, b] of HAND_LINKS) line(base + a, base + b, ink.hand, 0.4);
  }
  const dot = (i: number, r: number) => {
    const p = P[i];
    if (!p || p[2] <= 0) return;
    ctx.fillStyle = ink.dot;
    ctx.beginPath();
    ctx.arc(p[0], p[1], r * dpr, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const i of [0, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) dot(i, i >= 15 && i <= 22 ? 0.8 : 1.1);
  for (const base of [33, 54]) if (J[base]) for (let k = 1; k < 21; k++) dot(base + k, 0.5);
}

/** etichetta con fondo scuro e bordo del colore della misura: piccola, per lasciare vedere il corpo */
const TAG_FONT = (dpr: number) => `500 ${7.6 * dpr}px system-ui, sans-serif`;
/** altezza delle etichette e lunghezza della linea guida (in punti dello schermo) */
const TAG_H = 11;
const LEAD = 38;

/** etichetta piccola: fondo scuro arrotondato, una sola tacca del colore della misura sul lato della linea guida */
function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, tone: "cyan" | "gold" | "warn", dpr: number, center: boolean, side = 1) {
  ctx.font = TAG_FONT(dpr);
  const w = ctx.measureText(text).width + 8 * dpr;
  const h = TAG_H * dpr;
  const W = ctx.canvas.width;
  const bx = Math.max(4 * dpr, Math.min(W - w - 4 * dpr, center ? x - w / 2 : side < 0 ? x - w : x));
  const by = y - h / 2;
  const r = 2.5 * dpr;
  ctx.fillStyle = "rgba(3,16,26,0.62)";
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.arcTo(bx + w, by, bx + w, by + h, r);
  ctx.arcTo(bx + w, by + h, bx, by + h, r);
  ctx.arcTo(bx, by + h, bx, by, r);
  ctx.arcTo(bx, by, bx + w, by, r);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = tone === "warn" ? "#ffa06e" : tone === "gold" ? "#ffd678" : "#5fd4ff";
  const ax = center ? bx + r : side < 0 ? bx + w - 1.5 * dpr : bx;
  ctx.fillRect(ax, by + 2.5 * dpr, 1.5 * dpr, h - 5 * dpr);
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, bx + 4 * dpr, y + 0.5 * dpr);
}

// icone del lettore disegnate a linee: i caratteri ▶ ⏸ su Android diventano emoji colorate
/**
 * La visuale spiegata: nel tiro istintivo si guarda l'oro (il corpo dà alla freccia l'angolo); mirando con
 * la punta (gap) si mette la punta della freccia sul suo punto, sotto o sopra l'oro. L'asta intanto punta
 * più in alto: la freccia sale e poi scende sull'oro.
 */
function AimPanel({ info, mode, onMode, known, summary, full }: { info: AimInfo | null; mode: AimMode; onMode: (m: AimMode) => void; known: boolean; summary: string; full: boolean }) {
  const [open, setOpen] = useLocalState<boolean>("aa-mira-spiegata-v1", false);
  const f = (n: number, d = 1) => n.toFixed(d).replace(".", ",").replace("-", "−");
  const pos = full ? "bottom-[calc(max(1rem,env(safe-area-inset-bottom))+6.2rem)]" : "bottom-14";
  if (!info)
    return <p className={cx("pointer-events-none absolute inset-x-2 mx-auto w-fit rounded-xl bg-black/55 px-3 py-1.5 text-center text-[0.72rem] text-white backdrop-blur", pos)}>Scegli un fotogramma con la freccia sulla corda: da lì si guarda il paglione.</p>;
  const gap = Math.round(info.gapCm);
  const where = (v: number) => `${Math.abs(Math.round(v))} cm ${v < 0 ? "sotto" : "sopra"} l'oro`;
  // chiusa di base: un bottone piccolo, la visuale resta libera
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className={cx("absolute left-2 flex min-h-9 items-center gap-1.5 rounded-full bg-black/50 px-3 text-[0.72rem] font-semibold text-white backdrop-blur", pos)}>
        <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.4} aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
        Come si mira
      </button>
    );
  return (
    <div className={cx("absolute left-2 max-w-[18.5rem] rounded-xl bg-black/55 px-3 py-2 text-[0.7rem] leading-snug text-white backdrop-blur", pos)}>
      <button type="button" onClick={() => setOpen(false)} aria-label="Chiudi la spiegazione" className="absolute right-1 top-1 grid size-8 place-items-center rounded-full text-white/80">
        <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div className="mb-1.5 flex gap-1 pr-8" role="group" aria-label="Come si mira">
        {([["istintivo", "Tiro istintivo"], ["punta", "Con la punta"]] as const).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={mode === k} onClick={() => onMode(k)} className={cx("min-h-8 rounded-full px-2.5 text-[0.7rem] font-semibold", mode === k ? "bg-white text-[#14181c]" : "bg-white/12 text-white/85")}>
            {l}
          </button>
        ))}
      </div>
      <p className="font-semibold">Paglione a {info.distanceM} m, visuale da {info.faceCm} cm</p>
      {mode === "istintivo" ? (
        <>
          <p>Guardi il centro del bersaglio, non la freccia. Il corpo dà alla freccia l'angolo che serve ({f(info.thetaDeg)}° sull'orizzonte).</p>
          <p className="text-white/75">La punta resta di lato nel campo visivo: qui cade {Math.abs(gap) < 1 ? "sull'oro" : where(gap)}.</p>
        </>
      ) : (
        <>
          <p>{Math.abs(gap) < 1 ? "La punta della freccia va sull'oro." : `Metti la punta della freccia ${where(gap)}: è il «gap» di questa distanza.`}</p>
          <p className="text-white/75">Il gap cambia con la distanza: si impara a ogni distanza, con lo stesso ancoraggio.</p>
        </>
      )}
      <p className="text-white/75">L'asta punta {where(info.shaftCm)}: la freccia sale e poi scende sull'oro ({f(info.v0, 0)} m/s, {f(info.tof, 2)} s).</p>
      <p className="text-white/60">{known ? summary : "Valori tipici: inserisci arco e frecce nell'attrezzatura principale per la tua balistica"}</p>
    </div>
  );
}

function TrIcon({ k }: { k: "play" | "pause" | "prev" | "next" }) {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden>
      {k === "play" ? <path d="M8 5.5v13l10.5-6.5z" /> : null}
      {k === "pause" ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /> : null}
      {k === "prev" ? <path d="M6 5h2v14H6zM19 5.5v13L9.5 12z" /> : null}
      {k === "next" ? <path d="M16 5h2v14h-2zM5 5.5v13L14.5 12z" /> : null}
    </svg>
  );
}
