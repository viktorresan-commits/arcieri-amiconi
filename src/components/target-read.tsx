import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Glyph, IconLabel, StatusMark } from "./icons";
import { scoreAtRadius, type Face } from "@/lib/arcieri/scoring";
import {
  RECT_SIZE,
  calibEllipse,
  calibFromTaps,
  ellipseCalib,
  estimateDistance,
  faceToRect,
  groupOf,
  readPhoto,
  readVideoArrivals,
  rectToFace,
  rectify,
  toFace,
  toImage,
  type Calib,
  type Pix,
} from "@/lib/arcieri/target-vision";
import { MediaPick } from "@/components/media-pick";
import { BADGE_DX, BADGE_DY, BADGE_R, tapTarget } from "@/lib/arcieri/hit-badge";
import { MODEL_THR, combineWithHeat } from "@/lib/arcieri/arrow-combine";
import { arrowHeat } from "@/lib/arcieri/arrow-model";

type Hit = { nx: number; ny: number; score: number; isX: boolean; miss: boolean; tag?: number | null; t?: number; kind?: string; tail?: { x: number; y: number } | null };
type Apply = (hits: { nx: number; ny: number; score: number; isX: boolean; miss: boolean; tag?: number | null }[]) => void;

const SIZES = [40, 60, 80, 122];

/**
 * Lettura del bersaglio da foto (anche dall'album) o da video a telefono fermo.
 * Due viste: la foto con gli anelli trovati sopra, e il bersaglio raddrizzato dove si correggono i punti.
 */
type Shape = { cx: number; cy: number; A: number; B: number; angle: number };

