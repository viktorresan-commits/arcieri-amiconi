/**
 * Accessori fantasy dell'arciere, disegnati: ali e oggetti sulla schiena, corna, orecchie e segni sopra la testa,
 * cose che volano intorno, e quello che c'è ai piedi. Quattro posti, un pezzo per posto, tutti abbinabili.
 * Ogni pezzo ha il disegno di fronte e di profilo. Fermi (niente animazioni): non pesano sul telefono.
 */
import { Fragment, type ReactNode } from "react";
import type { AvatarLook } from "@/lib/arcieri/avatar";
import { fxValue } from "@/lib/arcieri/avatar-fantasy";

export type FxView = "front" | "side";
export type FxLayer = "back" | "front";

const f = (n: number) => n.toFixed(1);
const INK = "#1b130d";

function shade(hex: string, k: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return hex;
  const n = Number.parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `#${((ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, "0")}`;
}
/** numeri a caso ma sempre gli stessi (il disegno non cambia a ogni ridisegno) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────────────────────── schiena ───────────────────────── */

/** ala piumata piegata (radice in 0,0, verso sinistra) */
function FeatherWing({ c, id, metal = false }: { c: string; id: string; metal?: boolean }) {
  const edge = (k: number): [number, number] => {
    const m = 1 - k;
    return [3 * m * m * k * -14 + 3 * m * k * k * -62 + k * k * k * -84, 3 * m * m * k * -62 + 3 * m * k * k * -66 + k * k * k * -6];
  };
  const feather = (x: number, y: number, len: number, ang: number, w: number, col: string, key: string) => {
    const a = (ang * Math.PI) / 180;
    const tx = x + Math.sin(a) * len;
    const ty = y + Math.cos(a) * len;
    const nx = Math.cos(a) * w;
    const ny = -Math.sin(a) * w;
    const mx = (x + tx) / 2;
    const my = (y + ty) / 2;
    return <path key={key} d={`M${f(x)} ${f(y)} C${f(x + nx)} ${f(y + ny)} ${f(mx + nx * 1.2)} ${f(my + ny * 1.2)} ${f(tx)} ${f(ty)} C${f(mx - nx * 1.2)} ${f(my - ny * 1.2)} ${f(x - nx)} ${f(y - ny)} ${f(x)} ${f(y)} Z`} fill={col} stroke={shade(c, -0.5)} strokeWidth="0.45" strokeOpacity="0.7" />;
  };
  const row = (n: number, k0: number, k1: number, len0: number, len1: number, w: number, col: string, tag: string) =>
    Array.from({ length: n }, (_, i) => {
      const k = k0 + ((k1 - k0) * i) / (n - 1);
      const [x, y] = edge(k);
      return feather(x, y + 3, len0 + (len1 - len0) * Math.pow(k, 0.8), -6 - 34 * k * k, w, col, tag + i);
    });
  const top = Array.from({ length: 17 }, (_, i) => edge(i / 16));
  const line = `M${top.map((q) => `${f(q[0])} ${f(q[1])}`).join(" L")}`;
  return (
    <g>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(c, 0.3)} />
          <stop offset="1" stopColor={shade(c, -0.18)} />
        </linearGradient>
      </defs>
      {row(11, 0.12, 1, 58, 104, 6.2, shade(c, -0.2), "a")}
      {row(10, 0.1, 0.96, 38, 62, 5.6, `url(#${id})`, "b")}
      {row(9, 0.08, 0.9, 20, 30, 5, shade(c, 0.32), "c")}
      <path d={line} fill="none" stroke={shade(c, 0.2)} strokeWidth="6" strokeLinecap="round" />
      <path d={line} fill="none" stroke={shade(c, -0.5)} strokeWidth="0.6" strokeOpacity="0.6" transform="translate(0 -3)" />
      {metal ? top.filter((_, i) => i % 3 === 1).map((q, i) => <circle key={i} cx={f(q[0])} cy={f(q[1])} r="1.3" fill={shade(c, 0.55)} stroke={shade(c, -0.6)} strokeWidth="0.4" />) : null}
    </g>
  );
}
/** ala a membrana: pipistrello o drago */
function MembraneWing({ c, id, dragon = false }: { c: string; id: string; dragon?: boolean }) {
  const wrist: [number, number] = [-50, -66];
  const tips: [number, number][] = [[-96, -40], [-90, 2], [-66, 32], [-34, 44]];
  const pts: [number, number][] = [wrist, ...tips, [-2, 30]];
  let d = `M0 0 L-22 -46 L${wrist[0]} ${wrist[1]} L${tips[0][0]} ${tips[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    // la pelle fra un dito e l'altro rientra verso il polso
    const mx = (a[0] + b[0]) / 2 + (wrist[0] * 0.35 - (a[0] + b[0]) * 0.175);
    const my = (a[1] + b[1]) / 2 + (wrist[1] * 0.35 - (a[1] + b[1]) * 0.175) + 6;
    d += ` Q${f(mx)} ${f(my)} ${b[0]} ${b[1]}`;
  }
  d += " Z";
  const bone = shade(c, dragon ? -0.35 : -0.55);
  return (
    <g>
      <defs>
        <linearGradient id={id} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(c, dragon ? 0.3 : 0.1)} />
          <stop offset="1" stopColor={shade(c, -0.35)} />
        </linearGradient>
      </defs>
      <path d={d} fill={`url(#${id})`} stroke={INK} strokeOpacity="0.75" strokeWidth="0.7" strokeLinejoin="round" />
      {tips.map((t, i) => (
        <path key={i} d={`M${wrist[0]} ${wrist[1]} Q${f((wrist[0] + t[0]) / 2 - 4)} ${f((wrist[1] + t[1]) / 2 - 6)} ${t[0]} ${t[1]}`} stroke={bone} strokeWidth={dragon ? 2.2 : 1.5} fill="none" strokeLinecap="round" />
      ))}
      {dragon ? tips.slice(0, 3).map((t, i) => <path key={i} d={`M${wrist[0] * 0.5 + t[0] * 0.5} ${f(wrist[1] * 0.5 + t[1] * 0.5 + 4)} l-6 10`} stroke={shade(c, 0.35)} strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" />) : null}
      <path d={`M0 0 L-22 -46 L${wrist[0]} ${wrist[1]}`} stroke={bone} strokeWidth={dragon ? 5 : 3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M0 0 L-22 -46 L${wrist[0]} ${wrist[1]}`} stroke={shade(c, 0.25)} strokeOpacity="0.5" strokeWidth="1" fill="none" strokeLinecap="round" transform="translate(0 -1)" />
      {/* artiglio (o corno) sul polso */}
      <path d={dragon ? `M${wrist[0] - 2} ${wrist[1]} q-2 -14 6 -18 q-2 10 2 18 Z` : `M${wrist[0]} ${wrist[1]} q-1 -8 4 -10 q-1 6 1 10 Z`} fill={dragon ? "#e9dfc6" : bone} stroke={INK} strokeWidth="0.4" />
      {dragon ? tips.map((t, i) => <circle key={i} cx={t[0]} cy={t[1]} r="1.6" fill="#e9dfc6" stroke={INK} strokeWidth="0.3" />) : null}
    </g>
  );
}
/** ala di fata: due petali trasparenti con le nervature */
function FairyWing({ c }: { c: string }) {
  const up = "M0 0 C-16 -44 -62 -84 -86 -58 C-98 -36 -52 -6 0 0 Z";
  const low = "M0 5 C-30 6 -64 30 -54 60 C-38 74 -10 34 0 5 Z";
  return (
    <g>
      {[up, low].map((d, i) => (
        <g key={i}>
          <path d={d} fill={c} fillOpacity="0.4" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="0.8" />
          <path d={d} fill="#ffffff" fillOpacity="0.14" transform="translate(-3 2) scale(0.86)" />
        </g>
      ))}
      <path d="M0 0 C-24 -28 -52 -52 -78 -56 M-18 -20 C-36 -24 -58 -22 -80 -40 M-30 -34 C-40 -48 -54 -62 -70 -66 M0 5 C-20 18 -40 34 -50 54 M-16 14 C-30 16 -44 22 -54 36" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="0.5" fill="none" />
      <circle cx="-74" cy="-58" r="2" fill="#ffffff" opacity="0.8" />
      <circle cx="-48" cy="50" r="1.6" fill="#ffffff" opacity="0.7" />
    </g>
  );
}
/** ala di farfalla: bordo scuro, celle di colore, puntini bianchi */
function ButterflyWing({ c, id }: { c: string; id: string }) {
  const up = "M0 0 C-8 -44 -46 -84 -84 -72 C-100 -54 -84 -12 -40 2 Z";
  const low = "M0 4 C-38 2 -70 26 -62 56 C-50 74 -18 52 0 14 Z";
  return (
    <g>
      <defs>
        <radialGradient id={id} cx="0.9" cy="0.8" r="1">
          <stop offset="0" stopColor={shade(c, 0.45)} />
          <stop offset="0.6" stopColor={c} />
          <stop offset="1" stopColor={shade(c, -0.3)} />
        </radialGradient>
      </defs>
      {[up, low].map((d, i) => <path key={i} d={d} fill={`url(#${id})`} stroke="#17110c" strokeWidth="4" strokeLinejoin="round" />)}
      <path d="M0 0 C-22 -30 -50 -56 -80 -66 M-6 -8 C-34 -22 -64 -30 -90 -46 M-10 -4 C-40 -8 -66 -10 -84 -24 M0 4 C-24 14 -46 30 -58 50 M-6 10 C-22 28 -34 44 -46 60" stroke="#17110c" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      {[[-82, -62], [-90, -48], [-88, -32], [-74, -16], [-58, 46], [-50, 58], [-36, 58]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 1.5 : 2} fill="#fff" />)}
    </g>
  );
}
/** ala di luce: lame che sfumano */
function LightWing({ c, id }: { c: string; id: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={id} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.35" stopColor={c} stopOpacity="0.75" />
          <stop offset="1" stopColor={c} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[-78, -62, -46, -30, -14, 4, 22].map((deg, i) => {
        const a = (deg * Math.PI) / 180;
        const len = 100 - Math.abs(i - 2) * 10;
        const tx = -Math.cos(a) * len;
        const ty = Math.sin(a) * len;
        const nx = Math.sin(a) * 7;
        const ny = Math.cos(a) * 7;
        return <path key={i} d={`M0 0 L${f(tx * 0.5 + nx)} ${f(ty * 0.5 + ny)} L${f(tx)} ${f(ty)} L${f(tx * 0.5 - nx)} ${f(ty * 0.5 - ny)} Z`} fill={`url(#${id})`} />;
      })}
      <circle r="9" fill={c} opacity="0.35" />
      <circle r="4" fill="#fff" opacity="0.8" />
    </g>
  );
}
const WING_COLORS: Record<string, string> = {
  "ali-bianche": "#e9e6dc", "ali-nere": "#2a2a30", "ali-oro": "#d9a441", "ali-fenice": "#e2531f", "ali-celesti": "#7fc4ea", "ali-ottone": "#b08a3a",
  "pipistrello-nere": "#33303a", "pipistrello-rosse": "#8e1f24", "pipistrello-viola": "#5b3a86",
  "drago-verdi": "#3f7d3a", "drago-rosse": "#b23624", "drago-blu": "#2f5fa6",
  "fata-azzurre": "#8fd8ff", "fata-rosa": "#ffa8d8", "fata-verdi": "#a4f0b0",
  "farfalla-arancio": "#f08a24", "farfalla-blu": "#2f7fe0", "farfalla-viola": "#9a4fd0",
  "luce-oro": "#ffd76a", "luce-azzurra": "#7fe3ff",
};
function wingOf(id: string, uid: string): ReactNode {
  const c = WING_COLORS[id];
  if (!c) return null;
  const gid = `${uid}fxw`;
  if (id.startsWith("ali-")) return <FeatherWing c={c} id={gid} metal={id === "ali-ottone"} />;
  if (id.startsWith("pipistrello-")) return <MembraneWing c={c} id={gid} />;
  if (id.startsWith("drago-")) return <MembraneWing c={c} id={gid} dragon />;
  if (id.startsWith("fata-")) return <FairyWing c={c} />;
  if (id.startsWith("farfalla-")) return <ButterflyWing c={c} id={gid} />;
  return <LightWing c={c} id={gid} />;
}
/** spada dritta: punta in giù, guardia in 0,0 */
function Sword({ dim = 0 }: { dim?: number }) {
  return (
    <g opacity={1 - dim}>
      <path d="M-2.6 2 L-2.2 78 L0 88 L2.2 78 L2.6 2 Z" fill="#c9d0d6" stroke={INK} strokeWidth="0.5" />
      <path d="M0 3 L0 84" stroke="#7d8790" strokeWidth="0.6" />
      <path d="M-11 -1 Q0 -4 11 -1 L11 3 Q0 0 -11 3 Z" fill="#c9a24a" stroke={INK} strokeWidth="0.5" />
      <rect x="-1.8" y="-17" width="3.6" height="16" rx="1.2" fill="#5a3a22" stroke={INK} strokeWidth="0.4" />
      <path d="M-1.8 -13 h3.6 M-1.8 -9 h3.6 M-1.8 -5 h3.6" stroke="#2c1b10" strokeWidth="0.5" />
      <circle cy="-19.6" r="3" fill="#c9a24a" stroke={INK} strokeWidth="0.5" />
    </g>
  );
}
function Staff() {
  return (
    <g>
      <path d="M0 150 L0 -20" stroke="#3a2616" strokeWidth="5.4" strokeLinecap="round" />
      <path d="M0 150 L0 -20" stroke="#7a5230" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M-0.8 140 L-0.8 -16" stroke="#b98a58" strokeOpacity="0.6" strokeWidth="0.8" />
      <path d="M0 -18 C-10 -24 -12 -40 -2 -46 C8 -50 14 -40 8 -34" stroke="#3a2616" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M0 -18 C-10 -24 -12 -40 -2 -46 C8 -50 14 -40 8 -34" stroke="#7a5230" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="1" cy="-33" r="11" fill="#7fe3ff" opacity="0.22" />
      <path d="M1 -41 L6 -33 L1 -25 L-4 -33 Z" fill="#9ff0ff" stroke="#2c6f8a" strokeWidth="0.6" />
      <path d="M1 -41 L1 -25 M-4 -33 L6 -33" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="0.4" />
    </g>
  );
}
function FxBackShape({ id, view, look, uid }: { id: string; view: FxView; look: AvatarLook; uid: string }): ReactNode {
  const wing = wingOf(id, uid);
  if (wing) {
    return view === "front" ? (
      <g>
        <g transform="translate(-8 -2)">{wing}</g>
        <g transform="translate(8 -2) scale(-1 1)">{wing}</g>
      </g>
    ) : (
      <g transform="scale(0.9)">{wing}</g>
    );
  }
  switch (id) {
    case "spade":
      return view === "front" ? (
        <g>
          <g transform="translate(34 -44) rotate(36)"><Sword /></g>
          <g transform="translate(-34 -44) rotate(-36)"><Sword /></g>
        </g>
      ) : (
        <g>
          <g transform="translate(2 -32) rotate(14)"><Sword dim={0.25} /></g>
          <g transform="translate(-6 -30) rotate(22)"><Sword /></g>
        </g>
      );
    case "bastone":
      return <g transform={view === "front" ? "translate(-24 -52) rotate(-14)" : "translate(-10 -50) rotate(-8)"}><Staff /></g>;
    case "scudo":
      return view === "front" ? (
        <g transform="translate(0 24)">
          <circle r="56" fill="#6a4a2c" stroke={INK} strokeWidth="1" />
          <circle r="56" fill="none" stroke="#b7bcc2" strokeWidth="5" />
          <circle r="49" fill="none" stroke={look.trim} strokeWidth="2.4" />
          {Array.from({ length: 16 }, (_, i) => <circle key={i} cx={f(Math.cos((i * Math.PI) / 8) * 56)} cy={f(Math.sin((i * Math.PI) / 8) * 56)} r="1.5" fill="#e8ecef" stroke={INK} strokeWidth="0.3" />)}
        </g>
      ) : (
        <g transform="translate(-12 24)">
          <ellipse rx="8" ry="40" fill="#6a4a2c" stroke={INK} strokeWidth="1" />
          <ellipse rx="8" ry="40" fill="none" stroke="#b7bcc2" strokeWidth="3" />
          <ellipse cx="-3" rx="3.4" ry="9" fill="#b7bcc2" stroke={INK} strokeWidth="0.5" />
        </g>
      );
    case "stendardo": {
      const x = view === "front" ? -20 : -10;
      return (
        <g transform={`translate(${x} 0)`}>
          <path d="M0 70 L0 -112" stroke="#3a2616" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M0 70 L0 -112" stroke="#8a623c" strokeWidth="2" strokeLinecap="round" />
          <path d="M0 -118 l-3 6 h6 Z" fill="#c9a24a" stroke={INK} strokeWidth="0.4" />
          <path d="M-16 -106 h32" stroke="#3a2616" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M-15 -105 L15 -105 L15 -58 L0 -68 L-15 -58 Z" fill={look.shirt} stroke={INK} strokeWidth="0.7" strokeLinejoin="round" />
          <path d="M-15 -99 L15 -99 M-11 -64 L0 -72 L11 -64" stroke={look.trim} strokeWidth="2" fill="none" />
          <circle cy="-86" r="6.5" fill={look.trim} stroke={INK} strokeWidth="0.5" />
          <path d="M0 -91 L0 -81 M-3 -88 L0 -91 L3 -88" stroke={look.shirt} strokeWidth="1.2" fill="none" strokeLinecap="round" />
        </g>
      );
    }
    case "coda-volpe": {
      const d = view === "front" ? "M0 98 C30 104 58 96 64 70 C68 52 58 40 50 46 C56 60 44 80 0 84 Z" : "M0 98 C-26 108 -58 100 -66 72 C-70 52 -60 40 -52 46 C-58 62 -40 82 0 84 Z";
      const tip = view === "front" ? "M64 70 C68 52 58 40 50 46 C54 54 54 62 50 68 Z" : "M-66 72 C-70 52 -60 40 -52 46 C-56 54 -56 62 -52 70 Z";
      return (
        <g>
          <path d={d} fill="#d9742a" stroke={INK} strokeWidth="0.8" strokeLinejoin="round" />
          <path d={tip} fill="#f6efe2" stroke={INK} strokeWidth="0.6" strokeLinejoin="round" />
          <path d={view === "front" ? "M12 92 C30 94 46 88 54 74" : "M-12 92 C-30 96 -48 90 -56 76"} stroke="#f2a35a" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    }
    default:
      return null;
  }
}

/* ───────────────────────── intorno ───────────────────────── */

type Dot = { x: number; y: number; s: number; rot: number; i: number };
function scatter(view: FxView, seed: number, n: number): Dot[] {
  const r = rng(seed);
  const [cx, bw, ow, lo, hi] = view === "front" ? [100, 40, 92, 6, 194] : [158, 60, 150, 46, 334];
  return Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    // qualcuno anche sopra la testa, gli altri ai lati del corpo
    const over = i % 5 === 4;
    const x = over ? cx + (r() - 0.5) * bw * 1.6 : cx + side * (bw + r() * (ow - bw));
    const y = over ? 6 + r() * 22 : 34 + r() * 286;
    return { x: Math.max(lo, Math.min(hi, x)), y, s: 1.25 + r() * 1.0, rot: r() * 360, i };
  });
}
const RUNES = ["M0 -5 V5 M0 -5 L4 -1 L0 2", "M-3 -5 L3 5 M3 -5 L-3 5", "M0 -5 V5 M-3 -2 L0 -5 L3 -2 M-3 5 L0 2 L3 5", "M-3 -5 V5 M-3 -5 L3 0 L-3 5", "M0 -5 V5 M-4 0 H4", "M-3 5 V-5 L3 5 V-5"];
function glow(c: string, s: number) {
  return (
    <g>
      <circle r={f(s * 5)} fill={c} opacity="0.16" />
      <circle r={f(s * 2.2)} fill={c} opacity="0.75" />
      <circle r={f(s * 0.9)} fill="#fff" />
    </g>
  );
}
function leaf(c: string, s: number) {
  const k = s * 5;
  return (
    <g>
      <path d={`M0 ${f(-k)} C${f(k * 0.8)} ${f(-k * 0.5)} ${f(k * 0.8)} ${f(k * 0.5)} 0 ${f(k)} C${f(-k * 0.8)} ${f(k * 0.5)} ${f(-k * 0.8)} ${f(-k * 0.5)} 0 ${f(-k)} Z`} fill={c} stroke={shade(c, -0.45)} strokeWidth="0.4" />
      <path d={`M0 ${f(-k)} V${f(k)}`} stroke={shade(c, -0.45)} strokeWidth="0.4" />
    </g>
  );
}
function particle(id: string, d: Dot): ReactNode {
  const s = d.s;
  switch (id) {
    case "lucciole": return glow("#d8ff6a", s * 0.6);
    case "sfere-oro": return glow("#ffd76a", s);
    case "sfere-azzurre": return glow("#7fe3ff", s);
    case "sfere-viola": return glow("#c79bff", s);
    case "fatui-blu":
    case "fatui-verdi": {
      const c = id === "fatui-blu" ? "#6ad0ff" : "#8dff9a";
      return (
        <g>
          <circle r={f(s * 7)} fill={c} opacity="0.14" />
          <path d={`M0 ${f(-s * 9)} C${f(s * 5)} ${f(-s * 2)} ${f(s * 4)} ${f(s * 4)} 0 ${f(s * 4)} C${f(-s * 4)} ${f(s * 4)} ${f(-s * 5)} ${f(-s * 2)} 0 ${f(-s * 9)} Z`} fill={c} opacity="0.85" />
          <circle cy={f(s * 0.8)} r={f(s * 1.6)} fill="#fff" />
        </g>
      );
    }
    case "scintille": return <path d={`M0 ${f(-s * 5)} L${f(s)} ${f(-s)} L${f(s * 5)} 0 L${f(s)} ${f(s)} L0 ${f(s * 5)} L${f(-s)} ${f(s)} L${f(-s * 5)} 0 L${f(-s)} ${f(-s)} Z`} fill="#fff6c8" stroke="#ffd76a" strokeWidth="0.4" />;
    case "braci":
      return (
        <g>
          <path d={`M0 0 l${f(-s * 2)} ${f(s * 8)}`} stroke="#ff7a2a" strokeOpacity="0.5" strokeWidth={f(s)} strokeLinecap="round" />
          <circle r={f(s * 3.4)} fill="#ff5a1f" opacity="0.2" />
          <circle r={f(s * 1.5)} fill="#ffb347" />
        </g>
      );
    case "stelle": {
      const p = Array.from({ length: 10 }, (_, i) => {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = (i % 2 ? 2 : 5) * s;
        return `${f(Math.cos(a) * r)} ${f(Math.sin(a) * r)}`;
      }).join(" L");
      return <path d={`M${p} Z`} fill="#ffe680" stroke="#b8860b" strokeWidth="0.4" />;
    }
    case "neve":
      return <g stroke="#fff" strokeWidth={f(0.7 * s)} strokeLinecap="round">{[0, 60, 120].map((a) => <path key={a} d={`M0 ${f(-4 * s)} V${f(4 * s)} M${f(-1.4 * s)} ${f(-2.6 * s)} L0 ${f(-1.6 * s)} L${f(1.4 * s)} ${f(-2.6 * s)}`} transform={`rotate(${a})`} />)}</g>;
    case "foglie": return leaf(d.i % 2 ? "#5f9a3a" : "#7fb850", s);
    case "foglie-autunno": return leaf(["#d9742a", "#c4473d", "#e0a43a"][d.i % 3], s);
    case "petali-rosa":
    case "petali-bianchi": {
      const c = id === "petali-rosa" ? "#ffb3cf" : "#fbf6ee";
      return <path d={`M0 ${f(-s * 5)} C${f(s * 4)} ${f(-s * 2)} ${f(s * 3)} ${f(s * 4)} 0 ${f(s * 5)} C${f(-s * 3)} ${f(s * 4)} ${f(-s * 4)} ${f(-s * 2)} 0 ${f(-s * 5)} Z`} fill={c} stroke={shade(c, -0.25)} strokeWidth="0.4" />;
    }
    case "bolle":
      return (
        <g>
          <circle r={f(s * 5)} fill="#bfe9ff" fillOpacity="0.12" stroke="#e8f8ff" strokeOpacity="0.8" strokeWidth="0.6" />
          <path d={`M${f(-s * 3)} ${f(-s * 1.4)} A${f(s * 3.4)} ${f(s * 3.4)} 0 0 1 ${f(-s * 0.6)} ${f(-s * 3.4)}`} stroke="#fff" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        </g>
      );
    case "piume":
      return (
        <g>
          <path d={`M0 ${f(-s * 8)} C${f(s * 4)} ${f(-s * 3)} ${f(s * 3)} ${f(s * 4)} 0 ${f(s * 7)} C${f(-s * 3)} ${f(s * 4)} ${f(-s * 4)} ${f(-s * 3)} 0 ${f(-s * 8)} Z`} fill="#f4f1ea" stroke="#9a968c" strokeWidth="0.4" />
          <path d={`M0 ${f(-s * 8)} V${f(s * 10)}`} stroke="#9a968c" strokeWidth="0.5" />
        </g>
      );
    case "farfalle": {
      const c = ["#f08a24", "#2f7fe0", "#9a4fd0"][d.i % 3];
      return (
        <g>
          {[1, -1].map((k) => <path key={k} d={`M0 0 C${f(k * s * 3)} ${f(-s * 7)} ${f(k * s * 9)} ${f(-s * 5)} ${f(k * s * 6)} 0 C${f(k * s * 8)} ${f(s * 4)} ${f(k * s * 3)} ${f(s * 5)} 0 0 Z`} fill={c} stroke="#17110c" strokeWidth="0.7" />)}
          <path d={`M0 ${f(-s * 3)} V${f(s * 3)}`} stroke="#17110c" strokeWidth="1" strokeLinecap="round" />
        </g>
      );
    }
    case "pipistrelli": return <path d={`M0 ${f(-s * 2)} L${f(s * 1.2)} ${f(-s * 3.4)} L${f(s * 1.6)} ${f(-s * 1.4)} C${f(s * 5)} ${f(-s * 5)} ${f(s * 9)} ${f(-s * 3)} ${f(s * 11)} ${f(s * 1)} C${f(s * 8)} 0 ${f(s * 7)} ${f(s * 1)} ${f(s * 6)} ${f(s * 3)} C${f(s * 4)} ${f(s * 1)} ${f(s * 2)} ${f(s * 2)} 0 ${f(s * 4)} C${f(-s * 2)} ${f(s * 2)} ${f(-s * 4)} ${f(s * 1)} ${f(-s * 6)} ${f(s * 3)} C${f(-s * 7)} ${f(s * 1)} ${f(-s * 8)} 0 ${f(-s * 11)} ${f(s * 1)} C${f(-s * 9)} ${f(-s * 3)} ${f(-s * 5)} ${f(-s * 5)} ${f(-s * 1.6)} ${f(-s * 1.4)} L${f(-s * 1.2)} ${f(-s * 3.4)} Z`} fill="#221c2a" stroke="#000" strokeOpacity="0.5" strokeWidth="0.3" />;
    case "corvi": return <path d={`M${f(-s * 12)} ${f(-s * 2)} C${f(-s * 8)} ${f(-s * 7)} ${f(-s * 3)} ${f(-s * 5)} 0 0 C${f(s * 3)} ${f(-s * 5)} ${f(s * 8)} ${f(-s * 7)} ${f(s * 12)} ${f(-s * 2)} C${f(s * 8)} ${f(-s * 3)} ${f(s * 4)} ${f(-s * 1)} ${f(s * 2)} ${f(s * 3)} L${f(s * 4)} ${f(s * 5)} L0 ${f(s * 4)} L${f(-s * 2)} ${f(s * 3)} C${f(-s * 4)} ${f(-s * 1)} ${f(-s * 8)} ${f(-s * 3)} ${f(-s * 12)} ${f(-s * 2)} Z`} fill="#15151a" />;
    case "rune-oro":
    case "rune-azzurre": {
      const c = id === "rune-oro" ? "#ffd76a" : "#7fe3ff";
      return (
        <g transform={`scale(${f(s)})`}>
          <circle r="8" fill={c} opacity="0.14" />
          <path d={RUNES[d.i % RUNES.length]} stroke={c} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    }
    case "cristalli":
      return (
        <g transform={`scale(${f(s)})`}>
          <path d="M0 -8 L4 -2 L2 8 L-2 8 L-4 -2 Z" fill="#b99cff" stroke="#4b2f8a" strokeWidth="0.5" />
          <path d="M0 -8 L0 8 M-4 -2 L4 -2" stroke="#efe6ff" strokeOpacity="0.7" strokeWidth="0.4" />
        </g>
      );
    case "fulmini": return <path d={`M${f(s * 2)} ${f(-s * 10)} L${f(-s * 3)} ${f(-s * 1)} L${f(s * 1)} ${f(-s * 1)} L${f(-s * 2)} ${f(s * 10)} L${f(s * 4)} ${f(s * 0.5)} L0 ${f(s * 0.5)} Z`} fill="#fff27a" stroke="#d9a400" strokeWidth="0.4" strokeLinejoin="round" />;
    case "cuori": return <path d={`M0 ${f(s * 4)} C${f(-s * 7)} ${f(-s * 1)} ${f(-s * 4)} ${f(-s * 6)} 0 ${f(-s * 2.4)} C${f(s * 4)} ${f(-s * 6)} ${f(s * 7)} ${f(-s * 1)} 0 ${f(s * 4)} Z`} fill="#ff6b8b" stroke="#a82848" strokeWidth="0.4" />;
    default:
      return null;
  }
}
/** particelle dritte: non si girano (luci, fiamme, rune) */
const UPRIGHT = new Set(["lucciole", "sfere-oro", "sfere-azzurre", "sfere-viola", "fatui-blu", "fatui-verdi", "braci", "bolle", "rune-oro", "rune-azzurre", "cuori", "corvi", "pipistrelli"]);
function FxAroundShape({ id, view, layer }: { id: string; view: FxView; layer: FxLayer }): ReactNode {
  if (id === "pianeti") {
    const [cx, rx] = view === "front" ? [100, 84] : [158, 104];
    const cy = 190;
    const ry = 24;
    const moons: [number, string, number][] = [[20, "#e8e2d0", 6], [150, "#9fc4ff", 4.4], [262, "#ffb37a", 5]];
    return (
      <g transform={`rotate(-12 ${cx} ${cy})`}>
        <path d={layer === "back" ? `M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}` : `M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`} stroke="#cfe0ff" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="2 3" fill="none" />
        {moons.filter(([a]) => (a > 180) === (layer === "back")).map(([a, c, r], i) => {
          const t = (a * Math.PI) / 180;
          const x = cx + Math.cos(t) * rx;
          const y = cy + Math.sin(t) * ry;
          return (
            <g key={i} transform={`translate(${f(x)} ${f(y)})`}>
              <circle r={r * 1.9} fill={c} opacity="0.16" />
              <circle r={r} fill={c} stroke={shade(c, -0.5)} strokeWidth="0.5" />
              <circle cx={-r * 0.3} cy={-r * 0.3} r={r * 0.28} fill={shade(c, -0.25)} />
              <circle cx={r * 0.35} cy={r * 0.2} r={r * 0.18} fill={shade(c, -0.25)} />
            </g>
          );
        })}
      </g>
    );
  }
  const big = id === "corvi" || id === "pipistrelli" || id === "farfalle";
  const dots = scatter(view, id.length * 97 + id.charCodeAt(0) * 13 + id.charCodeAt(id.length - 1), big ? 8 : 14);
  return (
    <g>
      {dots.filter((d) => (d.i % 2 === 0) === (layer === "back")).map((d) => (
        <g key={d.i} transform={`translate(${f(d.x)} ${f(d.y)})${UPRIGHT.has(id) ? "" : ` rotate(${f(d.rot)})`}`}>{particle(id, d)}</g>
      ))}
    </g>
  );
}

/* ───────────────────────── ai piedi ───────────────────────── */

const GROUND_COLORS: Record<string, string> = {
  "cerchio-oro": "#ffd76a", "cerchio-azzurro": "#7fe3ff", "cerchio-viola": "#c79bff", "cerchio-rosso": "#ff6a5a", "cerchio-verde": "#8dff9a",
  "fiamme-rosse": "#ff5a1f", "fiamme-blu": "#3fa8ff", "fiamme-verdi": "#4fdc6a",
  "nebbia-bianca": "#eef2f4", "nebbia-viola": "#b79bff", "nebbia-verde": "#9ff0b0",
};
function flame(c: string, h: number, w: number) {
  return (
    <g>
      <path d={`M0 0 C${f(-w)} ${f(-h * 0.2)} ${f(-w * 0.9)} ${f(-h * 0.6)} ${f(-w * 0.2)} ${f(-h)} C${f(w * 0.1)} ${f(-h * 0.7)} ${f(w * 0.9)} ${f(-h * 0.6)} ${f(w * 0.7)} ${f(-h * 0.25)} C${f(w)} ${f(-h * 0.1)} ${f(w * 0.6)} 0 0 0 Z`} fill={c} opacity="0.9" />
      <path d={`M0 0 C${f(-w * 0.55)} ${f(-h * 0.15)} ${f(-w * 0.4)} ${f(-h * 0.4)} 0 ${f(-h * 0.62)} C${f(w * 0.4)} ${f(-h * 0.4)} ${f(w * 0.5)} ${f(-h * 0.1)} 0 0 Z`} fill={shade(c, 0.55)} />
      <ellipse cy={f(-h * 0.1)} rx={f(w * 0.2)} ry={f(h * 0.12)} fill="#fff" opacity="0.85" />
    </g>
  );
}
function FxGroundShape({ id, view, layer, uid }: { id: string; view: FxView; layer: FxLayer; uid: string }): ReactNode {
  const R = view === "front" ? 72 : 88;
  const ry = R * 0.17;
  const c = GROUND_COLORS[id] ?? "#ffffff";
  const back = layer === "back";
  const r = rng(id.length * 131 + id.charCodeAt(1) * 7);
  /** n punti sul bordo: quelli dietro (y<0) nello strato dietro, gli altri davanti ai piedi */
  const ring = (n: number, k = 1, jitter = 0.5) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i + r() * jitter) / n) * Math.PI * 2;
      return { x: Math.cos(a) * R * k, y: Math.sin(a) * ry * k, i, u: r() };
    }).filter((p) => (p.y < 0) === back);
  /** n punti sparsi dentro l'ovale */
  const inside = (n: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = r() * Math.PI * 2;
      const q = Math.sqrt(r());
      return { x: Math.cos(a) * R * q, y: Math.sin(a) * ry * q, i, u: r() };
    }).filter((p) => (p.y < 0) === back);
  if (id.startsWith("cerchio-")) {
    if (!back) {
      return <g>{[-0.7, -0.3, 0.2, 0.62].map((k, i) => <path key={i} d={`M${f(k * R)} ${f(ry * 0.5)} V${f(-26 - i * 7)}`} stroke={c} strokeOpacity="0.28" strokeWidth="1.4" strokeLinecap="round" />)}</g>;
    }
    const star = Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      return [Math.cos(a) * R * 0.82, Math.sin(a) * ry * 0.82];
    });
    return (
      <g>
        <defs>
          <radialGradient id={`${uid}fxg`}>
            <stop offset="0" stopColor={c} stopOpacity="0.45" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse rx={R * 1.15} ry={ry * 1.5} fill={`url(#${uid}fxg)`} />
        <ellipse rx={R} ry={ry} fill="none" stroke={c} strokeWidth="1.6" />
        <ellipse rx={R * 0.86} ry={ry * 0.86} fill="none" stroke={c} strokeWidth="0.7" />
        <ellipse rx={R * 0.42} ry={ry * 0.42} fill="none" stroke={c} strokeWidth="0.9" />
        <path d={`M${[0, 2, 4].map((i) => `${f(star[i][0])} ${f(star[i][1])}`).join(" L")} Z M${[1, 3, 5].map((i) => `${f(star[i][0])} ${f(star[i][1])}`).join(" L")} Z`} fill="none" stroke={c} strokeWidth="0.9" strokeLinejoin="round" />
        {Array.from({ length: 18 }, (_, i) => {
          const a = (i * Math.PI) / 9;
          return <path key={i} d={`M${f(Math.cos(a) * R * 0.89)} ${f(Math.sin(a) * ry * 0.89)} L${f(Math.cos(a) * R * 0.97)} ${f(Math.sin(a) * ry * 0.97)}`} stroke="#fff" strokeOpacity="0.8" strokeWidth={i % 3 ? 0.6 : 1.4} />;
        })}
      </g>
    );
  }
  if (id.startsWith("fiamme-")) {
    return (
      <g>
        {back ? <ellipse rx={R} ry={ry} fill={c} opacity="0.2" /> : null}
        {ring(14, 0.95).map((p) => <g key={p.i} transform={`translate(${f(p.x)} ${f(p.y + 2)})`}>{flame(c, 16 + p.u * 16, 6 + p.u * 3)}</g>)}
      </g>
    );
  }
  if (id.startsWith("nebbia-")) {
    return (
      <g>
        <defs>
          <radialGradient id={`${uid}fxg${back ? "b" : "f"}`}>
            <stop offset="0" stopColor={c} stopOpacity="0.6" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </radialGradient>
        </defs>
        {(back ? [[-0.6, -6, 0.6], [0.5, -9, 0.7], [0, -3, 0.9]] : [[-0.75, 3, 0.55], [0.7, 2, 0.6], [-0.1, 6, 0.75], [0.3, 0, 0.5]]).map(([kx, y, k], i) => (
          <ellipse key={i} cx={f(kx * R)} cy={y} rx={f(R * k)} ry={f(13 * k + 5)} fill={`url(#${uid}fxg${back ? "b" : "f"})`} />
        ))}
      </g>
    );
  }
  switch (id) {
    case "ghiaccio":
    case "cristalli": {
      const col = id === "ghiaccio" ? "#bfe9ff" : "#b99cff";
      return (
        <g>
          {back ? <ellipse rx={R} ry={ry} fill={col} opacity="0.22" /> : null}
          {ring(11, 0.92).map((p) => {
            const h = 12 + p.u * 22;
            const w = 3 + p.u * 3;
            const lean = (p.x / R) * 7;
            return (
              <g key={p.i} transform={`translate(${f(p.x)} ${f(p.y + 2)})`}>
                <path d={`M${f(-w)} 0 L${f(lean - w * 0.3)} ${f(-h * 0.8)} L${f(lean)} ${f(-h)} L${f(lean + w * 0.5)} ${f(-h * 0.7)} L${f(w)} 0 Z`} fill={col} stroke={shade(col, -0.5)} strokeWidth="0.5" strokeLinejoin="round" />
                <path d={`M${f(lean)} ${f(-h)} L0 0`} stroke="#fff" strokeOpacity="0.75" strokeWidth="0.5" />
              </g>
            );
          })}
        </g>
      );
    }
    case "erba":
      return (
        <g>
          {back ? <ellipse rx={R} ry={ry} fill="#3f7d3a" opacity="0.45" /> : null}
          {ring(26, 0.96, 0.9).map((p) => (
            <g key={p.i} transform={`translate(${f(p.x)} ${f(p.y + 2)})`}>
              <path d={`M0 0 Q${f((p.u - 0.5) * 6)} ${f(-6 - p.u * 6)} ${f((p.u - 0.5) * 9)} ${f(-9 - p.u * 9)}`} stroke={p.i % 2 ? "#4f9a3a" : "#6fbf4a"} strokeWidth="1.3" fill="none" strokeLinecap="round" />
              {p.i % 5 === 0 ? <g transform={`translate(${f((p.u - 0.5) * 9)} ${f(-10 - p.u * 9)})`}>{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={f(Math.cos((a * Math.PI) / 180) * 1.8)} cy={f(Math.sin((a * Math.PI) / 180) * 1.8)} r="1.3" fill={["#fff", "#ffd76a", "#ffa8d8"][p.i % 3]} />)}<circle r="0.9" fill="#e0a43a" /></g> : null}
            </g>
          ))}
        </g>
      );
    case "funghi":
      return (
        <g>
          {ring(7, 0.9, 0.8).map((p) => {
            const h = 6 + p.u * 7;
            const red = p.i % 2 === 0;
            return (
              <g key={p.i} transform={`translate(${f(p.x)} ${f(p.y + 2)})`}>
                <path d={`M-1.6 0 L-1.2 ${f(-h)} h2.4 L1.6 0 Z`} fill="#f1e8d6" stroke={INK} strokeWidth="0.4" />
                <path d={`M${f(-h * 0.8)} ${f(-h)} C${f(-h * 0.7)} ${f(-h * 1.9)} ${f(h * 0.7)} ${f(-h * 1.9)} ${f(h * 0.8)} ${f(-h)} Z`} fill={red ? "#c8372d" : "#9a6a3a"} stroke={INK} strokeWidth="0.5" />
                {red ? <g fill="#fff"><circle cx={f(-h * 0.3)} cy={f(-h * 1.35)} r="0.9" /><circle cx={f(h * 0.25)} cy={f(-h * 1.5)} r="0.7" /><circle cx={f(h * 0.4)} cy={f(-h * 1.15)} r="0.6" /></g> : null}
              </g>
            );
          })}
        </g>
      );
    case "radici":
      return (
        <g fill="none" strokeLinecap="round">
          {ring(9, 1, 0.6).map((p) => (
            <g key={p.i}>
              <path d={`M${f(p.x * 0.2)} ${f(p.y * 0.2)} Q${f(p.x * 0.6)} ${f(p.y * 0.6 - 8 * p.u - 2)} ${f(p.x * 1.05)} ${f(p.y * 1.05 + 2)}`} stroke="#2c1b10" strokeWidth={f(3.6 - p.u)} />
              <path d={`M${f(p.x * 0.2)} ${f(p.y * 0.2)} Q${f(p.x * 0.6)} ${f(p.y * 0.6 - 8 * p.u - 2)} ${f(p.x * 1.05)} ${f(p.y * 1.05 + 2)}`} stroke="#6a4a2c" strokeWidth={f(2.2 - p.u)} />
            </g>
          ))}
        </g>
      );
    case "acqua":
      return back ? (
        <g>
          <ellipse rx={R} ry={ry} fill="#2f7fbf" opacity="0.45" />
          {[1, 0.72, 0.44].map((k) => <ellipse key={k} rx={R * k} ry={ry * k} fill="none" stroke="#cfeeff" strokeOpacity="0.75" strokeWidth="0.8" />)}
        </g>
      ) : (
        <g>{[-0.5, 0.35].map((k, i) => <path key={i} d={`M${f(k * R - 9)} ${f(ry * 0.5)} q9 -3 18 0`} stroke="#fff" strokeOpacity="0.8" strokeWidth="0.9" fill="none" strokeLinecap="round" />)}</g>
      );
    case "lava":
      return back ? (
        <g>
          <ellipse rx={R * 1.1} ry={ry * 1.5} fill="#ff5a1f" opacity="0.18" />
          <ellipse rx={R} ry={ry} fill="#241410" stroke="#0e0806" strokeWidth="0.8" />
          {Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2 + r();
            const x1 = Math.cos(a) * R * 0.15;
            const y1 = Math.sin(a) * ry * 0.15;
            const x2 = Math.cos(a + 0.3) * R * 0.55;
            const y2 = Math.sin(a + 0.3) * ry * 0.55;
            const x3 = Math.cos(a - 0.1) * R * 0.95;
            const y3 = Math.sin(a - 0.1) * ry * 0.95;
            return (
              <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d={`M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} L${f(x3)} ${f(y3)}`} stroke="#ff5a1f" strokeWidth="2.2" />
                <path d={`M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} L${f(x3)} ${f(y3)}`} stroke="#ffd76a" strokeWidth="0.8" />
              </g>
            );
          })}
        </g>
      ) : null;
    case "nuvola":
      return (
        <g>
          {(back ? [[-0.7, -3, 15], [-0.25, -8, 19], [0.3, -7, 18], [0.75, -2, 14]] : [[-0.85, 5, 13], [-0.45, 7, 16], [0, 9, 17], [0.45, 7, 16], [0.85, 5, 12]]).map(([k, y, rr], i) => (
            <circle key={i} cx={f(k * R)} cy={y} r={rr} fill={back ? "#dfe6ec" : "#ffffff"} stroke="#aeb9c4" strokeWidth="0.5" />
          ))}
        </g>
      );
    case "ombra":
      return (
        <g>
          {back ? <ellipse rx={R} ry={ry} fill="#140a22" opacity="0.85" /> : null}
          {ring(9, 0.85, 0.6).map((p) => (
            <path key={p.i} d={`M${f(p.x - 3)} ${f(p.y + 2)} C${f(p.x - 6)} ${f(p.y - 12)} ${f(p.x + 8)} ${f(p.y - 16 - p.u * 10)} ${f(p.x + 1)} ${f(p.y - 26 - p.u * 14)} C${f(p.x + 5)} ${f(p.y - 14)} ${f(p.x + 2)} ${f(p.y - 8)} ${f(p.x + 3)} ${f(p.y + 2)} Z`} fill="#1c1030" stroke="#6a3fb0" strokeOpacity="0.7" strokeWidth="0.5" />
          ))}
        </g>
      );
    case "stelle":
      return (
        <g>
          {back ? <ellipse rx={R} ry={ry} fill="#ffe680" opacity="0.14" /> : null}
          {inside(26).map((p) => {
            const s = 0.8 + p.u * 1.6;
            return <path key={p.i} transform={`translate(${f(p.x)} ${f(p.y)})`} d={`M0 ${f(-s * 2.6)} L${f(s * 0.6)} ${f(-s * 0.6)} L${f(s * 2.6)} 0 L${f(s * 0.6)} ${f(s * 0.6)} L0 ${f(s * 2.6)} L${f(-s * 0.6)} ${f(s * 0.6)} L${f(-s * 2.6)} 0 L${f(-s * 0.6)} ${f(-s * 0.6)} Z`} fill={p.i % 3 ? "#fff6c8" : "#ffffff"} />;
          })}
        </g>
      );
    case "foglie":
    case "petali":
      return (
        <g>
          {inside(30).map((p) => {
            const col = id === "foglie" ? ["#d9742a", "#c4473d", "#e0a43a", "#8a5a2a"][p.i % 4] : ["#ffb3cf", "#ff8fb5", "#ffe1ec"][p.i % 3];
            return <ellipse key={p.i} cx={f(p.x)} cy={f(p.y)} rx={f(2.6 + p.u * 2)} ry={f(1.1 + p.u * 0.7)} transform={`rotate(${f(p.u * 180)} ${f(p.x)} ${f(p.y)})`} fill={col} stroke={shade(col, -0.4)} strokeWidth="0.3" />;
          })}
        </g>
      );
    case "pietra":
      return back ? (
        <g>
          <path d={`M${-R} 0 v9 A${R} ${ry} 0 0 0 ${R} 9 v-9 Z`} fill="#5d6468" stroke={INK} strokeWidth="0.7" />
          <ellipse rx={R} ry={ry} fill="#8a9297" stroke={INK} strokeWidth="0.7" />
          <ellipse rx={R * 0.82} ry={ry * 0.82} fill="none" stroke="#5d6468" strokeWidth="0.8" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4 + 0.3;
            return <path key={i} transform={`translate(${f(Math.cos(a) * R * 0.91)} ${f(Math.sin(a) * ry * 0.91)}) scale(0.45 0.22)`} d={RUNES[i % RUNES.length]} stroke="#2e3336" strokeWidth="2.4" fill="none" strokeLinecap="round" />;
          })}
          <path d={`M${f(-R * 0.5)} ${f(ry * 0.2)} l8 3 l5 -4 M${f(R * 0.3)} ${f(-ry * 0.5)} l-6 3 l-4 6`} stroke="#3e4548" strokeWidth="0.6" fill="none" />
        </g>
      ) : null;
    case "ragnatela":
      return back ? (
        <g stroke="#f2f4f6" strokeOpacity="0.8" fill="none">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return <path key={i} d={`M0 0 L${f(Math.cos(a) * R)} ${f(Math.sin(a) * ry)}`} strokeWidth="0.5" />;
          })}
          {[0.25, 0.45, 0.65, 0.85, 1].map((k) => (
            <path key={k} strokeWidth="0.5" d={`M${Array.from({ length: 13 }, (_, i) => {
              const a = (i * Math.PI) / 6;
              return `${f(Math.cos(a) * R * k)} ${f(Math.sin(a) * ry * k)}`;
            }).join(" L")}`} />
          ))}
        </g>
      ) : null;
    default:
      return null;
  }
}

