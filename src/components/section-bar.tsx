/**
 * La barra in basso: Casa e le sette sezioni dell'app. Un tocco su una sezione apre sopra la barra
 * un riquadro con le sue voci (quattro per fila); un altro tocco, il fondo scuro o «indietro» lo chiudono.
 * Se il telefono è stretto la barra scorre di lato, con la sezione della pagina sempre in vista.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useRouterState } from "@tanstack/react-router";
import { SECTION_SCENE, SECTION_SPOTS, SECTION_TOP } from "@/lib/arcieri/section-spots";
import { SHORTCUTS, STATIONS, applyMenuLayout, currentShortcut, menuLayoutNow, moveShortcut, savedMenuLayout, sectionOf, useMenuLayout, type Shortcut, type StationId } from "@/lib/arcieri/shortcuts";
import { saveMenuLayout } from "@/lib/arcieri/menu.api";
import { useLocalState } from "@/lib/arcieri/local-store";
import { onBack } from "@/lib/arcieri/native";
import { AppIcon, Glyph } from "./icons";
import { cx } from "./kit";

const MENU_LAST_KEY = "aa-menu-last";

/** il pulviscolo che vola nella luce del dipinto: posti e tempi fissi, scelti una volta sola */
const POLVERE = [
  { x: 18, y: 26, t: 15, r: 0, dx: 16, dy: -30 },
  { x: 32, y: 58, t: 19, r: 2.5, dx: -12, dy: -38 },
  { x: 47, y: 18, t: 13, r: 1.2, dx: 20, dy: -22 },
  { x: 58, y: 46, t: 21, r: 3.4, dx: -16, dy: -34 },
  { x: 71, y: 30, t: 17, r: 0.8, dx: 14, dy: -28 },
  { x: 82, y: 62, t: 23, r: 4.2, dx: -10, dy: -40 },
  { x: 26, y: 74, t: 18, r: 5, dx: 18, dy: -26 },
  { x: 64, y: 80, t: 16, r: 2, dx: -14, dy: -32 },
];