export function TargetRead({
  face,
  onApply,
  known = [],
  expected,
  volleyLabel,
  compact = false,
  onApplyBatch,
  tags,
  file,
}: {
  /** foto scelta da fuori (allenamento da foto): la leggo appena cambia e nascondo i pulsanti per sceglierla */
  file?: File | null;
  /** numeri delle frecce dell'attrezzatura, per dire quale freccia è ogni colpo */
  tags?: number[];
  /** più foto insieme: una volée per foto, salvate in un colpo solo */
  onApplyBatch?: (volleys: { nx: number; ny: number; score: number; isX: boolean; miss: boolean; tag?: number | null }[][]) => void;
  face: Face;
  onApply: Apply;
  known?: { x: number; y: number }[];
  expected?: number;
  /** es. "volée 3": dove finiscono le frecce della foto */
  volleyLabel?: string;
  /** senza titolo e spiegazione (quando la scheda intorno li dà già) */
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"foto" | "video">("foto");
  const [url, setUrl] = useState("");
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [calib, setCalib] = useState<Calib | null>(null);
  const [pix, setPix] = useState<Pix | null>(null);
  const [rect, setRect] = useState<Pix | null>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [facePx, setFacePx] = useState(0);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<"foto" | "dritta">("foto");
  const [taps, setTaps] = useState<{ x: number; y: number }[] | null>(null);
  const [note, setNote] = useState("");
  const [applied, setApplied] = useState(false);
  // coda di foto scelte insieme: una volée ciascuna, nell'ordine in cui sono state scattate
  const [queue, setQueue] = useState<File[]>([]);
  const [batch, setBatch] = useState<{ at: number; total: number } | null>(null);
  const manyRef = useRef<HTMLInputElement>(null);
  const [busyBatch, setBusyBatch] = useState(false);
  const [ignoreKnown, setIgnoreKnown] = useState(false);
  const [faceCm, setFaceCm] = useState(40);
  const [progress, setProgress] = useState<number | null>(null);
  const cancel = useRef(false);
  const readJob = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const photoCanvas = useRef<HTMLCanvasElement>(null);
  const rectCanvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ index: number; moved: boolean; x: number; y: number; del?: boolean } | null>(null);
  const [showFace, setShowFace] = useState(true);
  /** calibrazione a tocchi: 4 punti sul bordo, oppure centro + bordo */
  const [tapKind, setTapKind] = useState<4 | 2>(4);
  const [adjust, setAdjust] = useState<Shape | null>(null);
  const adjustBase = useRef<Shape | null>(null);
  const moveFace = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [loupe, setLoupe] = useState<{ u: number; v: number } | null>(null);
  // due dita sulla foto: sposto, ingrandisco e ruoto il padiglione di riferimento
  const pointers = useRef(new Map<number, { u: number; v: number }>());
  const pinch = useRef<{ d0: number; a0: number; mu: number; mv: number; base: { cx: number; cy: number; A: number; B: number; angle: number } } | null>(null);
  // dito fermo su una freccia: cambio il suo numero
  const press = useRef<number | null>(null);
  const [renumber, setRenumber] = useState<number | null>(null);
  // l'ultima freccia tolta con la ×, per rimetterla se il dito ha sbagliato
  const [removed, setRemoved] = useState<{ hit: Hit; index: number } | null>(null);
  const loupeCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("aa-face-cm"));
      if (saved >= 5 && saved <= 250) setFaceCm(saved);
    } catch {
      /* niente */
    }
  }, []);

  function pickSize(cm: number) {
    setFaceCm(cm);
    try {
      localStorage.setItem("aa-face-cm", String(cm));
    } catch {
      /* niente */
    }
  }

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const external = file !== undefined;
  useEffect(() => {
    if (!file) return;
    setQueue([]);
    setBatch(null);
    setRenumber(null);
    onPhoto(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const scored = (nx: number, ny: number): Hit => {
    const s = scoreAtRadius(face, Math.max(0, Math.hypot(nx, ny) - 0.012));
    return { nx, ny, score: s.score, isX: s.isX, miss: s.miss };
  };

  async function checkWithModel(img: HTMLImageElement, c: Calib, p: Pix, base: Hit[]): Promise<Hit[] | null> {
    try {
      const heat = await arrowHeat(img, img.naturalWidth, img.naturalHeight, c, p.w, p.h);
      if (!heat) return null;
      const merged = combineWithHeat(
        base.map((h) => ({ nx: h.nx, ny: h.ny, kind: h.kind === "asta" ? ("asta" as const) : ("foro" as const), h })),
        heat.at,
        heat.peaks(MODEL_THR.add),
        MODEL_THR,
      );
      return merged.map((m) => ("h" in m ? m.h : { ...scored(m.nx, m.ny), kind: "asta", tail: null }));
    } catch {
      return null;
    }
  }

  function runPhoto(img: HTMLImageElement, forced?: Calib | null) {
    // si leggono tutte le frecce della foto, non un numero fisso: se sono più di quante ne mancano alla
    // volée, le altre vanno nella volée dopo
    const res = readPhoto(img, img.naturalWidth, img.naturalHeight, face, { calib: forced ?? null, known: ignoreKnown ? known : [], max: 12 });
    setCalib(res.calib);
    setPix(res.pix);
    setRect(res.rect);
    setFacePx(res.facePx);
    setDims({ w: img.naturalWidth, h: img.naturalHeight });
    setRemoved(null);
    const base: Hit[] = res.hits.map((h) => ({ nx: h.nx, ny: h.ny, score: h.score, isX: h.isX, miss: h.miss, kind: h.kind, tail: h.tailPx != null && res.calib && res.pix ? toFace(res.calib, (h.tailPx ?? 0) * res.pix.w, (h.tailPy ?? 0) * res.pix.h) : null }));
    setHits(base);
    setApplied(false);
    const job = ++readJob.current;
    if (res.found && res.calib && res.pix && face.id === "wa10") {
      // il riconoscitore addestrato controlla la lettura: toglie le aste che non vede e aggiunge le punte
      // sicure che mancano. Arriva dopo (si scarica la prima volta): se intanto hai toccato i punti, non cambia nulla
      void checkWithModel(img, res.calib, res.pix, base).then((out) => {
        if (!out || job !== readJob.current) return;
        setHits((prev) => (prev === base ? out : prev));
      });
    }
    if (!res.found) setNote(res.note);
    else {
      const where = forced ? "Padiglione sistemato a mano." : res.paper ? "Faccia di carta trovata." : "Faccia trovata dai colori.";
      const how = res.shafts ? ` ${res.shafts} aste seguite fino alla punta (i fori vecchi non contano).` : "";
      setNote(res.hits.length
        ? `${where}${how} ${res.hits.length} frecce stimate: controlla. Se il padiglione non combacia, «Regola il padiglione». Tocca la × per togliere una freccia, trascina un punto per spostarlo, tocca un punto vuoto per aggiungere.`
        : `${where} Frecce non abbastanza nette: tocca dove sono entrate (meglio sul bersaglio raddrizzato).`);
    }
  }

  function onMany(list: FileList | null) {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
    if (!files.length) return;
    files.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name));
    setQueue(files.slice(1));
    setBatch(files.length > 1 ? { at: 1, total: files.length } : null);
    onPhoto(files[0]);
  }

  function nextInQueue() {
    const [next, ...rest] = queue;
    if (!next) {
      setBatch(null);
      return false;
    }
    setQueue(rest);
    setBatch((b) => (b ? { ...b, at: b.at + 1 } : b));
    setRenumber(null);
    onPhoto(next);
    return true;
  }

  function currentHits() {
    return hits.map(({ nx, ny, score, isX, miss, tag }) => ({ nx, ny, score, isX, miss, tag: tag ?? null }));
  }

  function save() {
    onApply(currentHits());
    if (!nextInQueue()) setApplied(true);
  }

  /** Salva questa e tutte le foto rimaste senza fermarsi a controllarle. */
  async function saveAll() {
    if (!onApplyBatch) return;
    setBusyBatch(true);
    const volleys = [currentHits()];
    for (const file of queue) {
      const img = await loadImage(file).catch(() => null);
      if (!img) continue;
      const res = readPhoto(img, img.naturalWidth, img.naturalHeight, face, { calib: null, known: [], max: 12 });
      let list: Hit[] = res.hits.map((h) => ({ nx: h.nx, ny: h.ny, score: h.score, isX: h.isX, miss: h.miss, kind: h.kind }));
      if (res.found && res.calib && res.pix && face.id === "wa10") list = (await checkWithModel(img, res.calib, res.pix, list)) ?? list;
      volleys.push(list.map(({ nx, ny, score, isX, miss }) => ({ nx, ny, score, isX, miss, tag: null })));
    }
    onApplyBatch(volleys.filter((v) => v.length));
    setQueue([]);
    setBatch(null);
    setBusyBatch(false);
    setApplied(true);
    setNote(`${volleys.length} volée salvate: controllale nella lista delle frecce.`);
  }

  function onPhoto(file: File) {
    setMode("foto");
    setTaps(null);
    const local = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setUrl(local);
      runPhoto(img);
      setView("foto");
    };
    img.src = local;
  }

  async function onVideo(file: File) {
    setMode("video");
    setTaps(null);
    setImage(null);
    const local = URL.createObjectURL(file);
    setUrl(local);
    setHits([]);
    setNote("Leggo il video…");
    const video = videoRef.current;
    if (!video) return;
    video.src = local;
    await new Promise<void>((resolve) => {
      if (video.readyState >= 1) resolve();
      else video.addEventListener("loadedmetadata", () => resolve(), { once: true });
    });
    try {
      await video.play();
      video.pause();
    } catch {
      /* alcuni telefoni non vogliono: va bene lo stesso */
    }
    cancel.current = false;
    setProgress(0);
    const res = await readVideoArrivals(video, face, {
      cancelled: () => cancel.current,
      onProgress: (k) => setProgress(k),
    });
    setProgress(null);
    setCalib(res.calib);
    setPix(res.first);
    setDims({ w: video.videoWidth, h: video.videoHeight });
    if (res.calib && res.first) {
      setRect(rectify(res.first, res.calib));
    }
    setHits(res.arrivals.map((a) => ({ nx: a.hit.nx, ny: a.hit.ny, score: a.hit.score, isX: a.hit.isX, miss: a.hit.miss, t: a.t, kind: a.hit.kind })));
    setApplied(false);
    setView("dritta");
    if (!res.calib) setNote("Non trovo il bersaglio nel primo fotogramma. Inquadralo tutto, con la faccia ben visibile.");
    else setNote(res.arrivals.length ? `${res.arrivals.length} frecce arrivate, in ordine di tempo. Correggi pure sul bersaglio raddrizzato.` : "Nessuna freccia nuova trovata. Il telefono deve restare fermo per tutto il video.");
  }

  // --- disegno: foto con gli anelli trovati sopra ---
  useEffect(() => {
    const canvas = photoCanvas.current;
    if (!canvas || view !== "foto") return;
    const source: CanvasImageSource | null = image ?? (mode === "video" ? videoRef.current : null);
    if (!source || !dims.w) return;
    const W = 900;
    const H = Math.round((W * dims.h) / dims.w);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, W, H);
    const sx = pix ? W / pix.w : 1;
    const sy = pix ? H / pix.h : 1;
    const shown = adjust ? ellipseCalib(adjust.cx, adjust.cy, adjust.A, adjust.B, adjust.angle) : calib;
    if (shown && pix) {
      const ellipse = (r: number) => {
        for (let k = 0; k <= 72; k += 1) {
          const a = (k / 72) * Math.PI * 2;
          const p = toImage(shown, Math.cos(a) * r, Math.sin(a) * r);
          if (k) ctx.lineTo(p.x * sx, p.y * sy);
          else ctx.moveTo(p.x * sx, p.y * sy);
        }
        ctx.closePath();
      };
      if (showFace || adjust) {
        // padiglione trasparente sopra la foto, anello per anello
        for (const ring of face.rings) {
          ctx.beginPath();
          ellipse(ring.outer);
          if (ring.inner > 0.001) ellipse(ring.inner);
          ctx.globalAlpha = adjust ? 0.45 : 0.32;
          ctx.fillStyle = ring.fill;
          ctx.fill("evenodd");
          ctx.globalAlpha = 1;
        }
      }
      for (const ring of face.rings) {
        ctx.beginPath();
        ellipse(ring.outer);
        ctx.strokeStyle = adjust ? "rgba(255,255,255,0.9)" : "rgba(126,200,227,0.6)";
        ctx.lineWidth = adjust ? 2 : 1.5;
        ctx.stroke();
      }
      if (adjust) {
        const c = toImage(shown, 0, 0);
        ctx.strokeStyle = "#e6b325";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(c.x * sx - 18, c.y * sy);
        ctx.lineTo(c.x * sx + 18, c.y * sy);
        ctx.moveTo(c.x * sx, c.y * sy - 18);
        ctx.lineTo(c.x * sx, c.y * sy + 18);
        ctx.stroke();
      }
    }
    if (calib && pix && !adjust) {
      hits.forEach((hit, index) => {
        const p = toImage(calib, hit.nx, hit.ny);
        if (hit.tail) {
          const q = toImage(calib, hit.tail.x, hit.tail.y);
          ctx.beginPath();
          ctx.moveTo(p.x * sx, p.y * sy);
          ctx.lineTo(q.x * sx, q.y * sy);
          ctx.strokeStyle = "rgba(230,179,37,0.7)";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        mark(ctx, p.x * sx, p.y * sy, index, hit, 13, W / (canvas.clientWidth || 360), !taps);
      });
    }
    if (taps) {
      taps.forEach((t, i) => {
        ctx.beginPath();
        ctx.arc(t.x * sx, t.y * sy, 10, 0, Math.PI * 2);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 18px sans-serif";
        ctx.fillText(String(i + 1), t.x * sx + 12, t.y * sy - 8);
      });
    }
  }, [image, calib, pix, hits, view, taps, dims, face, mode, showFace, adjust]);

  // --- disegno: bersaglio raddrizzato ---
  const group = useMemo(() => groupOf(hits.filter((h) => !h.miss).map((h) => ({ x: h.nx, y: h.ny }))), [hits]);
  useEffect(() => {
    const canvas = rectCanvas.current;
    if (!canvas || view !== "dritta") return;
    const S = 720;
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const k = S / RECT_SIZE;
    ctx.fillStyle = "#0f1a14";
    ctx.fillRect(0, 0, S, S);
    if (rect) {
      const tmp = document.createElement("canvas");
      tmp.width = RECT_SIZE;
      tmp.height = RECT_SIZE;
      const tctx = tmp.getContext("2d");
      if (tctx) {
        const data = tctx.createImageData(RECT_SIZE, RECT_SIZE);
        data.data.set(rect.data);
        tctx.putImageData(data, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(tmp, 0, 0, S, S);
      }
    }
    const c = faceToRect(0, 0);
    for (const ring of face.rings) {
      const e = faceToRect(ring.outer, 0);
      ctx.beginPath();
      ctx.arc(c.i * k, c.j * k, (e.i - c.i) * k, 0, Math.PI * 2);
      ctx.strokeStyle = rect ? "rgba(126,200,227,0.5)" : ring.fill;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (group && group.n >= 3) {
      ctx.beginPath();
      group.hull.forEach((p, i) => {
        const q = faceToRect(p.x, p.y);
        if (i) ctx.lineTo(q.i * k, q.j * k);
        else ctx.moveTo(q.i * k, q.j * k);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(224,122,47,0.14)";
      ctx.fill();
      ctx.strokeStyle = "#e07a2f";
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      const g = faceToRect(group.cx, group.cy);
      ctx.strokeStyle = "#e07a2f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(g.i * k - 14, g.j * k);
      ctx.lineTo(g.i * k + 14, g.j * k);
      ctx.moveTo(g.i * k, g.j * k - 14);
      ctx.lineTo(g.i * k, g.j * k + 14);
      ctx.stroke();
    }
    hits.forEach((hit, index) => {
      const p = faceToRect(hit.nx, hit.ny);
      mark(ctx, p.i * k, p.j * k, index, hit, 14, canvas.width / (canvas.clientWidth || canvas.width), true);
    });
  }, [rect, hits, view, group, face]);

  // --- tocchi ---
  function pointOf(event: RPointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { u: (event.clientX - box.left) / box.width, v: (event.clientY - box.top) / box.height, box };
  }

  function faceAt(u: number, v: number) {
    if (view === "dritta") return rectToFace(u * (RECT_SIZE - 1), v * (RECT_SIZE - 1));
    if (!calib || !pix) return null;
    return toFace(calib, u * pix.w, v * pix.h);
  }

  function screenOf(hit: Hit, box: DOMRect) {
    if (view === "dritta") {
      const p = faceToRect(hit.nx, hit.ny);
      return { x: (p.i / (RECT_SIZE - 1)) * box.width, y: (p.j / (RECT_SIZE - 1)) * box.height };
    }
    if (!calib || !pix) return { x: -999, y: -999 };
    const p = toImage(calib, hit.nx, hit.ny);
    return { x: (p.x / pix.w) * box.width, y: (p.y / pix.h) * box.height };
  }

  function startPinch() {
    if (!pix || pointers.current.size < 2) return;
    const [a, b] = [...pointers.current.values()];
    let base = adjust;
    if (!base) {
      if (!calib || !image) return;
      base = calibEllipse(calib);
      adjustBase.current = base;
      setAdjust(base);
      setTaps(null);
      setNote("Due dita: sposti, ingrandisci e ruoti il padiglione. Un dito: lo trascini. Poi «Applica».");
    }
    const dx = (b.u - a.u) * pix.w;
    const dy = (b.v - a.v) * pix.h;
    pinch.current = { d0: Math.max(1, Math.hypot(dx, dy)), a0: Math.atan2(dy, dx), mu: ((a.u + b.u) / 2) * pix.w, mv: ((a.v + b.v) / 2) * pix.h, base };
    moveFace.current = null;
    drag.current = null;
    if (press.current) window.clearTimeout(press.current);
    setLoupe(null);
  }

  function down(event: RPointerEvent<HTMLCanvasElement>) {
    const { u, v, box } = pointOf(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { u, v });
    if (view === "foto" && pointers.current.size >= 2) {
      startPinch();
      return;
    }
    if (adjust && view === "foto" && pix) {
      moveFace.current = { x: u * pix.w, y: v * pix.h, cx: adjust.cx, cy: adjust.cy };
      return;
    }
    if (taps && view === "foto") {
      // il punto si mette quando alzi il dito: intanto la lente mostra dove sei
      setLoupe({ u, v });
      return;
    }
    const target = tapTarget(hits.map((hit) => screenOf(hit, box)), u * box.width, v * box.height);
    const index = target.index;
    drag.current = { index, moved: false, x: event.clientX, y: event.clientY, del: target.kind === "togli" };
    if (press.current) window.clearTimeout(press.current);
    if (index >= 0 && target.kind === "freccia") {
      press.current = window.setTimeout(() => {
        const d = drag.current;
        if (!d || d.moved || d.index !== index) return;
        drag.current = null;
        if (navigator.vibrate) navigator.vibrate(18);
        setRenumber(index);
      }, 520);
    }
  }

  function move(event: RPointerEvent<HTMLCanvasElement>) {
    const { u, v } = pointOf(event);
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, { u, v });
    const pz = pinch.current;
    if (pz && pix && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dx = (b.u - a.u) * pix.w;
      const dy = (b.v - a.v) * pix.h;
      const k = Math.max(0.2, Math.min(5, Math.hypot(dx, dy) / pz.d0));
      const mu = ((a.u + b.u) / 2) * pix.w;
      const mv = ((a.v + b.v) / 2) * pix.h;
      setAdjust({
        cx: pz.base.cx + (mu - pz.mu),
        cy: pz.base.cy + (mv - pz.mv),
        A: pz.base.A * k,
        B: pz.base.B * k,
        angle: pz.base.angle + (Math.atan2(dy, dx) - pz.a0),
      });
      return;
    }
    const mf = moveFace.current;
    if (mf && adjust && pix) {
      setAdjust({ ...adjust, cx: mf.cx + (u * pix.w - mf.x), cy: mf.cy + (v * pix.h - mf.y) });
      return;
    }
    if (taps && loupe) {
      setLoupe({ u, v });
      return;
    }
    const d = drag.current;
    if (!d || d.index < 0 || d.del) return;
    if (!d.moved && Math.hypot(event.clientX - d.x, event.clientY - d.y) < 6) return;
    d.moved = true;
    if (press.current) window.clearTimeout(press.current);
    if (view === "foto") setLoupe({ u, v });
    const f = faceAt(u, v);
    if (!f) return;
    setApplied(false);
    setHits((list) => list.map((hit, i) => (i === d.index ? { ...hit, ...scored(f.x, f.y), tail: null } : hit)));
  }

  function up(event: RPointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
    if (press.current) window.clearTimeout(press.current);
    if (pinch.current) {
      // finché resta un dito giù non è un tocco: il gesto a due dita finisce qui
      if (pointers.current.size === 0) pinch.current = null;
      drag.current = null;
      return;
    }
    setLoupe(null);
    if (moveFace.current) {
      moveFace.current = null;
      return;
    }
    if (taps && view === "foto" && pix) {
      const { u, v } = pointOf(event);
      const next = [...taps, { x: u * pix.w, y: v * pix.h }];
      if (tapKind === 2 && next.length === 2) {
        const r = Math.hypot(next[1].x - next[0].x, next[1].y - next[0].y);
        setTaps(null);
        if (r > 3 && image) {
          const manual = ellipseCalib(next[0].x, next[0].y, r, r, 0);
          runPhoto(image, manual);
          // subito i cursori per schiacciare o ruotare se la foto è di sbieco
          adjustBase.current = { cx: next[0].x, cy: next[0].y, A: r, B: r, angle: 0 };
          setAdjust({ cx: next[0].x, cy: next[0].y, A: r, B: r, angle: 0 });
          setNote("Se la foto è di sbieco, usa «Schiacciamento» e «Rotazione» finché il padiglione combacia, poi «Applica».");
        }
        return;
      }
      if (tapKind === 4 && next.length === 4) {
        const manual = calibFromTaps(next);
        setTaps(null);
        if (manual && image) runPhoto(image, manual);
        else setNote("Calibrazione non riuscita: tocca il bordo esterno in alto, a destra, in basso e a sinistra.");
      } else setTaps(next);
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    if (d.del && d.index >= 0) {
      // la ×: la freccia sparisce subito (si può rimettere con «Rimetti»)
      const from = d.index;
      const gone = hits[from];
      if (navigator.vibrate) navigator.vibrate(12);
      if (gone) setRemoved({ hit: gone, index: from });
      setHits((list) => list.filter((_, i) => i !== from));
      setApplied(false);
      return;
    }
    if (d.index >= 0) {
      // tocco su una freccia: si apre la scelta (numero dell'attrezzatura, ordine, togli)
      if (navigator.vibrate) navigator.vibrate(12);
      setRenumber(d.index);
      return;
    }
    setApplied(false);
    const { u, v } = pointOf(event);
    const f = faceAt(u, v);
    if (!f || Math.hypot(f.x, f.y) > 1.15) return;
    setHits((list) => (list.length >= 24 ? list : [...list, scored(f.x, f.y)]));
  }

  // --- lente d'ingrandimento sotto il dito ---
  useEffect(() => {
    const lc = loupeCanvas.current;
    const src = photoCanvas.current;
    if (!lc || !src || !loupe) return;
    const S = 150;
    lc.width = S;
    lc.height = S;
    const ctx = lc.getContext("2d");
    if (!ctx) return;
    const zoom = 3;
    const half = S / zoom / 2;
    const x = loupe.u * src.width;
    const y = loupe.v * src.height;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, S, S);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, x - half, y - half, half * 2, half * 2, 0, 0, S, S);
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(S / 2 - 14, S / 2);
    ctx.lineTo(S / 2 - 4, S / 2);
    ctx.moveTo(S / 2 + 4, S / 2);
    ctx.lineTo(S / 2 + 14, S / 2);
    ctx.moveTo(S / 2, S / 2 - 14);
    ctx.lineTo(S / 2, S / 2 - 4);
    ctx.moveTo(S / 2, S / 2 + 4);
    ctx.lineTo(S / 2, S / 2 + 14);
    ctx.stroke();
  }, [loupe]);

  function startAdjust() {
    if (!calib) return;
    const e = calibEllipse(calib);
    adjustBase.current = e;
    setAdjust(e);
    setTaps(null);
    setView("foto");
    setNote("Trascina il padiglione per spostarlo; con i cursori cambi grandezza, forma e rotazione. Poi «Applica».");
  }

  function applyAdjust() {
    if (!adjust || !image) {
      setAdjust(null);
      return;
    }
    const manual = ellipseCalib(adjust.cx, adjust.cy, Math.max(4, adjust.A), Math.max(4, adjust.B), adjust.angle);
    setAdjust(null);
    runPhoto(image, manual);
  }

  const total = hits.reduce((s, h) => s + h.score, 0);
  const distance = estimateDistance(facePx, faceCm, dims.w, dims.h);
  const cm = (u: number) => (u * faceCm) / 2;
  const has = Boolean(url);

  return (
    <div className={compact ? "grid gap-2" : "grid gap-2 border-t border-line pt-3"}>
      {compact ? null : (
        <>
          <p className="text-sm font-semibold">Leggi il bersaglio da foto o video</p>
          <p className="text-xs text-muted">Foto: scattala adesso o prendila dall'album. Video: telefono fermo (appoggiato o sul cavalletto) mentre tiri, e trovo ogni freccia nell'ordine in cui arriva.</p>
        </>
      )}
      {external ? null : <MediaPick kind="image" onFile={(file) => { setQueue([]); setBatch(null); onPhoto(file); }} />}
      {external ? null : <button type="button" onClick={() => manyRef.current?.click()} className="min-h-11 rounded-xl border border-dashed border-accent/60 bg-accent/10 px-3 text-sm font-semibold">
        <IconLabel icon="stack">Più foto insieme (una per volée)</IconLabel>
      </button>}
      <input ref={manyRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onMany(e.currentTarget.files); e.currentTarget.value = ""; }} />
      {batch ? (
        <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs">
          <span className="font-semibold">Foto {batch.at} di {batch.total}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(batch.at / batch.total) * 100}%` }} /></div>
        </div>
      ) : null}
      {external ? null : <MediaPick kind="video" onFile={(file) => void onVideo(file)} shootLabel="Video del bersaglio" albumLabel="Video dalla galleria" />}
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={ignoreKnown} onChange={(e) => setIgnoreKnown(e.target.checked)} />
        Ignora le frecce già segnate (se nella foto ci sono ancora quelle di prima)
      </label>
      <video ref={videoRef} className="hidden" playsInline muted preload="auto" />
      {progress != null ? (
        <div className="grid gap-1 text-xs">
          <span>Guardo il video… {Math.round(progress * 100)}%</span>
          <div className="h-1.5 rounded-full bg-line/30"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${progress * 100}%` }} /></div>
          <button type="button" onClick={() => { cancel.current = true; }} className="min-h-9 w-fit rounded-full border border-line px-3">Ferma</button>
        </div>
      ) : null}

      {has && (calib || image) ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setView("foto"); setTaps(null); }} className={`min-h-10 rounded-full px-3 text-sm ${view === "foto" ? "bg-primary text-primary-fg" : "border border-line"}`}>Foto</button>
            <button type="button" disabled={!calib} onClick={() => { setView("dritta"); setTaps(null); }} className={`min-h-10 rounded-full px-3 text-sm disabled:opacity-50 ${view === "dritta" ? "bg-primary text-primary-fg" : "border border-line"}`}>Bersaglio raddrizzato</button>
            {image ? (
              <>
              <button type="button" onClick={() => { setView("foto"); setAdjust(null); setTapKind(2); setTaps([]); setNote("Tocca il CENTRO del bersaglio, poi un punto del BORDO esterno. Tieni il dito giù e guarda la lente: il punto si mette quando lo alzi."); }} className={`min-h-10 rounded-full px-3 text-sm ${taps && tapKind === 2 ? "bg-accent text-accent-fg" : "border border-line"}`}><IconLabel icon="crosshair">Centro + bordo</IconLabel></button>
              <button type="button" onClick={() => { setView("foto"); setAdjust(null); setTapKind(4); setTaps([]); setNote("Tocca il bordo esterno della faccia: in alto, a destra, in basso, a sinistra. Tieni il dito giù e guarda la lente: il punto si mette quando lo alzi."); }} className={`min-h-10 rounded-full px-3 text-sm ${taps && tapKind === 4 ? "bg-accent text-accent-fg" : "border border-line"}`}><IconLabel icon="scan">4 tocchi (foto storta)</IconLabel></button>
              </>
            ) : null}
            {image && calib ? (
              <button type="button" onClick={() => (adjust ? applyAdjust() : startAdjust())} className={`min-h-10 rounded-full px-3 text-sm ${adjust ? "bg-accent text-accent-fg" : "border border-line"}`}>{adjust ? <IconLabel icon="check">Applica</IconLabel> : <IconLabel icon="hand">Sposta e ingrandisci il padiglione</IconLabel>}</button>
            ) : null}
            {calib && view === "foto" && !adjust ? (
              <button type="button" onClick={() => setShowFace((v) => !v)} className="min-h-10 rounded-full border border-line px-3 text-sm">{showFace ? "Padiglione: sì" : "Padiglione: no"}</button>
            ) : null}
          </div>
          {adjust ? (
            <div className="grid gap-2 rounded-xl border border-line p-3 text-sm">
              <div className="flex flex-wrap gap-1.5">
                {([["−", 1 / 1.04], ["+", 1.04]] as const).map(([label, k]) => (
                  <button key={label} type="button" className="aa-chip min-w-10 justify-center text-base" onClick={() => setAdjust({ ...adjust, A: adjust.A * k, B: adjust.B * k })}>{label}</button>
                ))}
                {([["←", -1, 0], ["→", 1, 0], ["↑", 0, -1], ["↓", 0, 1]] as const).map(([label, x, y]) => (
                  <button key={label} type="button" className="aa-chip min-w-10 justify-center text-base" onClick={() => setAdjust({ ...adjust, cx: adjust.cx + x * adjust.A * 0.02, cy: adjust.cy + y * adjust.A * 0.02 })}>{label}</button>
                ))}
              </div>
              <Slider label="Grandezza" min={0.4} max={2} step={0.005} value={adjust.A / (adjustBase.current?.A || adjust.A)} onChange={(k) => {
                const base = adjustBase.current ?? adjust;
                const ratio = adjust.B / adjust.A;
                setAdjust({ ...adjust, A: base.A * k, B: base.A * k * ratio });
              }} show={(k) => `${Math.round(k * 100)}%`} />
              <Slider label="Schiacciamento (foto di sbieco)" min={0.35} max={1} step={0.005} value={adjust.B / adjust.A} onChange={(k) => setAdjust({ ...adjust, B: adjust.A * k })} show={(k) => `${Math.round(k * 100)}%`} />
              <Slider label="Rotazione" min={-90} max={90} step={0.5} value={(adjust.angle * 180) / Math.PI} onChange={(deg) => setAdjust({ ...adjust, angle: (deg * Math.PI) / 180 })} show={(d) => `${d.toFixed(0)}°`} />
              <div className="flex gap-2">
                <button type="button" onClick={applyAdjust} className="min-h-10 flex-1 rounded-full bg-primary px-3 text-sm font-semibold text-primary-fg"><IconLabel icon="check">Applica e rileggi le frecce</IconLabel></button>
                <button type="button" onClick={() => { setAdjust(null); setNote(""); }} className="min-h-10 rounded-full border border-line px-3 text-sm">Annulla</button>
              </div>
            </div>
          ) : null}
          {view === "foto" ? (
            <div className="relative">
              <canvas ref={photoCanvas} className="w-full touch-none rounded-xl" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { pointers.current.delete(e.pointerId); if (!pointers.current.size) pinch.current = null; drag.current = null; moveFace.current = null; setLoupe(null); }} />
              {loupe ? (
                <canvas
                  ref={loupeCanvas}
                  className="pointer-events-none absolute h-[120px] w-[120px] rounded-full border-4 border-[#e6b325] shadow-lg"
                  style={{ left: `calc(${(loupe.u * 100).toFixed(2)}% - 60px)`, top: `calc(${(loupe.v * 100).toFixed(2)}% - ${loupe.v < 0.25 ? -40 : 170}px)` }}
                />
              ) : null}
            </div>
          ) : (
            <canvas ref={rectCanvas} className="mx-auto aspect-square w-full max-w-md touch-none rounded-xl" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { pointers.current.delete(e.pointerId); drag.current = null; }} />
          )}
        </>
      ) : null}
      {renumber != null && hits[renumber] ? (
        <div className="aa-rise grid gap-2 rounded-2xl border border-accent/50 bg-accent/10 p-3">
          <p className="text-sm font-semibold">Colpo {renumber + 1} ({hits[renumber].miss ? "M" : hits[renumber].isX ? "X" : hits[renumber].score}): in che ordine è arrivato?</p>
          <div className="flex flex-wrap gap-1.5">
            {hits.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === renumber}
                className="aa-chip min-w-10 justify-center"
                onClick={() => {
                  const from = renumber;
                  setHits((list) => {
                    const next = [...list];
                    [next[from], next[i]] = [next[i], next[from]];
                    return next;
                  });
                  setApplied(false);
                  setRenumber(null);
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {tags?.length ? (
            <>
              <p className="text-xs text-muted">Quale freccia della tua attrezzatura?</p>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={hits[renumber].tag === n}
                    className="aa-chip min-w-10 justify-center"
                    onClick={() => {
                      const at = renumber;
                      setHits((list) => list.map((h, i) => (i === at ? { ...h, tag: h.tag === n ? null : n } : h)));
                      setApplied(false);
                      setRenumber(null);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <div className="flex gap-2">
            <button type="button" className="min-h-9 rounded-full border border-line px-3 text-xs" onClick={() => { const from = renumber; setHits((list) => list.filter((_, i) => i !== from)); setApplied(false); setRenumber(null); }}><IconLabel icon="trash" size={14}>Togli questa freccia</IconLabel></button>
            <button type="button" className="min-h-9 rounded-full border border-line px-3 text-xs" onClick={() => setRenumber(null)}>Annulla</button>
          </div>
        </div>
      ) : null}
      {note ? <p className="text-sm">{note}</p> : null}
      {hits.length && !adjust ? <p className="text-[0.7rem] text-muted">Tocca la × per togliere una freccia, tocca la freccia per darle il numero, trascinala per spostarla. Con due dita sposti e ingrandisci il padiglione.</p> : null}
      {removed && hits.length < 24 ? (
        <button
          type="button"
          className="min-h-9 justify-self-start rounded-full border border-line px-3 text-xs"
          onClick={() => {
            const r = removed;
            setHits((list) => [...list.slice(0, r.index), r.hit, ...list.slice(r.index)]);
            setApplied(false);
            setRemoved(null);
          }}
        >
          Rimetti la freccia tolta
        </button>
      ) : null}

      {has ? (
        <div className="grid gap-2 rounded-xl border border-line p-3 text-sm">
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
            Faccia:
            {SIZES.map((size) => (
              <button key={size} type="button" onClick={() => pickSize(size)} className={`min-h-8 rounded-full px-2 ${faceCm === size ? "bg-accent text-accent-fg" : "border border-line"}`}>{size} cm</button>
            ))}
            <label className={`flex min-h-8 items-center gap-1 rounded-full px-2 ${SIZES.includes(faceCm) ? "border border-line" : "bg-accent text-accent-fg"}`}>
              altra
              <input
                type="number"
                inputMode="decimal"
                min={5}
                max={250}
                defaultValue={SIZES.includes(faceCm) ? "" : faceCm}
                key={faceCm}
                placeholder="…"
                onBlur={(e) => { const v = Number(e.target.value.replace(",", ".")); if (v >= 5 && v <= 250) pickSize(Math.round(v * 10) / 10); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                className="w-14 rounded bg-transparent text-center outline-none"
                aria-label="Diametro del bersaglio in cm"
              />
              cm
            </label>
          </div>
          {hits.length ? (
            <>
              <p className="tabular-nums">
                <span className="font-semibold">{total}</span> punti · {hits.map((h) => (h.miss ? "M" : h.isX ? "X" : h.score)).join(" ")}
              </p>
              {hits.some((h) => h.t != null) ? (
                <p className="text-xs text-muted">Arrivi: {hits.map((h, i) => `${i + 1}) ${h.t != null ? `${h.t.toFixed(1)} s` : "a mano"}`).join(" · ")}</p>
              ) : null}
              {group && group.n >= 2 ? (
                <p className="text-xs text-muted">
                  Gruppo: diametro {cm(group.diameter).toFixed(1)} cm, dispersione media {cm(group.sigma).toFixed(1)} cm, centro {clock(group.cx, group.cy)} a {cm(Math.hypot(group.cx, group.cy)).toFixed(1)} cm dal centro.
                </p>
              ) : null}
            </>
          ) : null}
          {distance ? (
            <p className="text-xs text-muted">Distanza stimata dalla foto: circa {distance.toFixed(1)} m (faccia da {faceCm} cm, foto senza zoom: con lo zoom il conto non vale).</p>
          ) : null}
        </div>
      ) : null}

      {hits.length && !applied ? (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="button" className="min-h-11 rounded-full bg-primary px-3 text-sm font-semibold text-primary-fg" onClick={save}>
            <Glyph name="save" size={16} className="mr-1.5 inline -translate-y-px" />Salva {hits.length} {hits.length === 1 ? "freccia" : "frecce"} {volleyLabel ? (expected && hits.length > expected ? `dalla ${volleyLabel} in poi` : `nella ${volleyLabel}`) : "nella volée"}{queue.length ? " → foto dopo" : ""}
          </button>
          <button type="button" className="min-h-11 rounded-full border border-line px-3 text-sm" onClick={() => { setHits([]); setApplied(false); }}>Svuota</button>
        </div>
      ) : null}
      {queue.length && onApplyBatch && hits.length && !applied ? (
        <button type="button" disabled={busyBatch} onClick={() => void saveAll()} className="min-h-10 rounded-full border border-accent/60 px-3 text-xs font-semibold">
          {busyBatch ? "Leggo le foto…" : `Salva questa e le altre ${queue.length} senza controllarle`}
        </button>
      ) : null}
      {applied ? (
        <div className="aa-rise grid gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-3">
          <p className="text-sm font-semibold"><StatusMark state="ok" />Volée salvata. Avanti con la prossima:</p>
          <p className="text-xs text-muted">Togli le frecce, tira, poi fotografa di nuovo il bersaglio. Le volée e le frecce si sommano da sole.</p>
          <MediaPick kind="image" onFile={onPhoto} shootLabel={`Foto ${volleyLabel ?? "volée dopo"}`} albumLabel="Dall'album" />
        </div>
      ) : null}
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange, show }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; show: (v: number) => string }) {
  return (
    <label className="grid gap-1">
      <span className="flex justify-between text-xs text-muted"><span>{label}</span><span className="tabular-nums">{show(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-9 w-full accent-[var(--primary)]" />
    </label>
  );
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("foto non letta"));
    img.src = URL.createObjectURL(file);
  });
}

/** px: unità del canvas per pixel dello schermo, così la × resta piccola ma uguale a ogni zoom */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, index: number, hit: Hit, r: number, px = 1, badge = false) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20,24,28,0.35)";
  ctx.fill();
  ctx.strokeStyle = hit.kind === "foro" ? "#c084fc" : "#e6b325";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  const label = `${hit.tag != null ? `n.${hit.tag}` : index + 1}·${hit.miss ? "M" : hit.isX ? "X" : hit.score}`;
  ctx.font = "bold 22px sans-serif";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#14181c";
  ctx.strokeText(label, x + r + 3, y - r + 2);
  ctx.fillStyle = "#fff";
  ctx.fillText(label, x + r + 3, y - r + 2);
  if (!badge) return;
  // × per togliere la freccia con un tocco
  const bx = x + BADGE_DX * px;
  const by = y + BADGE_DY * px;
  const br = BADGE_R * px;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20,24,28,0.85)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 1.2 * px;
  ctx.stroke();
  const a = br * 0.45;
  ctx.beginPath();
  ctx.moveTo(bx - a, by - a);
  ctx.lineTo(bx + a, by + a);
  ctx.moveTo(bx + a, by - a);
  ctx.lineTo(bx - a, by + a);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2 * px;
  ctx.stroke();
}

function clock(x: number, y: number) {
  const deg = (Math.atan2(x, -y) * 180) / Math.PI;
  const hour = Math.round(((deg + 360) % 360) / 30) % 12 || 12;
  return `a ore ${hour}`;
}