/* ───────────────────────── testa ───────────────────────── */

const BONE = "#e9dfc6";
function ridges(n: number, x0: number, y0: number, x1: number, y1: number, w: number, col: string) {
  return Array.from({ length: n }, (_, i) => {
    const k = (i + 1) / (n + 1);
    const x = x0 + (x1 - x0) * k;
    const y = y0 + (y1 - y0) * k;
    return <path key={i} d={`M${f(x - w * (1 - k))} ${f(y)} q${f(w * (1 - k))} -1.4 ${f(2 * w * (1 - k))} 0`} stroke={col} strokeWidth="0.45" fill="none" />;
  });
}
/** il pezzo di sinistra di una coppia (corna, orecchie): base attorno a (-10, 3) */
function pairPiece(id: string, look: AvatarLook): ReactNode {
  const hair = look.hairColor;
  switch (id) {
    case "corna-piccole":
      return <g><path d="M-14 4 Q-16 -7 -9 -12 Q-8 -3 -6 4 Z" fill={BONE} stroke={INK} strokeWidth="0.5" />{ridges(2, -10, 3, -9.5, -9, 3, "#9a8c6c")}</g>;
    case "corna-ariete":
      return (
        <g fill="none" strokeLinecap="round">
          <path d="M-8 3 C-20 -10 -36 0 -31 14 C-27 24 -15 20 -18 11" stroke={INK} strokeWidth="7.6" />
          <path d="M-8 3 C-20 -10 -36 0 -31 14 C-27 24 -15 20 -18 11" stroke="#b9a37a" strokeWidth="6.2" />
          <path d="M-8 3 C-20 -10 -36 0 -31 14 C-27 24 -15 20 -18 11" stroke="#6a5a3c" strokeWidth="6.2" strokeDasharray="0.7 2.6" />
          <path d="M-10 1 C-20 -8 -32 -2 -30 10" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" />
        </g>
      );
    case "corna-demone":
      return <g><path d="M-14 4 C-27 -6 -27 -30 -14 -42 C-19 -28 -15 -10 -6 4 Z" fill="#3a1418" stroke={INK} strokeWidth="0.5" /><path d="M-13 1 C-23 -8 -23 -26 -16 -36" stroke="#b23a3a" strokeOpacity="0.7" strokeWidth="0.9" fill="none" /></g>;
    case "corna-drago":
      return <g><path d="M-14 4 C-31 -3 -41 -22 -39 -40 C-31 -24 -19 -10 -6 4 Z" fill="#8f979c" stroke={INK} strokeWidth="0.5" />{[0.25, 0.45, 0.65, 0.82].map((k) => <path key={k} d={`M${f(-12 - 26 * k)} ${f(3 - 40 * k)} l${f(6 * (1 - k) + 2)} ${f(3 * (1 - k) + 1)}`} stroke="#4c5357" strokeWidth="0.6" />)}</g>;
    case "corna-cervo":
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {["#2c1b10", "#8a623c"].map((c, i) => (
            <path key={c} d="M-9 3 C-14 -12 -22 -22 -25 -40 M-14 -10 C-20 -10 -27 -14 -30 -22 M-20 -22 C-14 -24 -12 -30 -12 -36 M-23 -30 C-30 -30 -36 -34 -38 -42" stroke={c} strokeWidth={i ? 2.2 : 3.6} />
          ))}
        </g>
      );
    case "orecchie-gatto":
    case "orecchie-lupo": {
      const k = id === "orecchie-lupo" ? 1.25 : 1;
      const c = id === "orecchie-lupo" ? "#7d8288" : hair;
      return <g transform={`translate(-11 3) scale(${k}) translate(11 -3)`}><path d="M-18 6 L-16 -12 L-5 2 Z" fill={c} stroke={INK} strokeWidth="0.5" strokeLinejoin="round" /><path d="M-15.6 2 L-15 -7 L-9 1 Z" fill="#f2b7b0" /></g>;
    }
    case "orecchie-volpe":
      return <g><path d="M-19 6 L-18 -18 L-5 2 Z" fill="#d9742a" stroke={INK} strokeWidth="0.5" strokeLinejoin="round" /><path d="M-18 -18 L-16.6 -9 L-13 -11 Z" fill="#2a1a12" /><path d="M-16 2 L-16 -8 L-9 1 Z" fill="#f6efe2" /></g>;
    case "orecchie-coniglio":
      return <g><path d="M-14 4 C-20 -10 -20 -30 -14 -38 C-8 -30 -6 -10 -7 4 Z" fill="#f4f1ea" stroke={INK} strokeWidth="0.5" /><path d="M-12.6 0 C-16 -12 -16 -26 -13.6 -32 C-10.4 -26 -9.6 -12 -9.6 0 Z" fill="#f6b9c4" /></g>;
    case "antenne":
      return <g><path d="M-6 2 C-8 -12 -14 -20 -20 -22" stroke="#2c1b10" strokeWidth="0.9" fill="none" strokeLinecap="round" /><circle cx="-20" cy="-22" r="4.5" fill="#d8ff6a" opacity="0.25" /><circle cx="-20" cy="-22" r="2" fill="#eaff9a" stroke="#7a9a1a" strokeWidth="0.4" /></g>;
    default:
      return null;
  }
}
const PAIRS = new Set(["corna-piccole", "corna-ariete", "corna-demone", "corna-drago", "corna-cervo", "orecchie-gatto", "orecchie-volpe", "orecchie-coniglio", "orecchie-lupo", "antenne"]);
/** pezzi singoli, sopra la testa (origine: cima della testa) */
function singlePiece(id: string, view: FxView, uid: string): ReactNode {
  const narrow = view === "side" ? 0.86 : 1;
  switch (id) {
    case "unicorno":
      return (
        <g transform={view === "side" ? "translate(10 6) rotate(28)" : "translate(0 4)"}>
          <path d="M-3.4 0 L0 -32 L3.4 0 Z" fill="#f6efe2" stroke={INK} strokeWidth="0.5" strokeLinejoin="round" />
          {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${f(-3.2 + i * 0.6)} ${f(-3 - i * 5.6)} L${f(2.6 - i * 0.5)} ${f(-6 - i * 5.6)}`} stroke="#c9a24a" strokeWidth="0.6" />)}
        </g>
      );
    case "aureola-oro":
    case "aureola-azzurra":
    case "aureola-nera": {
      const c = id === "aureola-oro" ? "#ffd76a" : id === "aureola-azzurra" ? "#7fe3ff" : "#1a1420";
      const g = id === "aureola-nera" ? "#8a4fd0" : c;
      return (
        <g>
          <ellipse cy="-9" rx={16 * narrow} ry="4.4" fill="none" stroke={g} strokeOpacity="0.3" strokeWidth="6" />
          <ellipse cy="-9" rx={16 * narrow} ry="4.4" fill="none" stroke={c} strokeWidth="2.4" strokeDasharray={id === "aureola-nera" ? "9 2.5" : undefined} />
          <ellipse cy="-9.6" rx={15 * narrow} ry="3.8" fill="none" stroke="#fff" strokeOpacity={id === "aureola-nera" ? 0.25 : 0.8} strokeWidth="0.5" />
        </g>
      );
    }
    case "fiamma-rossa":
    case "fiamma-blu":
    case "fiamma-verde":
      return (
        <g transform="translate(0 -5)">
          <circle cy="-12" r="15" fill={id === "fiamma-rossa" ? "#ff5a1f" : id === "fiamma-blu" ? "#3fa8ff" : "#4fdc6a"} opacity="0.16" />
          {flame(id === "fiamma-rossa" ? "#ff5a1f" : id === "fiamma-blu" ? "#3fa8ff" : "#4fdc6a", 28, 9)}
        </g>
      );
    case "stella": {
      const p = Array.from({ length: 10 }, (_, i) => {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? 3.6 : 9;
        return `${f(Math.cos(a) * r)} ${f(Math.sin(a) * r - 19)}`;
      }).join(" L");
      return <g><circle cy="-19" r="14" fill="#ffe680" opacity="0.2" /><path d={`M${p} Z`} fill="#ffe680" stroke="#b8860b" strokeWidth="0.6" strokeLinejoin="round" /><path d="M-2 -23 l2 -4 l2 4" stroke="#fff" strokeWidth="0.6" fill="none" /></g>;
    }
    case "luna":
      return <g><circle cy="-19" r="14" fill="#dfe8ff" opacity="0.18" /><path d="M3 -29 A10 10 0 1 0 3 -9 A7.6 7.6 0 1 1 3 -29 Z" fill="#f2f0e4" stroke="#9aa3b8" strokeWidth="0.6" /></g>;
    case "cristallo":
      return <g transform="translate(0 -20)"><circle r="14" fill="#7fe3ff" opacity="0.18" /><path d="M0 -12 L5.4 -3 L3 11 L-3 11 L-5.4 -3 Z" fill="#9ff0ff" stroke="#2c6f8a" strokeWidth="0.6" strokeLinejoin="round" /><path d="M0 -12 V11 M-5.4 -3 H5.4" stroke="#fff" strokeOpacity="0.75" strokeWidth="0.5" /></g>;
    case "runa":
      return <g transform="translate(0 -19)"><circle r="13" fill="#c79bff" opacity="0.2" /><circle r="9.4" fill="none" stroke="#c79bff" strokeWidth="0.8" /><path d={RUNES[2]} stroke="#efe0ff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" transform="scale(1.15)" /></g>;
    case "corona-luce":
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}fxh`} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
              <stop offset="1" stopColor="#ffd76a" stopOpacity="0" />
            </linearGradient>
          </defs>
          <ellipse cy="-6" rx={15 * narrow} ry="3.6" fill="none" stroke="#ffe9a0" strokeWidth="1.6" />
          {[-12, -6, 0, 6, 12].map((x, i) => <path key={i} d={`M${f(x * narrow - 2.4)} -6 L${f(x * narrow * 1.25)} ${f(-26 + Math.abs(i - 2) * 5)} L${f(x * narrow + 2.4)} -6 Z`} fill={`url(#${uid}fxh)`} />)}
        </g>
      );
    case "corona-ghiaccio":
      return <g>{[-13, -8, -3, 3, 8, 13].map((x, i) => { const h = [9, 15, 20, 18, 13, 8][i]; return <g key={i}><path d={`M${f(x * narrow - 2.6)} 3 L${f(x * narrow - 0.6)} ${f(3 - h)} L${f(x * narrow + 2.8)} 3 Z`} fill="#bfe9ff" stroke="#3f7fa6" strokeWidth="0.5" strokeLinejoin="round" /><path d={`M${f(x * narrow - 0.6)} ${f(3 - h)} L${f(x * narrow)} 3`} stroke="#fff" strokeOpacity="0.8" strokeWidth="0.4" /></g>; })}</g>;
    case "corona-fiori":
      return (
        <g>
          <path d={`M${f(-16 * narrow)} 6 Q0 -3 ${f(16 * narrow)} 6`} stroke="#4f8a3a" strokeWidth="1.6" fill="none" />
          {[-14, -8.5, -3, 3, 8.5, 14].map((x, i) => {
            const y = 5.4 - (1 - (x * x) / 196) * 6;
            const c = ["#ff8fb5", "#fff", "#ffd76a", "#c79bff", "#fff", "#ff8fb5"][i];
            return (
              <g key={i} transform={`translate(${f(x * narrow)} ${f(y)})`}>
                <path d="M-3.4 1 q-2 -1 -3.4 1.4 q2.6 0.6 3.4 -1.4 Z" fill="#5f9a3a" />
                {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={f(Math.cos((a * Math.PI) / 180) * 2)} cy={f(Math.sin((a * Math.PI) / 180) * 2)} r="1.6" fill={c} stroke={shade(c, -0.35)} strokeWidth="0.25" />)}
                <circle r="1.1" fill="#e0a43a" />
              </g>
            );
          })}
        </g>
      );
    case "occhio":
      return (
        <g transform="translate(0 -18)">
          <circle r="14" fill="#c79bff" opacity="0.16" />
          {[-60, -30, 0, 30, 60].map((a) => <path key={a} d="M0 -9 V-13" stroke="#e7d6ff" strokeWidth="0.8" strokeLinecap="round" transform={`rotate(${a})`} />)}
          <path d="M-11 0 Q0 -9 11 0 Q0 9 -11 0 Z" fill="#fbf6ee" stroke={INK} strokeWidth="0.6" />
          <circle r="4.4" fill="#8a4fd0" stroke={INK} strokeWidth="0.4" />
          <circle r="1.9" fill="#120a1c" />
          <circle cx="-1.4" cy="-1.6" r="0.9" fill="#fff" />
        </g>
      );
    default:
      return null;
  }
}

