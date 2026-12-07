/**
 * Altri copricapi: mago, tricorno, cilindro, paglia, basco, cowboy, elmo con le corna, turbante, colbacco,
 * bombetta e cappello conico. Stesse coordinate degli altri (avatar-hats): di fronte nel riquadro del volto
 * (centro x 50), di profilo in quelle della figura (la testa guarda a destra).
 */
import type { ReactNode } from "react";
import type { AvatarLook } from "@/lib/arcieri/avatar";

const f = (n: number) => n.toFixed(2);
const INK = "#1b130d";
const BONE = "#e9dfc6";
export const MORE_HATS: readonly (readonly [string, string])[] = [
  ["mago", "Da mago"], ["tricorno", "Tricorno"], ["cilindro", "Cilindro"], ["paglia", "Di paglia"], ["basco", "Basco"], ["cowboy", "Da cowboy"],
  ["vichingo", "Elmo con corna"], ["turbante", "Turbante"], ["colbacco", "Colbacco"], ["bombetta", "Bombetta"], ["conico", "Conico di paglia"],
];
const IDS = new Set(MORE_HATS.map((h) => h[0]));
export const isMoreHat = (hat: string) => IDS.has(hat);

function shade(hex: string, k: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return hex;
  const n = Number.parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `#${((ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, "0")}`;
}
function Defs({ uid, c }: { uid: string; c: string }) {
  return (
    <defs>
      <linearGradient id={`${uid}hmx`} x1="0" y1="0" x2="0.7" y2="1">
        <stop offset="0" stopColor={shade(c, 0.24)} />
        <stop offset="0.5" stopColor={c} />
        <stop offset="1" stopColor={shade(c, -0.42)} />
      </linearGradient>
      <linearGradient id={`${uid}hms`} x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stopColor="#eef1f4" />
        <stop offset="0.5" stopColor="#9aa3ab" />
        <stop offset="1" stopColor="#4c555d" />
      </linearGradient>
    </defs>
  );
}
const edge = { stroke: INK, strokeOpacity: 0.82, strokeWidth: 0.5, strokeLinejoin: "round" as const };