export function SectionBar({ path, search, hide = [], onSearch, canArrange = false }: { path: string; /** parametri dell'indirizzo: distinguono le voci che aprono la stessa pagina */ search?: unknown; /** voci che questa persona non può aprire */ hide?: string[]; /** apre la ricerca fra tutte le voci */ onSearch: () => void; /** il fondatore: tiene premuta un'icona e la sposta, poi salva per tutti */ canArrange?: boolean }) {
  const [open, setOpenRaw] = useState<StationId | null>(null);
  // il riquadro della sezione: il dipinto a tutto schermo con le voci sugli oggetti, oppure le icone in fila
  const [sceneView, setSceneView] = useLocalState<boolean>("aa-menu-scena", true);
  useMenuLayout();
  // ---- disposizione dei menu (solo il fondatore): tieni premuto, trascina, salva per tutti ----
  const [arrange, setArrange] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState<{ kind: "sc" | "st"; id: string } | null>(null);
  const [saveMsg, setSaveMsg] = useState("");
  const press = useRef<{ t: number; x: number; y: number } | null>(null);
  const endArrange = (keep: boolean) => {
    if (!keep && dirty) applyMenuLayout(savedMenuLayout(), false);
    setArrange(false);
    setDirty(false);
    setDrag(null);
    setOver(null);
  };
  // chiudere il riquadro senza salvare rimette la disposizione salvata
  const setOpen = (v: StationId | null | ((cur: StationId | null) => StationId | null)) => {
    setOpenRaw((cur) => (typeof v === "function" ? v(cur) : v));
  };
  useEffect(() => {
    if (open == null && arrange) endArrange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const [anchor, setAnchor] = useState(0.5);
  const scroller = useRef<HTMLDivElement>(null);
  const here = sectionOf(path, search);
  // una sola voce accesa: quella della pagina aperta, parametri compresi
  const hash = useRouterState({ select: (st) => st.location.hash });
  const hereItem = path === "/" ? null : currentShortcut(path, search, hash);
  const [lastTouched, setLastTouched] = useLocalState<Record<string, string>>(MENU_LAST_KEY, {});
  // sfumatura ai lati solo se la barra scorre davvero (telefono stretto)
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 2);
    check();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  // la sezione della pagina resta in vista nella barra che scorre
  useLayoutEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-st="${here ?? "casa"}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [here]);
  // cambiando pagina il riquadro si chiude
  useEffect(() => setOpen(null), [path]);
  useEffect(() => {
    if (!open) return;
    const off = onBack(() => {
      setOpen(null);
      return true;
    });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => {
      off?.();
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const toggle = (id: StationId, el: HTMLElement) => {
    if (navigator.vibrate) navigator.vibrate(8);
    const r = el.getBoundingClientRect();
    setAnchor(Math.min(0.92, Math.max(0.08, (r.left + r.width / 2) / window.innerWidth)));
    setOpen((cur) => (cur === id ? null : id));
  };
  const st = open ? STATIONS.find((x) => x.id === open) ?? null : null;
  const items = st ? SHORTCUTS.filter((s) => s.group === st.id && !hide.includes(s.id)) : [];
  const bandaRef = useRef<HTMLDivElement | null>(null);
  const spots = st ? SECTION_SPOTS[st.id] : undefined;
  const scena = !!st && sceneView && !arrange && !!SECTION_SCENE[st.id];
  /** voci senza un oggetto nel dipinto: restano in fila in fondo */
  const sparse = scena && spots ? items.filter((s) => !spots[s.id]) : [];
  const pick = (s: Shortcut) => {
    if (navigator.vibrate) navigator.vibrate(8);
    setLastTouched((m) => (m[s.group] === s.id ? m : { ...m, [s.group]: s.id }));
    setOpen(null);
  };
  const targetAt = (x: number, y: number, self: string) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-sc],[data-st]");
    if (!el) return null;
    if (el.dataset.sc) return el.dataset.sc === self ? null : { kind: "sc" as const, id: el.dataset.sc };
    const stId = el.dataset.st;
    return stId && stId !== "casa" && stId !== open ? { kind: "st" as const, id: stId } : null;
  };
  const onDown = (s: Shortcut) => (e: ReactPointerEvent<HTMLAnchorElement>) => {
    if (!canArrange) return;
    const el = e.currentTarget;
    const pid = e.pointerId;
    if (arrange) {
      // in modalità sposta si trascina subito
      try {
        el.setPointerCapture(pid);
      } catch {
        /* puntatore già rilasciato */
      }
      setDrag({ id: s.id, x: e.clientX, y: e.clientY });
      return;
    }
    const x0 = e.clientX;
    const y0 = e.clientY;
    press.current = {
      x: x0,
      y: y0,
      t: window.setTimeout(() => {
        press.current = null;
        setArrange(true);
        setSaveMsg("");
        if (navigator.vibrate) navigator.vibrate(25);
        try {
          el.setPointerCapture(pid);
        } catch {
          /* puntatore già rilasciato */
        }
        setDrag({ id: s.id, x: x0, y: y0 });
      }, 480),
    };
  };
  const onMove = (e: ReactPointerEvent<HTMLAnchorElement>) => {
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) {
      window.clearTimeout(press.current.t);
      press.current = null;
    }
    if (!drag) return;
    setDrag({ ...drag, x: e.clientX, y: e.clientY });
    setOver(targetAt(e.clientX, e.clientY, drag.id));
  };
  const onUp = (e: ReactPointerEvent<HTMLAnchorElement>) => {
    if (press.current) {
      window.clearTimeout(press.current.t);
      press.current = null;
    }
    if (!drag) return;
    const to = targetAt(e.clientX, e.clientY, drag.id);
    if (to?.kind === "sc") {
      const ids = items.map((x) => x.id);
      const after = ids.indexOf(to.id) > ids.indexOf(drag.id);
      applyMenuLayout(moveShortcut(drag.id, after ? { after: to.id } : { before: to.id }), false, true);
      setDirty(true);
    } else if (to?.kind === "st") {
      applyMenuLayout(moveShortcut(drag.id, { station: to.id as StationId }), false, true);
      setDirty(true);
      if (navigator.vibrate) navigator.vibrate(15);
    }
    setDrag(null);
    setOver(null);
  };
  const onCancel = () => {
    if (press.current) window.clearTimeout(press.current.t);
    press.current = null;
    setDrag(null);
    setOver(null);
  };
  async function saveForAll() {
    setSaveMsg("Salvo…");
    try {
      const r = await saveMenuLayout({ data: { layout: menuLayoutNow() } });
      applyMenuLayout(r.layout);
      setSaveMsg("Salvato: ora lo vedono tutti");
      endArrange(true);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : "Non salvato");
    }
  }
  function backToOriginal() {
    applyMenuLayout(null, false, true);
    setDirty(true);
  }
  const isHere = (s: Shortcut) => hereItem?.id === s.id;
  // la voce in evidenza (solo i raggi che girano): quella della pagina aperta se è di questa sezione, altrimenti l'ultima toccata
  const glowId = st ? (hereItem?.group === st.id ? hereItem.id : lastTouched[st.id]) : undefined;

  return (
    <>
      {/* veste, riquadro e barra nello stesso livello della pagina: la barra resta sopra il velo */}
      {st ? (
            <div className="md:hidden">
              {/* velo scuro senza sfocatura: la sfocatura a tutto schermo rallenta i telefoni e fa scattare l'apertura */}
              <button type="button" aria-label="Chiudi" className="aa-tray-veil fixed inset-0 z-[35] bg-black/65" onClick={() => setOpen(null)} />
              <div
                role="dialog"
                aria-label={st.title}
                className={cx("aa-tray fixed z-[36]", scena ? "aa-tray-scena inset-0" : "inset-x-1.5 rounded-[1.9rem] p-3.5 pb-4")}
                style={{
                  ...(scena
                    ? {}
                    : {
                        bottom: "calc(env(safe-area-inset-bottom) + 4.9rem)",
                        // sfumatura dall'alto verso il basso: colore della sezione in cima, scuro in fondo
                        background: `linear-gradient(180deg, color-mix(in srgb, ${st.color} 46%, #131820) 0%, color-mix(in srgb, ${st.color} 22%, #10151c) 42%, color-mix(in srgb, ${st.color} 6%, #0b0f14) 78%, #090c10 100%)`,
                      }),
                  ["--cat" as string]: st.color,
                  ["--at" as string]: `${anchor * 100}%`,
                } as CSSProperties}
              >
                {/* il dipinto della sezione, intero e a tutto schermo: le voci stanno sugli oggetti */}
                {scena ? (
                  <span aria-hidden className="absolute inset-0 overflow-hidden">
                    <span className="aa-scena-box" style={{ backgroundImage: `url(${SECTION_SCENE[st.id]})` }} />
                    <span className="aa-scena-velo" />
                  </span>
                ) : null}
                {/* bersaglio decorativo nell'angolo, ritagliato dentro il riquadro (prima sporgeva sopra) */}
                <span aria-hidden className={cx("pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]", scena && "hidden")}>
                  <svg viewBox="0 0 200 200" className="absolute -right-12 -top-14 h-48 w-48 opacity-[0.12]">
                    {[96, 78, 60, 42, 24].map((r, k) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#fff" strokeWidth={k === 4 ? 10 : 6} />)}
                  </svg>
                </span>
                <div className={cx("relative flex items-center gap-3", scena ? "aa-scena-testa px-3.5 pb-3 pt-[calc(env(safe-area-inset-top)+0.6rem)]" : "mb-3.5")}>
                  <AppIcon name={st.icon} size={50} enamel={st.enamel} />
                  <div className="min-w-0 flex-1">
                    <p className={cx("font-display leading-none text-white", scena ? "text-[2.05rem]" : "text-[2rem]")}>{st.title}</p>
                    {scena ? null : <p className="mt-0.5 truncate text-[0.8rem] text-white/70">{st.sub}</p>}
                    {arrange ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <button type="button" onClick={() => void saveForAll()} disabled={!dirty} className="rounded-full bg-white/[0.16] px-2.5 py-1 text-[0.66rem] font-semibold text-white disabled:opacity-45">Salva per tutti</button>
                        <button type="button" onClick={() => endArrange(false)} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-[0.66rem] font-semibold text-white/80">{dirty ? "Annulla" : "Fine"}</button>
                        <button type="button" onClick={backToOriginal} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-[0.66rem] font-semibold text-white/60">Originale</button>
                      </div>
                    ) : saveMsg ? (
                      <p className="mt-1 text-[0.66rem] font-semibold text-white/70">{saveMsg}</p>
                    ) : null}
                  </div>
                  {SECTION_SCENE[st.id] && !arrange ? (
                    <button type="button" onClick={() => setSceneView((v) => !v)} aria-label={scena ? "Vedi le voci in elenco" : "Vedi le voci nell'ambiente"} className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full text-white", scena ? "aa-amb-tondo" : "bg-white/[0.1]")}>
                      <Glyph name={scena ? "grid" : "image"} size={19} />
                    </button>
                  ) : null}
                  <button type="button" onClick={() => { setOpen(null); onSearch(); }} aria-label="Cerca fra tutte le voci" className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full text-white", scena ? "aa-amb-tondo" : "bg-white/[0.1]")}>
                    <Glyph name="search" size={19} />
                  </button>
                  <button type="button" onClick={() => setOpen(null)} aria-label="Chiudi" className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full text-white", scena ? "aa-amb-tondo" : "bg-white/[0.1]")}>
                    <Glyph name="close" size={19} />
                  </button>
                </div>
                {scena && spots ? (
                  <div
                    className="aa-amb-corpo relative overflow-y-auto overscroll-contain px-3.5 pb-[calc(env(safe-area-inset-bottom)+5.6rem)] [scrollbar-width:none]"
                    onScroll={(e) => {
                      // il dipinto scorre più piano dell'elenco: la scena prende profondità
                      const y = e.currentTarget.scrollTop;
                      bandaRef.current?.style.setProperty("--par", `${Math.min(y, 420) * 0.22}px`);
                    }}
                  >
                    {/* il banco di lavoro della sezione: le voci che contano stanno sul loro oggetto */}
                    <div className="aa-amb-banda -mx-3.5" ref={bandaRef}>
                      {/* la tela e' il dipinto intero: i segni ci stanno dentro, cosi' restano sul loro oggetto
                          anche mentre la scena respira */}
                      <div className="aa-amb-tela" style={{ backgroundImage: `url(${SECTION_SCENE[st.id]})`, ["--su" as string]: `${-SECTION_TOP[st.id] * 100}%` } as CSSProperties}>
                      {items.map((s, i) =>
                        spots[s.id] ? (
                          <Link
                            key={s.id}
                            to={s.to as "/"}
                            search={(s.search ?? {}) as never}
                            hash={s.hash}
                            data-sc={s.id}
                            onClick={() => pick(s)}
                            aria-current={isHere(s) ? "page" : undefined}
                            className={cx("aa-amb-punto", spots[s.id].x > 0.52 && "is-dx", isHere(s) && "is-here", glowId === s.id && "is-glow")}
                            style={{ left: `${spots[s.id].x * 100}%`, top: `${spots[s.id].y * 100}%`, ["--d" as string]: `${120 + i * 70}ms` } as CSSProperties}
                          >
                            <span aria-hidden className="aa-amb-anello" />
                            <span aria-hidden className="aa-amb-filo" />
                            <span className="aa-amb-nome">
                              <Glyph name={s.icon} size={15} className="aa-amb-nome-i shrink-0" />
                              {s.label}
                            </span>
                          </Link>
                        ) : null,
                      )}
                      </div>
                      <span aria-hidden className="aa-amb-lama" />
                      <span aria-hidden className="aa-amb-polvere">
                        {POLVERE.map((g, i) => (
                          <i key={i} style={{ left: `${g.x}%`, top: `${g.y}%`, ["--t" as string]: `${g.t}s`, ["--r" as string]: `${g.r}s`, ["--dx" as string]: `${g.dx}px`, ["--dy" as string]: `${g.dy}px` } as CSSProperties} />
                        ))}
                      </span>
                      <span aria-hidden className="aa-amb-sfuma" />
                    </div>
                    <p className="aa-amb-didascalia">
                      <span aria-hidden className="aa-amb-fregio" />
                      {st.sub}
                    </p>
                    {sparse.length ? (
                      <>
                        <ul className="grid gap-2">
                          {sparse.map((s, i) => (
                            <li key={s.id}>
                              <Link
                                to={s.to as "/"}
                                search={(s.search ?? {}) as never}
                                hash={s.hash}
                                data-sc={s.id}
                                onClick={() => pick(s)}
                                aria-current={isHere(s) ? "page" : undefined}
                                className={cx("aa-amb-riga", isHere(s) && "is-here")}
                                style={{ ["--d" as string]: `${200 + i * 36}ms` } as CSSProperties}
                              >
                                <span className="aa-amb-piastrella">
                                  <Glyph name={s.icon} size={22} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="aa-amb-riga-t block truncate">{s.label}</span>
                                  <span className="aa-amb-riga-s block truncate">{s.hint}</span>
                                </span>
                                <Glyph name="chevron" size={16} className="aa-amb-freccia shrink-0" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </div>
                ) : null}
                <div className={cx("relative grid max-h-[60dvh] grid-cols-3 gap-x-2 gap-y-4 overflow-y-auto px-0.5 pb-1 pt-1 [scrollbar-width:none]", scena && "hidden")}>
                  {items.map((s, i) => (
                    <Link
                      key={s.id}
                      to={s.to as "/"}
                      search={(s.search ?? {}) as never}
                      hash={s.hash}
                      data-sc={s.id}
                      onClick={(e) => {
                        // in modalità sposta un tocco non apre la pagina
                        if (arrange) e.preventDefault();
                        else pick(s);
                      }}
                      onPointerDown={onDown(s)}
                      onPointerMove={onMove}
                      onPointerUp={onUp}
                      onPointerCancel={onCancel}
                      onContextMenu={canArrange ? (e) => e.preventDefault() : undefined}
                      draggable={canArrange ? false : undefined}
                      onDragStart={canArrange ? (e) => e.preventDefault() : undefined}
                      aria-current={isHere(s) ? "page" : undefined}
                      className={cx("aa-tray-item aa-short grid min-w-0 justify-items-center gap-1.5 rounded-2xl px-1 py-1 text-center", canArrange && "aa-arrangeable", arrange && "is-arrange", drag?.id === s.id && "is-dragging", over?.kind === "sc" && over.id === s.id && "is-drop")}
                      style={{ animationDelay: arrange ? `${(i % 3) * 90}ms` : `${60 + i * 28}ms` }}
                    >
                      <span className="grid h-[76px] w-[76px] place-items-center"><AppIcon name={s.icon} size={70} className="aa-short-icon" enamel={st.enamel} glow={glowId === s.id} /></span>
                      <span className="line-clamp-2 w-full text-[0.86rem] font-semibold leading-tight text-white">{s.label}</span>
                    </Link>
                  ))}
                </div>
                {arrange ? <p className="relative mt-2 text-center text-[0.66rem] leading-snug text-white/65">Trascina un'icona: sopra un'altra per metterla lì, su una sezione in basso per spostarla in quella sezione.</p> : null}
                {/* l'icona che si sta spostando segue il dito */}
                {drag ? (() => {
                  const sc = SHORTCUTS.find((x) => x.id === drag.id);
                  // sopra a tutto (anche alla barra in basso, dove si può lasciare per cambiare sezione)
                  return sc ? createPortal(
                    <span aria-hidden className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_10px_16px_rgba(0,0,0,0.55)]" style={{ left: drag.x, top: drag.y }}>
                      <AppIcon name={sc.icon} size={76} enamel={st.enamel} />
                    </span>,
                    document.body,
                  ) : null;
                })() : null}
                {/* la punta verso la sezione toccata */}
                <span aria-hidden className="aa-tray-tip absolute -bottom-[7px] h-3.5 w-3.5 rotate-45" style={{ left: `calc(var(--at) - 7px)` }} />
              </div>
            </div>
      ) : null}
      <nav aria-label="Sezioni" className="aa-bottomnav aa-bar-bottom fixed inset-x-0 bottom-0 z-[37] border-t pb-[env(safe-area-inset-bottom)] md:hidden">
        <div ref={scroller} className={cx("aa-secbar flex snap-x overflow-x-auto px-1 [scrollbar-width:none]", scrolls && "is-scroll")}>
          <Link
            to="/"
            data-st="casa"
            onClick={() => setOpen(null)}
            aria-current={path === "/" ? "page" : undefined}
            className={cx("aa-secbar-item relative grid min-w-[3rem] flex-1 snap-start justify-items-center gap-0.5 pb-1.5 pt-2", path === "/" && !open && "is-on")}
            style={{ ["--acc" as string]: "#f2e6c4" }}
          >
            {/* come le sezioni: niente placca, quando è aperta girano i raggi */}
            <AppIcon name="home" size={30} enamel="ivory" glow={path === "/" && !open} />
            <span className="text-[0.6rem] font-semibold leading-none tracking-tight">Casa</span>
          </Link>
          {STATIONS.map((x) => {
            const on = open ? open === x.id : here === x.id;
            return (
              <button
                key={x.id}
                type="button"
                data-st={x.id}
                aria-expanded={open === x.id}
                onClick={(e) => toggle(x.id, e.currentTarget)}
                className={cx("aa-secbar-item relative grid min-w-[3rem] flex-1 snap-start justify-items-center gap-0.5 pb-1.5 pt-2", on && "is-on", over?.kind === "st" && over.id === x.id && "is-drop")}
                style={{ ["--acc" as string]: x.color }}
              >
                {/* sezione aperta: niente placca, girano i raggi del suo colore */}
                <AppIcon name={x.icon} size={30} enamel={x.enamel} glow={on} />
                <span className="text-[0.6rem] font-semibold leading-none tracking-tight">{x.short}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
