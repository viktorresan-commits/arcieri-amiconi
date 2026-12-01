/**
 * Le storie verticali da condividere (1080 × 1920): «Il mio mese» e «Il mio anno».
 * Stesso fondo, stesso bersaglio con le frecce, stessi riquadri dei numeri; la stessa immagine si vede
 * nell'app e si condivide.
 */
import { isNativeApp, saveFile } from "@/lib/arcieri/native";

export const W = 1080;
export const H = 1920;

export type StoryDot = { x: number; y: number };
export type StoryBox = { v: string; l: string; c: string };

export const num = (v: number, d = 0) => v.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });

export function cssVar(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

const fonts = () => ({
  disp: cssVar("--font-disp", "'Barlow Condensed', 'Arial Narrow', Impact, sans-serif"),
  app: cssVar("--font-app", "Outfit, 'Segoe UI', sans-serif"),
});

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** fondo verde notte con l'alone dietro il bersaglio, la riga in alto, il titolo grande e il nome */
export function drawBackdrop(ctx: CanvasRenderingContext2D, kicker: string, title: string, name: string) {
  const { disp, app } = fonts();
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#10201a");
  bg.addColorStop(1, "#060a08");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 760, 40, W / 2, 760, 620);
  glow.addColorStop(0, "rgba(61,143,95,0.55)");
  glow.addColorStop(1, "rgba(61,143,95,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#7cf0a8";
  ctx.font = `700 34px ${app}`;
  ctx.fillText(kicker, 80, 150);
  ctx.fillStyle = "#f3f0e8";
  // il titolo riempie la riga ma non esce mai dal bordo (SETTEMBRE è il più lungo)
  let size = 190;
  ctx.font = `700 ${size}px ${disp}`;
  while (size > 90 && ctx.measureText(title).width > W - 152) {
    size -= 6;
    ctx.font = `700 ${size}px ${disp}`;
  }
  ctx.fillText(title, 72, 330);
  ctx.fillStyle = "rgba(243,240,232,0.7)";
  ctx.font = `500 40px ${app}`;
  ctx.fillText(name, 80, 395);
}

/** bersaglio a dieci anelli con le frecce (coordinate della faccia, raggio 1 = bordo) */
export function drawTarget(ctx: CanvasRenderingContext2D, dots: StoryDot[]) {
  const cx = W / 2;
  const cy = 760;
  const R = 300;
  const rings = ["#f4f1e8", "#f4f1e8", "#1b1b1b", "#1b1b1b", "#3d8fd6", "#3d8fd6", "#d84c3f", "#d84c3f", "#f2c94c", "#f2c94c"];
  rings.forEach((c, i) => {
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1 - i / 10), 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = i < 2 ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  for (const d of dots) {
    const x = cx + Math.max(-1.1, Math.min(1.1, d.x)) * R;
    const y = cy + Math.max(-1.1, Math.min(1.1, d.y)) * R;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fillStyle = "#0c1210";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

/** quattro riquadri, due per riga */
export function drawBoxes(ctx: CanvasRenderingContext2D, boxes: StoryBox[]) {
  const { disp, app } = fonts();
  boxes.slice(0, 4).forEach((b, i) => {
    const x = 80 + (i % 2) * 470;
    const y = 1130 + Math.floor(i / 2) * 250;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, 450, 220, 36);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.c;
    ctx.font = `700 110px ${disp}`;
    ctx.fillText(b.v, x + 36, y + 130);
    ctx.fillStyle = "rgba(243,240,232,0.65)";
    ctx.font = `500 32px ${app}`;
    ctx.fillText(b.l, x + 38, y + 184);
  });
}

/** le frasi sotto i riquadri (al massimo `max`), la compagnia e l'indirizzo dell'app */
export function drawFooter(ctx: CanvasRenderingContext2D, lines: string[], company: string, site: string, max = 2) {
  const { app } = fonts();
  ctx.fillStyle = "#f3f0e8";
  ctx.font = `500 40px ${app}`;
  const shown = lines.slice(0, max);
  // con tre frasi si parte un po' più in alto, senza toccare i riquadri (finiscono a 1600)
  const top = shown.length > 2 ? 1660 : 1690;
  shown.forEach((t, i) => ctx.fillText(t, 80, top + i * 56));

  ctx.fillStyle = "rgba(243,240,232,0.55)";
  ctx.font = `500 30px ${app}`;
  ctx.fillText(company || "Arcieri Amiconi", 80, 1850);
  ctx.textAlign = "right";
  ctx.fillStyle = "#7cf0a8";
  ctx.fillText(site.replace(/^https:\/\//, ""), W - 80, 1850);
  ctx.textAlign = "left";
}

export type MonthStoryData = {
  monthName: string;
  name: string;
  company: string;
  sessions: number;
  days: number;
  arrows: number;
  avg: number | null;
  avgDelta: number | null;
  best: { points: number; max: number } | null;
  spreadChange: number | null;
  rank: { pos: number; of: number } | null;
  dots: StoryDot[];
};

/** «Il mio mese» */
export function drawMonthStory(ctx: CanvasRenderingContext2D, s: MonthStoryData, site: string) {
  drawBackdrop(ctx, "ARCIERI AMICONI · IL MIO MESE", s.monthName.toUpperCase(), s.name);
  drawTarget(ctx, s.dots);
  drawBoxes(ctx, [
    { v: num(s.arrows), l: "frecce tirate", c: "#f3f0e8" },
    { v: num(s.sessions), l: s.sessions === 1 ? "allenamento" : "allenamenti", c: "#f3f0e8" },
    { v: s.avg != null ? num(s.avg, 2) : "—", l: s.avgDelta != null ? `media in decimi · ${s.avgDelta >= 0 ? "+" : "−"}${num(Math.abs(s.avgDelta), 2)}` : "media in decimi", c: "#7cf0a8" },
    { v: s.best ? `${s.best.points}` : "—", l: s.best ? `miglior volée su ${s.best.max}` : "miglior volée", c: "#e0b23a" },
  ]);
  const lines: string[] = [];
  if (s.spreadChange != null && s.spreadChange !== 0) lines.push(s.spreadChange > 0 ? `Gruppo più stretto del ${s.spreadChange}% rispetto al mese prima.` : `Gruppo più largo del ${Math.abs(s.spreadChange)}% rispetto al mese prima.`);
  if (s.rank && s.rank.of > 1) lines.push(`${s.rank.pos}° su ${s.rank.of} per frecce nella compagnia.`);
  if (s.days) lines.push(`In campo ${s.days} ${s.days === 1 ? "giorno" : "giorni"} diversi.`);
  drawFooter(ctx, lines, s.company, site);
}

export type YearStoryData = {
  year: number;
  name: string;
  company: string;
  arrows: number;
  sessions: number;
  gare: { count: number; bestRank: number | null };
  avg: number | null;
  rise: { from: number; to: number } | null;
  busiest: string | null;
  prizes: number;
  longestWeeks: number;
  rank: { pos: number; of: number } | null;
  dots: StoryDot[];
};

/** le frasi dell'anno, nell'ordine in cui contano */
export function yearLines(s: YearStoryData): string[] {
  const lines: string[] = [];
  if (s.busiest) lines.push(`Il mese con più frecce: ${s.busiest}.`);
  if (s.longestWeeks >= 2) lines.push(`Serie più lunga: ${s.longestWeeks} settimane di fila.`);
  if (s.rank && s.rank.of > 1) lines.push(`${s.rank.pos}° su ${s.rank.of} per frecce nella compagnia.`);
  if (s.prizes > 0) lines.push(s.prizes === 1 ? "Un premio vinto nell'anno." : `${s.prizes} premi vinti nell'anno.`);
  return lines;
}

/** «Il mio anno» */
export function drawYearStory(ctx: CanvasRenderingContext2D, s: YearStoryData, site: string) {
  drawBackdrop(ctx, "ARCIERI AMICONI · IL MIO ANNO", String(s.year), s.name);
  drawTarget(ctx, s.dots);
  const rise = s.rise ? s.rise.to - s.rise.from : null;
  drawBoxes(ctx, [
    { v: num(s.arrows), l: "frecce tirate", c: "#f3f0e8" },
    { v: num(s.sessions), l: s.sessions === 1 ? "allenamento" : "allenamenti", c: "#f3f0e8" },
    { v: s.avg != null ? num(s.avg, 2) : "—", l: rise != null && Math.abs(rise) >= 0.005 ? `media in decimi · ${rise > 0 ? "+" : "−"}${num(Math.abs(rise), 2)}` : "media in decimi", c: "#7cf0a8" },
    { v: num(s.gare.count), l: s.gare.bestRank != null ? `${s.gare.count === 1 ? "gara" : "gare"} · miglior posto ${s.gare.bestRank}°` : s.gare.count === 1 ? "gara" : "gare", c: "#e0b23a" },
  ]);
  drawFooter(ctx, yearLines(s), s.company, site, 3);
}

/** condivide l'immagine (o la salva): restituisce il messaggio da mostrare, "" se non serve */
export async function shareCanvas(canvas: HTMLCanvasElement, fileName: string, text: string): Promise<string> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("Immagine non creata.");
  const file = new File([blob], fileName, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (!isNativeApp() && nav.canShare?.({ files: [file] }) && nav.share) {
    await nav.share({ files: [file], text });
    return "";
  }
  await saveFile(blob, fileName);
  return isNativeApp() ? "" : "Immagine scaricata: la trovi nei download, pronta da pubblicare.";
}