export function FaceHatMore({ look, uid, rx, ry, fy }: { look: AvatarLook; uid: string; rx: number; ry: number; fy: number }): ReactNode {
  if (!isMoreHat(look.hat)) return null;
  const c = look.hatColor;
  const L = 50 - rx;
  const R = 50 + rx;
  const top = fy - ry;
  const y0 = fy - 11;
  const cl = `url(#${uid}hmx)`;
  const dark = shade(c, -0.3);
  const band = look.trim || "#c9a24a";
  switch (look.hat) {
    case "mago":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M3 ${f(y0)} C12 ${f(y0 - 9)} 88 ${f(y0 - 9)} 97 ${f(y0)} C88 ${f(y0 + 6.4)} 12 ${f(y0 + 6.4)} 3 ${f(y0)} Z`} fill={dark} {...edge} />
          <path d={`M${f(L)} ${f(y0 - 2)} C${f(L + 6)} ${f(top - 20)} 48 ${f(top - 40)} 64 ${f(top - 52)} C59 ${f(top - 36)} ${f(R - 3)} ${f(top - 16)} ${f(R)} ${f(y0 - 2)} Q50 ${f(y0 + 2)} ${f(L)} ${f(y0 - 2)} Z`} fill={cl} {...edge} />
          <path d={`M${f(L + 5)} ${f(top - 8)} C${f(L + 9)} ${f(top - 24)} 50 ${f(top - 40)} 60 ${f(top - 48)}`} stroke="#fff" strokeOpacity="0.24" strokeWidth="0.7" fill="none" strokeLinecap="round" />
          <path d={`M${f(L + 0.4)} ${f(y0 - 6.6)} Q50 ${f(y0 - 3)} ${f(R - 0.4)} ${f(y0 - 6.6)} L${f(R)} ${f(y0 - 2)} Q50 ${f(y0 + 2)} ${f(L)} ${f(y0 - 2)} Z`} fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.35" />
          {[[44, top - 18, 1.5], [55, top - 30, 1.1], [58, top - 12, 1.3]].map(([x, y, s], i) => <path key={i} d={`M${f(x)} ${f(y - 2.6 * s)} l${f(0.7 * s)} ${f(1.9 * s)} l${f(1.9 * s)} ${f(0.7 * s)} l${f(-1.9 * s)} ${f(0.7 * s)} l${f(-0.7 * s)} ${f(1.9 * s)} l${f(-0.7 * s)} ${f(-1.9 * s)} l${f(-1.9 * s)} ${f(-0.7 * s)} l${f(1.9 * s)} ${f(-0.7 * s)} Z`} fill="#ffe680" opacity="0.9" />)}
          <path d={`M12 ${f(y0 + 3)} C30 ${f(y0 + 7.4)} 70 ${f(y0 + 7.4)} 88 ${f(y0 + 3)}`} stroke="#000" strokeOpacity="0.3" strokeWidth="2" fill="none" />
        </g>
      );
    case "tricorno":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M${f(L + 3)} ${f(y0 - 6)} C${f(L + 2)} ${f(top - 15)} ${f(R - 2)} ${f(top - 15)} ${f(R - 3)} ${f(y0 - 6)} Z`} fill={dark} {...edge} />
          <path d={`M${f(L - 13)} ${f(y0 - 3)} C${f(L - 9)} ${f(y0 - 17)} 38 ${f(top - 9)} 50 ${f(top - 13)} C62 ${f(top - 9)} ${f(R + 9)} ${f(y0 - 17)} ${f(R + 13)} ${f(y0 - 3)} C${f(R + 2)} ${f(y0 + 3)} 62 ${f(y0 - 3)} 50 ${f(y0 + 2)} C38 ${f(y0 - 3)} ${f(L - 2)} ${f(y0 + 3)} ${f(L - 13)} ${f(y0 - 3)} Z`} fill={cl} {...edge} />
          <path d={`M${f(L - 12)} ${f(y0 - 3.4)} C${f(L - 2)} ${f(y0 + 1.6)} 38 ${f(y0 - 4.4)} 50 ${f(y0 + 0.6)} C62 ${f(y0 - 4.4)} ${f(R + 2)} ${f(y0 + 1.6)} ${f(R + 12)} ${f(y0 - 3.4)}`} stroke="#d9b45a" strokeWidth="1.1" fill="none" />
          <circle cx="50" cy={f(y0 - 5)} r="2" fill="#d9b45a" stroke={INK} strokeWidth="0.3" />
          <path d={`M${f(L - 6)} ${f(y0 - 8)} C${f(L + 2)} ${f(y0 - 14)} 40 ${f(top - 8)} 49 ${f(top - 11)}`} stroke="#fff" strokeOpacity="0.22" strokeWidth="0.6" fill="none" strokeLinecap="round" />
        </g>
      );
    case "cilindro":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <ellipse cx="50" cy={f(y0 - 1)} rx={f(rx + 10)} ry="3.6" fill={dark} {...edge} />
          <path d={`M${f(L + 2)} ${f(y0 - 1.6)} L${f(L)} ${f(top - 27)} Q50 ${f(top - 31)} ${f(R)} ${f(top - 27)} L${f(R - 2)} ${f(y0 - 1.6)} Q50 ${f(y0 + 1.6)} ${f(L + 2)} ${f(y0 - 1.6)} Z`} fill={cl} {...edge} />
          <ellipse cx="50" cy={f(top - 27)} rx={f(rx)} ry="2.4" fill={shade(c, 0.12)} stroke={INK} strokeOpacity="0.5" strokeWidth="0.3" />
          <path d={`M${f(L + 1.6)} ${f(y0 - 7)} Q50 ${f(y0 - 4)} ${f(R - 1.6)} ${f(y0 - 7)} L${f(R - 2)} ${f(y0 - 1.6)} Q50 ${f(y0 + 1.6)} ${f(L + 2)} ${f(y0 - 1.6)} Z`} fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.35" />
          <path d={`M${f(L + 4)} ${f(y0 - 9)} L${f(L + 3)} ${f(top - 24)}`} stroke="#fff" strokeOpacity="0.3" strokeWidth="1" strokeLinecap="round" />
        </g>
      );
    case "paglia":
    case "conico": {
      const cone = look.hat === "conico";
      return (
        <g>
          <Defs uid={uid} c={c} />
          {cone ? (
            <path d={`M1 ${f(y0 + 2)} L50 ${f(top - 17)} L99 ${f(y0 + 2)} Q50 ${f(y0 + 8)} 1 ${f(y0 + 2)} Z`} fill={cl} {...edge} />
          ) : (
            <>
              <path d={`M1 ${f(y0)} C10 ${f(y0 - 9)} 90 ${f(y0 - 9)} 99 ${f(y0)} C90 ${f(y0 + 7)} 10 ${f(y0 + 7)} 1 ${f(y0)} Z`} fill={shade(c, -0.14)} {...edge} />
              <path d={`M${f(L - 1)} ${f(y0 - 3)} C${f(L - 3)} ${f(top - 17)} ${f(R + 3)} ${f(top - 17)} ${f(R + 1)} ${f(y0 - 3)} Q50 ${f(y0)} ${f(L - 1)} ${f(y0 - 3)} Z`} fill={cl} {...edge} />
              <path d={`M${f(L - 1.4)} ${f(y0 - 7)} Q50 ${f(y0 - 4.4)} ${f(R + 1.4)} ${f(y0 - 7)} L${f(R + 1)} ${f(y0 - 3)} Q50 ${f(y0)} ${f(L - 1)} ${f(y0 - 3)} Z`} fill={band} stroke={INK} strokeOpacity="0.6" strokeWidth="0.3" />
            </>
          )}
          {/* intreccio della paglia */}
          {[-0.8, -0.5, -0.2, 0.2, 0.5, 0.8].map((k) => <path key={k} d={cone ? `M50 ${f(top - 16)} L${f(50 + k * 46)} ${f(y0 + 3 + (1 - Math.abs(k)) * 3)}` : `M${f(50 + k * 20)} ${f(y0 - 5)} Q${f(50 + k * 38)} ${f(y0)} ${f(50 + k * 46)} ${f(y0 + 3)}`} stroke={shade(c, -0.4)} strokeOpacity="0.55" strokeWidth="0.35" fill="none" />)}
          <path d={`M10 ${f(y0 + 3.4)} C30 ${f(y0 + 8)} 70 ${f(y0 + 8)} 90 ${f(y0 + 3.4)}`} stroke="#000" strokeOpacity="0.3" strokeWidth="2" fill="none" />
        </g>
      );
    }
    case "basco":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M${f(L - 5)} ${f(y0)} C${f(L - 11)} ${f(top - 8)} 38 ${f(top - 14)} 56 ${f(top - 13)} C${f(R + 9)} ${f(top - 12)} ${f(R + 13)} ${f(y0 - 7)} ${f(R + 4)} ${f(y0 - 1)} Q50 ${f(y0 - 5)} ${f(L - 5)} ${f(y0)} Z`} fill={cl} {...edge} />
          <path d={`M${f(L - 4)} ${f(y0 - 0.4)} Q50 ${f(y0 - 5.4)} ${f(R + 3.6)} ${f(y0 - 1.4)} L${f(R + 3)} ${f(y0 + 1.6)} Q50 ${f(y0 - 2.4)} ${f(L - 3.6)} ${f(y0 + 2.4)} Z`} fill={dark} stroke={INK} strokeOpacity="0.7" strokeWidth="0.35" />
          <path d={`M54 ${f(top - 13)} q1 -4 3 -5`} stroke={INK} strokeWidth="1.2" fill="none" strokeLinecap="round" />
          <path d={`M${f(L)} ${f(top - 2)} Q40 ${f(top - 11)} 54 ${f(top - 11)}`} stroke="#fff" strokeOpacity="0.26" strokeWidth="0.7" fill="none" strokeLinecap="round" />
        </g>
      );
    case "cowboy":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M${f(L + 2)} ${f(y0 - 3)} C${f(L + 1)} ${f(top - 13)} 44 ${f(top - 21)} 50 ${f(top - 14)} C56 ${f(top - 21)} ${f(R - 1)} ${f(top - 13)} ${f(R - 2)} ${f(y0 - 3)} Z`} fill={cl} {...edge} />
          <path d={`M50 ${f(top - 14)} L50 ${f(top - 5)}`} stroke={shade(c, -0.45)} strokeWidth="0.5" />
          <path d={`M${f(L + 1.6)} ${f(y0 - 8)} L${f(R - 1.6)} ${f(y0 - 8)} L${f(R - 2)} ${f(y0 - 3.6)} L${f(L + 2)} ${f(y0 - 3.6)} Z`} fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.3" />
          <path d={`M1 ${f(y0 - 8)} C9 ${f(y0 + 6)} 34 ${f(y0 + 3)} 50 ${f(y0 + 3)} C66 ${f(y0 + 3)} 91 ${f(y0 + 6)} 99 ${f(y0 - 8)} C92 ${f(y0 - 3)} 70 ${f(y0 - 4.6)} 50 ${f(y0 - 4.6)} C30 ${f(y0 - 4.6)} 8 ${f(y0 - 3)} 1 ${f(y0 - 8)} Z`} fill={shade(c, -0.16)} {...edge} />
          <path d={`M14 ${f(y0 + 3)} C30 ${f(y0 + 5.6)} 70 ${f(y0 + 5.6)} 86 ${f(y0 + 3)}`} stroke="#000" strokeOpacity="0.3" strokeWidth="1.8" fill="none" />
        </g>
      );
    case "vichingo":
      return (
        <g>
          <Defs uid={uid} c={c} />
          {[1, -1].map((k) => (
            <g key={k} transform={k < 0 ? "translate(100 0) scale(-1 1)" : undefined}>
              <path d={`M${f(L - 1)} ${f(y0 - 6)} C${f(L - 15)} ${f(y0 - 8)} ${f(L - 19)} ${f(top - 16)} ${f(L - 9)} ${f(top - 26)} C${f(L - 12)} ${f(top - 13)} ${f(L - 8)} ${f(y0 - 13)} ${f(L)} ${f(y0 - 13)} Z`} fill={BONE} stroke={INK} strokeWidth="0.5" strokeLinejoin="round" />
              <path d={`M${f(L - 6)} ${f(y0 - 9)} l-2 -3 M${f(L - 11)} ${f(y0 - 13)} l-2.4 -2`} stroke="#9a8c6c" strokeWidth="0.45" />
            </g>
          ))}
          <path d={`M${f(L - 3.4)} ${f(y0 + 4)} C${f(L - 6)} ${f(top - 19)} ${f(R + 6)} ${f(top - 19)} ${f(R + 3.4)} ${f(y0 + 4)} Z`} fill={`url(#${uid}hms)`} {...edge} />
          <path d={`M50 ${f(top - 6)} L50 ${f(y0 + 2)}`} stroke="#3a4148" strokeWidth="1.5" />
          <path d={`M${f(L - 3.6)} ${f(y0 - 1)} Q50 ${f(y0 - 5)} ${f(R + 3.6)} ${f(y0 - 1)} L${f(R + 3.4)} ${f(y0 + 4)} Q50 ${f(y0)} ${f(L - 3.4)} ${f(y0 + 4)} Z`} fill="#6b757e" stroke={INK} strokeOpacity="0.8" strokeWidth="0.4" />
          {[-0.8, -0.4, 0, 0.4, 0.8].map((k) => <circle key={k} cx={f(50 + k * (rx + 2))} cy={f(y0 + 1.4 - (1 - k * k) * 3)} r="0.8" fill="#e8ecef" stroke={INK} strokeWidth="0.2" />)}
          <path d={`M48.2 ${f(y0 + 0.6)} L49 ${f(y0 + 12)} L51 ${f(y0 + 12)} L51.8 ${f(y0 + 0.6)} Z`} fill="#8f99a2" stroke={INK} strokeOpacity="0.8" strokeWidth="0.35" />
          <path d={`M${f(L + 1)} ${f(top + 2)} Q${f(L + 6)} ${f(top - 8)} 46 ${f(top - 8)}`} stroke="#fff" strokeOpacity="0.5" strokeWidth="0.7" fill="none" strokeLinecap="round" />
        </g>
      );
    case "turbante":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M${f(L - 5)} ${f(y0 + 1)} C${f(L - 10)} ${f(top - 10)} 38 ${f(top - 19)} 50 ${f(top - 18)} C62 ${f(top - 19)} ${f(R + 10)} ${f(top - 10)} ${f(R + 5)} ${f(y0 + 1)} Q50 ${f(y0 - 7)} ${f(L - 5)} ${f(y0 + 1)} Z`} fill={cl} {...edge} />
          {[0.25, 0.5, 0.75].map((k) => <path key={k} d={`M${f(L - 5 + k * 3)} ${f(y0 - 2 - k * (ry * 0.5 + 4))} Q50 ${f(y0 - 10 - k * (ry * 0.5 + 6))} ${f(R + 5 - k * 6)} ${f(y0 - 6 - k * (ry * 0.5 + 6))}`} stroke={shade(c, -0.4)} strokeWidth="0.45" fill="none" />)}
          {[0.25, 0.5, 0.75].map((k) => <path key={k} d={`M${f(L - 4 + k * 3)} ${f(y0 - 3.2 - k * (ry * 0.5 + 4))} Q50 ${f(y0 - 11.2 - k * (ry * 0.5 + 6))} ${f(R + 2 - k * 6)} ${f(y0 - 7.6 - k * (ry * 0.5 + 6))}`} stroke="#fff" strokeOpacity="0.2" strokeWidth="0.4" fill="none" />)}
          <path d={`M50 ${f(y0 - 4)} C47 ${f(y0 - 14)} 52 ${f(top - 22)} 56 ${f(top - 28)} C56 ${f(top - 18)} 54 ${f(y0 - 12)} 52 ${f(y0 - 4)} Z`} fill="#f4efe2" stroke={INK} strokeOpacity="0.6" strokeWidth="0.3" />
          <circle cx="50" cy={f(y0 - 5)} r="2.6" fill="#d9b45a" stroke={INK} strokeWidth="0.35" />
          <circle cx="50" cy={f(y0 - 5)} r="1.4" fill="#c4473d" />
        </g>
      );
    case "colbacco":
      return (
        <g>
          <Defs uid={uid} c={c} />
          {[1, -1].map((k) => <path key={k} d={`M${f(50 - k * (rx + 5))} ${f(y0 - 2)} L${f(50 - k * (rx + 6))} ${f(fy + 8)} Q${f(50 - k * (rx + 2))} ${f(fy + 11)} ${f(50 - k * (rx - 1))} ${f(fy + 6)} L${f(50 - k * (rx - 1))} ${f(y0)} Z`} fill={dark} {...edge} />)}
          <path d={`M${f(L - 6)} ${f(y0 + 2)} C${f(L - 8)} ${f(top - 7)} ${f(L + 2)} ${f(top - 14)} 50 ${f(top - 14)} C${f(R - 2)} ${f(top - 14)} ${f(R + 8)} ${f(top - 7)} ${f(R + 6)} ${f(y0 + 2)} Q50 ${f(y0 - 3)} ${f(L - 6)} ${f(y0 + 2)} Z`} fill={cl} {...edge} />
          {/* pelo: ciuffetti corti su tutta la calotta */}
          {Array.from({ length: 34 }, (_, i) => {
            const u = ((i * 37) % 34) / 33;
            const v = ((i * 13) % 7) / 6;
            const x = L - 4 + u * (rx * 2 + 8);
            const y = y0 - 1 - v * (ry * 0.5 + 9) - Math.sin(u * Math.PI) * 4;
            return <path key={i} d={`M${f(x)} ${f(y)} l${f(0.8 - u * 1.6)} -2.2`} stroke={i % 2 ? shade(c, 0.4) : shade(c, -0.45)} strokeOpacity="0.7" strokeWidth="0.4" strokeLinecap="round" />;
          })}
          <path d={`M${f(L - 6)} ${f(y0 + 2)} Q50 ${f(y0 - 3)} ${f(R + 6)} ${f(y0 + 2)}`} stroke="#000" strokeOpacity="0.28" strokeWidth="1.6" fill="none" />
        </g>
      );
    case "bombetta":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d={`M${f(L - 1.6)} ${f(y0 - 2)} C${f(L - 4)} ${f(top - 21)} ${f(R + 4)} ${f(top - 21)} ${f(R + 1.6)} ${f(y0 - 2)} Q50 ${f(y0 + 1)} ${f(L - 1.6)} ${f(y0 - 2)} Z`} fill={cl} {...edge} />
          <path d={`M${f(L - 2)} ${f(y0 - 6.6)} Q50 ${f(y0 - 4)} ${f(R + 2)} ${f(y0 - 6.6)} L${f(R + 1.6)} ${f(y0 - 2)} Q50 ${f(y0 + 1)} ${f(L - 1.6)} ${f(y0 - 2)} Z`} fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.3" />
          <path d={`M${f(L - 8)} ${f(y0 - 3)} C${f(L - 9)} ${f(y0 + 3)} 30 ${f(y0 + 3.4)} 50 ${f(y0 + 3.4)} C70 ${f(y0 + 3.4)} ${f(R + 9)} ${f(y0 + 3)} ${f(R + 8)} ${f(y0 - 3)} C${f(R + 4)} ${f(y0)} 70 ${f(y0 - 0.4)} 50 ${f(y0 - 0.4)} C30 ${f(y0 - 0.4)} ${f(L - 4)} ${f(y0)} ${f(L - 8)} ${f(y0 - 3)} Z`} fill={dark} {...edge} />
          <path d={`M${f(L + 3)} ${f(top - 3)} Q${f(L + 6)} ${f(top - 13)} 46 ${f(top - 13)}`} stroke="#fff" strokeOpacity="0.3" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        </g>
      );
    default:
      return null;
  }
}

export function SideHatMore({ look, uid }: { look: AvatarLook; uid: string }): ReactNode {
  if (!isMoreHat(look.hat)) return null;
  const c = look.hatColor;
  const cl = `url(#${uid}hmx)`;
  const dark = shade(c, -0.3);
  const band = look.trim || "#c9a24a";
  switch (look.hat) {
    case "mago":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M110 77 C130 69 170 66 194 71 C180 78 138 83 110 77 Z" fill={dark} {...edge} />
          <path d="M131 76 C133 56 136 30 124 8 C146 22 166 46 172 70 C160 70 146 72 131 76 Z" fill={cl} {...edge} />
          <path d="M131 76 C146 72 160 70 172 70 L171.4 65.4 C160 65.6 146 67.4 131.8 71.4 Z" fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.4" />
          <path d="M136 62 C138 44 138 28 130 14" stroke="#fff" strokeOpacity="0.24" strokeWidth="0.8" fill="none" strokeLinecap="round" />
          {[[146, 46, 1.6], [152, 60, 1.2], [140, 30, 1.1]].map(([x, y, s], i) => <path key={i} d={`M${x} ${f(y - 2.6 * s)} l${f(0.7 * s)} ${f(1.9 * s)} l${f(1.9 * s)} ${f(0.7 * s)} l${f(-1.9 * s)} ${f(0.7 * s)} l${f(-0.7 * s)} ${f(1.9 * s)} l${f(-0.7 * s)} ${f(-1.9 * s)} l${f(-1.9 * s)} ${f(-0.7 * s)} l${f(1.9 * s)} ${f(-0.7 * s)} Z`} fill="#ffe680" opacity="0.9" />)}
        </g>
      );
    case "tricorno":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M133 74 C132 58 142 51 152 51 C164 52 170 62 170 71 Z" fill={dark} {...edge} />
          <path d="M116 72 C126 60 140 64 152 66 C166 62 182 60 196 72 C184 74 168 78 152 78 C140 79 124 80 116 72 Z" fill={cl} {...edge} />
          <path d="M117 72.4 C126 78.6 140 78 152 77 C168 77 184 73 195 71.6" stroke="#d9b45a" strokeWidth="1.1" fill="none" />
          <path d="M122 70 C130 63 140 65 150 67" stroke="#fff" strokeOpacity="0.22" strokeWidth="0.7" fill="none" strokeLinecap="round" />
        </g>
      );
    case "cilindro":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M119 77 C136 72 166 69 185 71 C172 77 138 81 119 77 Z" fill={dark} {...edge} />
          <path d="M133 75 L130.6 43 Q150 38 169 41 L171 71 C158 71 146 72 133 75 Z" fill={cl} {...edge} />
          <path d="M133 75 C146 72 158 71 171 71 L170.8 66 C158 66 146 67 132.6 70 Z" fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.4" />
          <path d="M136 66 L134.4 46" stroke="#fff" strokeOpacity="0.3" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      );
    case "paglia":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M106 77 C128 68 172 65 200 71 C182 80 130 85 106 77 Z" fill={shade(c, -0.14)} {...edge} />
          <path d="M134 74 C134 62 142 56 152 56 C162 56 170 62 170 70 C158 70 146 71 134 74 Z" fill={cl} {...edge} />
          <path d="M134 74 C146 71 158 70 170 70 L170 66 C158 66 146 67 134 70 Z" fill={band} stroke={INK} strokeOpacity="0.6" strokeWidth="0.35" />
          {[112, 124, 180, 192].map((x) => <path key={x} d={`M${x} ${x < 150 ? 77 : 72} q6 -3 12 -3`} stroke={shade(c, -0.4)} strokeOpacity="0.55" strokeWidth="0.4" fill="none" />)}
          <path d="M112 79.4 C134 84 176 82 196 74" stroke="#000" strokeOpacity="0.3" strokeWidth="1" fill="none" />
        </g>
      );
    case "conico":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M104 80 L150 45 L200 73 C178 81 130 86 104 80 Z" fill={cl} {...edge} />
          {[116, 132, 150, 168, 186].map((x) => <path key={x} d={`M150 46 L${x} ${f(81 - (x - 104) * 0.07)}`} stroke={shade(c, -0.4)} strokeOpacity="0.55" strokeWidth="0.4" />)}
          <path d="M110 82 C134 87 176 84 196 76" stroke="#000" strokeOpacity="0.3" strokeWidth="1" fill="none" />
        </g>
      );
    case "basco":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M122 76 C119 60 136 52 154 53 C170 54 178 62 174 72 C160 70 146 72 130 79 Z" fill={cl} {...edge} />
          <path d="M130 79 C146 72 160 70 174 72 L173 75 C160 73.4 146 75.4 131 82 Z" fill={dark} stroke={INK} strokeOpacity="0.7" strokeWidth="0.4" />
          <path d="M150 53 q0 -4 3 -6" stroke={INK} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <path d="M127 68 Q136 56 152 55" stroke="#fff" strokeOpacity="0.26" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        </g>
      );
    case "cowboy":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M134 74 C132 58 140 50 148 53 C154 49 168 56 170 70 C158 70 146 71 134 74 Z" fill={cl} {...edge} />
          <path d="M134 74 C146 71 158 70 170 70 L169.6 65.6 C158 65.6 146 66.6 133.6 69.6 Z" fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.35" />
          <path d="M108 68 C122 80 150 79 164 76 C178 73 192 76 198 66 C188 70 174 69 160 71 C144 73 124 74 108 68 Z" fill={shade(c, -0.16)} {...edge} />
          <path d="M116 76 C136 82 168 80 190 73" stroke="#000" strokeOpacity="0.3" strokeWidth="1" fill="none" />
        </g>
      );
    case "vichingo":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M158 62 C154 50 158 36 168 30 C164 40 164 52 165 62 Z" fill={shade(BONE, -0.25)} stroke={INK} strokeWidth="0.5" strokeLinejoin="round" />
          <path d="M129 83 C127 62 140 52 152 52 C165 53 173 62 173 77 C160 76 146 78 129 83 Z" fill={`url(#${uid}hms)`} {...edge} />
          <path d="M129 83 C146 78 160 76 173 77 L173 72.4 C160 71.4 146 73.4 128.6 78.4 Z" fill="#6b757e" stroke={INK} strokeOpacity="0.8" strokeWidth="0.4" />
          {[134, 143, 152, 161, 169].map((x, i) => <circle key={x} cx={x} cy={f(79 - i * 1.4 + (i > 2 ? 1 : 0))} r="0.9" fill="#e8ecef" stroke={INK} strokeWidth="0.2" />)}
          <path d="M171.4 74 L175 86 L172 86 L170 76 Z" fill="#8f99a2" stroke={INK} strokeOpacity="0.8" strokeWidth="0.35" />
          <path d="M146 64 C142 50 146 34 158 27 C153 38 153 52 155 64 Z" fill={BONE} stroke={INK} strokeWidth="0.5" strokeLinejoin="round" />
          <path d="M147 56 l4 -1 M147.6 48 l4 -1.4" stroke="#9a8c6c" strokeWidth="0.45" />
          <path d="M134 68 Q140 56 150 54" stroke="#fff" strokeOpacity="0.5" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        </g>
      );
    case "turbante":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M130 80 q-9 4 -11 16 l4 1 q2 -9 9 -13 Z" fill={dark} stroke={INK} strokeOpacity="0.7" strokeWidth="0.4" />
          <path d="M126 81 C122 60 138 47 153 48 C168 49 177 62 173 76 C160 72 146 73 126 81 Z" fill={cl} {...edge} />
          {["M128 74 C140 62 158 58 173 66", "M127 66 C138 54 156 51 171 58", "M132 58 C142 50 156 49 166 53"].map((d) => <path key={d} d={d} stroke={shade(c, -0.4)} strokeWidth="0.5" fill="none" />)}
          <path d="M168 68 C166 58 170 48 176 42 C176 52 174 60 171 68 Z" fill="#f4efe2" stroke={INK} strokeOpacity="0.6" strokeWidth="0.3" />
          <circle cx="169.6" cy="68" r="2.6" fill="#d9b45a" stroke={INK} strokeWidth="0.35" />
          <circle cx="169.6" cy="68" r="1.4" fill="#c4473d" />
        </g>
      );
    case "colbacco":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M128 78 L125 96 Q131 99 136 94 L138 76 Z" fill={dark} {...edge} />
          <path d="M126 81 C123 62 138 51 152 51 C167 51 175 62 174 75 C160 72 146 74 126 81 Z" fill={cl} {...edge} />
          {Array.from({ length: 30 }, (_, i) => {
            const u = ((i * 37) % 30) / 29;
            const v = ((i * 13) % 6) / 5;
            const x = 128 + u * 44;
            const y = 78 - u * 5 - v * 20 * Math.sin(Math.max(0.15, u) * Math.PI * 0.9);
            return <path key={i} d={`M${f(x)} ${f(y)} l-0.8 -2.4`} stroke={i % 2 ? shade(c, 0.4) : shade(c, -0.45)} strokeOpacity="0.7" strokeWidth="0.45" strokeLinecap="round" />;
          })}
        </g>
      );
    case "bombetta":
      return (
        <g>
          <Defs uid={uid} c={c} />
          <path d="M133 75 C132 58 142 50 152 50 C163 51 170 60 170 70 C158 70 146 72 133 75 Z" fill={cl} {...edge} />
          <path d="M133 75 C146 72 158 70 170 70 L170 65.6 C158 65.8 146 67.6 132.8 70.6 Z" fill={band} stroke={INK} strokeOpacity="0.7" strokeWidth="0.35" />
          <path d="M121 76 C136 73 166 70 183 71 C186 73 184 75 181 75 C166 74.4 138 78 124 80.4 C120 80.6 119.6 78 121 76 Z" fill={dark} {...edge} />
          <path d="M136 64 Q141 53 151 52" stroke="#fff" strokeOpacity="0.3" strokeWidth="0.9" fill="none" strokeLinecap="round" />
        </g>
      );
    default:
      return null;
  }
}