/* ───────────────────────── componenti ───────────────────────── */

/** Schiena, intorno e ai piedi: nelle coordinate della figura (di fronte 200×370, di profilo 300×350). */
export function FantasyFx({ look, view, layer, uid }: { look: AvatarLook; view: FxView; layer: FxLayer; uid: string }) {
  const back = fxValue("fxBack", look.fxBack);
  const around = fxValue("fxAround", look.fxAround);
  const ground = fxValue("fxGround", look.fxGround);
  if (back === "nessuno" && around === "nessuno" && ground === "nessuno") return null;
  const feet = view === "front" ? "translate(100 356)" : "translate(150 340)";
  const spine = view === "front" ? "translate(100 112)" : "translate(140 116)";
  const id = `${uid}${layer}`;
  return (
    <g pointerEvents="none">
      {ground !== "nessuno" ? <g transform={feet}><FxGroundShape id={ground} view={view} layer={layer} uid={id} /></g> : null}
      {layer === "back" && back !== "nessuno" ? <g transform={spine}><FxBackShape id={back} view={view} look={look} uid={id} /></g> : null}
      {around !== "nessuno" ? <FxAroundShape id={around} view={view} layer={layer} /> : null}
    </g>
  );
}
/**
 * Sulla testa. «face»: coordinate del volto (centro x 50, cima della testa a `top`); «side»: coordinate della
 * figura di profilo (la testa guarda a destra).
 */
export function FantasyHead({ look, view, uid, top = 0 }: { look: AvatarLook; view: "face" | "side"; uid: string; top?: number }) {
  const id = fxValue("fxHead", look.fxHead);
  if (id === "nessuno") return null;
  const v: FxView = view === "face" ? "front" : "side";
  const frame = view === "face" ? `translate(50 ${f(top)})` : "translate(150 51) scale(1.2)";
  let node: ReactNode;
  if (PAIRS.has(id)) {
    const piece = pairPiece(id, look);
    node = v === "front" ? (
      <Fragment>
        {piece}
        <g transform="scale(-1 1)">{piece}</g>
      </Fragment>
    ) : (
      <Fragment>
        <g transform="translate(9 0.6) scale(-0.42 0.96)" opacity="0.8">{piece}</g>
        <g transform="translate(-2 0) scale(0.6 1)">{piece}</g>
      </Fragment>
    );
  } else node = singlePiece(id, v, uid);
  return <g transform={frame} pointerEvents="none">{node}</g>;
}
