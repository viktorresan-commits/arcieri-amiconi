import { tween01 } from "@/lib/arcieri/tween";
import { HOME_GROUPS, moveGroup, normalizeOpen, normalizeOrder, nowItems, type HomeGroupId } from "@/lib/arcieri/home-layout";
import { useLocalState } from "@/lib/arcieri/local-store";
import { useMainGear } from "@/lib/arcieri/main-gear";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { dashboard, deleteSession } from "@/lib/arcieri/training.api";
import { dismissNote, openNotes } from "@/lib/arcieri/club.api";
import { fmtWhen } from "@/lib/arcieri/time";
import { programById } from "@/lib/arcieri/program";
import { useLoad } from "@/lib/arcieri/use-load";
import { useAvatar } from "@/components/avatar-hero";
import { GameGuard, HomeGame } from "@/components/home-game";
import { CoachCard } from "@/components/avatar-challenge";
import { avatarChallenge } from "@/lib/arcieri/challenge.api";
import { MainGearCard } from "@/components/main-gear";
import { JourneyCard } from "@/components/journey";
import { recapYearFor, showYearCard } from "@/lib/arcieri/year-recap";
import { TodayCard } from "@/components/today-card";
import { usePrefs } from "@/lib/arcieri/prefs";
import { AppIcon, Glyph, type IconName } from "@/components/icons";
import { LastArrows, LastSummary } from "@/components/last-arrows";
import { Card, ErrorNote, HoldDelete, cx } from "@/components/kit";

export const Route = createFileRoute("/_app/")({ component: Home });

/** già sul gioco (Tiro rapido, Da foto, Segnapunti, Statistiche) o nella barra in basso (Compagnia e gare): la fila non li ripete */

/** Pulsante a tema sul prolungamento del gioco: placca di cuoio bordata d'oro, medaglione con l'icona. */
/** un numero dell'attività con la sua icona, per la barra delle statistiche */
function MiniStat({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <span className="flex items-center gap-1 px-1.5 first:pl-0">
      <Glyph name={icon} detailed size={17} className="aa-tone-hi shrink-0" />
      <span className="grid leading-none">
        <b className="text-[0.86rem] tabular-nums">{value}</b>
        <span className="aa-plaque-sub text-[0.56rem]">{label}</span>
      </span>
    </span>
  );
}

function Plaque({ to, search, icon, label, sub }: { to: string; search?: Record<string, string>; icon: IconName; label: string; sub?: string }) {
  return (
    <Link to={to as "/"} search={search as never} className="aa-plaque aa-press flex min-h-[52px] min-w-0 items-center gap-2 rounded-2xl px-2 text-left">
      <AppIcon name={icon} size={36} enamel="ivory" />
      <span className="min-w-0 flex-1">
        <b className="aa-plaque-title block truncate font-display text-[1.05rem] leading-tight">{label}</b>
        {sub ? <span className="aa-plaque-sub block truncate text-[0.68rem]">{sub}</span> : null}
      </span>
      <Glyph name="chevron" size={14} className="aa-tone-hi shrink-0 opacity-80" />
    </Link>
  );
}



function useCount(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(target)) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = tween01(now, start, 720);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function num(value: number, digits = 0) {
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function Rise({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <div className={cx("aa-in", className)} style={{ animationDelay: `${i * 60}ms` }}>
      {children}
    </div>
  );
}

/** Segnaposto con la stessa sagoma della Home (scena da bordo a bordo e pulsanti sotto). */
function HomeSkeleton() {
  return (
    <div className="aa-loading grid content-start gap-2" aria-busy>
      <span className="sr-only">Caricamento…</span>
      <div className="aa-home-skel -mx-4 -mt-6 aspect-[3/4] md:mx-0 md:mt-0 md:rounded-3xl" />
      <div className="aa-skel h-[58px] rounded-2xl" />
      <div className="grid grid-cols-2 gap-2">
        <div className="aa-skel h-[52px] rounded-2xl" style={{ animationDelay: "120ms" }} />
        <div className="aa-skel h-[52px] rounded-2xl" style={{ animationDelay: "160ms" }} />
      </div>
      <div className="aa-skel h-[52px] rounded-2xl" style={{ animationDelay: "240ms" }} />
    </div>
  );
}

function Home() {
  const [nonce, setNonce] = useState(0);
  const { data, error, loading } = useLoad(`dash-${nonce}`, () => dashboard());
  const { prefs } = usePrefs();
  const notes = useLoad(`notes-${nonce}`, () => openNotes());
  const avatar = useAvatar();
  // l'arciere della Home tira come te; i privilegi attivi si vedono nel gioco
  const duel = useLoad(`duel-${nonce}`, () => avatarChallenge());
  const mainGear = useMainGear();
  const [orderRaw, setOrder] = useLocalState<string[]>("aa-home-ordine", [...HOME_GROUPS]);
  const [openRaw, setOpen] = useLocalState<Record<string, boolean>>("aa-home-aperti", { oggi: true });
  const [sorting, setSorting] = useState(false);
  const activePerks = useMemo(() => (duel.data?.perks ?? []).filter((p) => p.active).map((p) => p.id), [duel.data]);
  useEffect(() => {
    if (!data) return;
    try {
      localStorage.setItem("aa-unread", String(data.unread ?? 0));
      window.dispatchEvent(new Event("aa-unread"));
    } catch {
      /* niente */
    }
  }, [data]);
  // la Home compare in un colpo solo, quando ci sono sia i numeri sia la forma dell'arciere
  if (loading || (duel.loading && !duel.data && !duel.error)) return <HomeSkeleton />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;
  // nella Home le uscite con almeno una freccia (quelle vuote restano nello storico)
  const recent = data.recent.filter((x) => x.arrows > 0).slice(0, 3);
  const rankFill = data.rank && data.rank.of > 1 ? ((data.rank.of - data.rank.position) / (data.rank.of - 1)) * 100 : data.rank ? 100 : 0;
  // la prossima cosa a cui hai detto di partecipare: la gara con «Ci vado», altrimenti la sfida in cui sei dentro (scade prima)
  const sfida = data.nextComp ? null : data.challenges.find((c) => c.state === "accepted") ?? null;
  const upcoming: { to: string; hash?: string; icon: IconName; kicker: string; title: string; when: string } | null = data.nextComp
    ? {
        to: "/gare",
        hash: `gara-${data.nextComp.id}`,
        icon: "flag",
        kicker: `Prossima gara · ${countdownText(data.nextComp.startsOn)}`,
        title: data.nextComp.name,
        when: `${fmtDay(data.nextComp.startsOn)}${data.nextComp.place ? ` · ${data.nextComp.place}` : ""}`,
      }
    : sfida
      ? { to: "/sfide", icon: "trophy", kicker: "La tua sfida", title: sfida.title, when: `scade ${fmtDay(sfida.endsOn)}` }
      : null;
  const otherChallenges = data.challenges.filter((c) => c.id !== sfida?.id);
  const nowList = nowItems({ invites: data.challenges.filter((c) => c.state === "invited").length, notes: notes.data?.items.length ?? 0, gearMissing: !mainGear, streak: { weeks: data.streak.weeks, missing: Math.max(0, data.streak.need - data.streak.thisWeekDays) } });
  const order = normalizeOrder(orderRaw);
  const open = normalizeOpen(openRaw);
  /** apre un gruppo e porta lì la pagina (dalla riga «Adesso») */
  const reveal = (gid: HomeGroupId, anchor: string) => {
    setOpen({ ...open, [gid]: true });
    window.setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
  };
  const recentArrows = recent.reduce((sum, x) => sum + x.arrows, 0);
  const groups: Partial<Record<HomeGroupId, { title: string; summary: string; action?: ReactNode; body: ReactNode }>> = {
    oggi: {
      title: "Oggi",
      summary: "Sfida del giorno e domanda lampo",
      body: (
        <>
          {data.nextComp ? null : (data as { upcomingComps?: number }).upcomingComps ? (
            <Link to="/gare" className="aa-press flex items-center gap-3 rounded-2xl border border-dashed border-line px-3 py-2.5 text-sm">
              <Glyph name="flag" size={18} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">Ci sono gare in calendario: tocca «Ci vado» su quella a cui vai e la vedi in alto, con i giorni che mancano.</span>
              <Glyph name="chevron" size={14} className="shrink-0 text-muted" />
            </Link>
          ) : null}
          <TodayCard />
        </>
      ),
    },
    tiro: {
      title: "Il tuo tiro",
      summary: [recent.length ? `${recent.length} ${recent.length === 1 ? "allenamento" : "allenamenti"} · ${recentArrows} frecce` : "Quaderno ancora vuoto", data.all.bestAvg ? `media migliore ${num(data.all.bestAvg, 2)}` : "", notes.data?.items.length ? `${notes.data.items.length} ${notes.data.items.length === 1 ? "nota" : "note"}` : ""].filter(Boolean).join(" · "),
      action: <Link to="/allenamento" search={{ vista: "storico" }} className="flex items-center gap-0.5 pb-0.5 text-[0.74rem] font-semibold text-muted">Tutti gli allenamenti <Glyph name="chevron" size={12} /></Link>,
      body: (
        <>
          {/* ultimi allenamenti: un solo riquadro con tre righe (senza le uscite a zero frecce) */}
          <Card className="grid p-1.5">
            {recent.length ? (
              recent.map((s, index) => {
                const d = new Date(s.startedAt);
                // solo frecce dichiarate (allenamento già fatto senza bersaglio): niente media
                const scored = s.scored > 0;
                const good = !scored ? "rgba(255,255,255,0.45)" : s.avg >= 8 ? "#7cf0a8" : s.avg >= 6 ? "#ffd27a" : "#ff8a7a";
                return (
                  <HoldDelete key={s.id} hint={false} label="Eliminare questo allenamento?" onDelete={() => deleteSession({ data: { id: s.id } }).then(() => setNonce((n) => n + 1))}>
                    <Link to="/allenamento/$id" params={{ id: String(s.id) }} className={cx("aa-press flex items-center gap-3 rounded-xl px-2 py-2", index > 0 && "border-t border-white/[0.07]")}>
                      <div className="grid h-12 w-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-center leading-none">
                        <span className="font-display text-xl">{d.getDate()}</span>
                        <span className="text-[0.6rem] font-semibold text-muted">{d.toLocaleDateString("it-IT", { month: "short" })}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.86rem] font-semibold">{s.distanceM} m · {s.arrows} frecce{programById(s.program) ? ` · ${programById(s.program)?.title}` : ""}</p>
                        <p className="truncate text-[0.7rem] text-muted">{fmtWhen(s.startedAt)}{s.place ? ` · ${s.place}` : ""}</p>
                        {scored ? (
                          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                            <div className="aa-grow h-full rounded-full" style={{ width: `${Math.min(100, (s.avg / 10) * 100)}%`, background: good }} />
                          </div>
                        ) : null}
                      </div>
                      <div className="grid shrink-0 justify-items-end leading-none">
                        <span className="font-display text-[1.7rem] tabular-nums" style={{ color: good }}>{scored ? num(s.avg, 2) : "—"}</span>
                        <span className="text-[0.62rem] text-muted">{scored ? "media" : "senza punti"}</span>
                      </div>
                    </Link>
                  </HoldDelete>
                );
              })
            ) : (
              <p className="px-2 py-2 text-sm text-muted">Il quaderno è vuoto: il primo tiro comparirà qui.</p>
            )}
          </Card>
          {prefs.home.numbers ? (
            <div className="grid grid-cols-2 gap-2">
              <Link to="/statistiche" className="block"><Meter label="Precisione" value={data.all.precisePct} digits={1} suffix="%" /></Link>
              <Link to="/statistiche" className="block"><Meter label="Miglior media" value={data.all.bestAvg || null} digits={2} /></Link>
              <Link to="/statistiche" className="block"><Meter label="Frecce in tutto" value={data.all.arrows} /></Link>
              <Link to="/statistiche" className="block"><Meter label="Distanza più lunga" value={data.bestDistance} suffix=" m" /></Link>
            </div>
          ) : null}
          {prefs.home.arrows && data.lastShots.length ? (
            <Card>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="aa-home-label">Le ultime frecce</p>
                <Link to="/attrezzatura" aria-label="Personalizza frecce" className="aa-press grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-muted"><Glyph name="palette" size={16} /></Link>
              </div>
              <LastSummary shots={data.lastShots} />
              <LastArrows shots={data.lastShots} />
            </Card>
          ) : null}
          {/* note tue (piazzole, allenamenti, attrezzatura): restano nel tuo tiro, non nella compagnia */}
          {notes.data?.items.length ? (
            <div id="home-note" className="scroll-mt-24"><Card>
              <p className="aa-home-label">Note del quaderno</p>
              <ul className="mt-2 grid gap-2">
                {notes.data.items.map((item) => (
                  <li key={`${item.source}-${item.id}`} className="flex items-start gap-2">
                    <button
                      type="button"
                      aria-label="Segna come fatto"
                      className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line"
                      onClick={() => dismissNote({ data: { source: item.source, id: item.id } }).then(() => setNonce((n) => n + 1))}
                    >
                      <Glyph name="check" size={14} />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm">{item.text}</p>
                      <p className="text-xs text-muted">{item.where}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card></div>
          ) : null}
          {/* attrezzatura e premi dell'arciere: erano due riquadri fissi sotto il gioco */}
          <div id="home-attrezzatura" className="scroll-mt-24"><MainGearCard compact /></div>
          {duel.data ? <CoachCard form={duel.data.form} perks={duel.data.perks} lefty={Boolean(avatar.shown.lefty)} look={avatar.shown} /> : null}
        </>
      ),
    },
    progressi: prefs.home.journey || data.rank || showYearCard(new Date()) ? {
      title: "Progressi",
      summary: [`${data.weekArrows} frecce questa settimana`, data.streak.weeks ? `${data.streak.weeks} ${data.streak.weeks === 1 ? "settimana" : "settimane"} di fila` : "", data.rank ? `${data.rank.position}° su ${data.rank.of}` : ""].filter(Boolean).join(" · "),
      body: (
        <>
            {prefs.home.journey ? <JourneyCard totalArrows={data.all.arrows} weekArrows={data.weekArrows} streak={data.streak} /> : null}
            {showYearCard(new Date()) ? <YearCard year={recapYearFor(new Date())} /> : null}
            {data.rank ? (
              <Link to="/classifiche" search={{ vista: "allenamenti" }} className="block">
                <Card className="flex items-center gap-3">
                  <AppIcon name="podium" size={46} />
                  <div className="min-w-0 flex-1">
                    <p className="aa-home-label">Classifica del tuo tiro più frequente</p>
                    <p className="font-display text-[1.8rem] leading-none"><Count value={data.rank.position} />° <span className="text-lg text-muted">su {data.rank.of}</span></p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg">
                      <div className="aa-grow h-full rounded-full bg-accent" style={{ width: `${rankFill}%`, animationDelay: "280ms" }} />
                    </div>
                  </div>
                  <Glyph name="chevron" size={16} className="shrink-0 text-muted" />
                </Card>
              </Link>
            ) : null}
        </>
      ),
    } : undefined,
    compagnia: otherChallenges.length || data.goals.length ? {
      title: "Con la compagnia",
      summary: [otherChallenges.length ? `${otherChallenges.length} ${otherChallenges.length === 1 ? "sfida aperta" : "sfide aperte"}` : "", data.goals.length ? `${data.goals.length} ${data.goals.length === 1 ? "obiettivo" : "obiettivi"}` : ""].filter(Boolean).join(" · "),
      body: (
        <>
            {otherChallenges.length ? (
              <Link to="/sfide" className="block">
                <Card>
                  <p className="aa-home-label">Sfide aperte</p>
                  <ul className="mt-2 grid gap-2">
                    {otherChallenges.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{c.title}</span>
                        <span className="shrink-0 text-xs text-muted">{c.state === "accepted" ? "dentro" : c.state === "invited" ? "invito" : "aperta"} · scade {fmtDay(c.endsOn)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </Link>
            ) : null}
            {data.goals.length ? (
              <Link to="/obiettivi" className="block">
                <Card>
                  <p className="aa-home-label">Obiettivi</p>
                  <ul className="mt-2 grid gap-1 text-sm">
                    {data.goals.map((g) => <li key={g.id}>{g.title}{g.collective ? " · gruppo" : ""}</li>)}
                  </ul>
                </Card>
              </Link>
            ) : null}
        </>
      ),
    } : undefined,
  };
  return (
    <div className="aa-home aa-arrive grid gap-3">
      <Rise i={0}>
        <div className="grid gap-2">
          {/* sul telefono il gioco va da bordo a bordo e sale fino sotto la barra in alto */}
          <div className="-mx-4 -mt-6 md:mx-0 md:mt-0">
          <GameGuard>
          <HomeGame
            bleed
            /* il gioco si allunga: continua il terreno e i pulsanti ci stanno sopra senza coprire il tiro */
            apron={
              <>
            {/* solo l'icona per vestire l'arciere, piccola, sotto i suoi piedi: non copre la figura */}
            <div className="aa-home-palette flex h-8 items-center pl-[5%]">
              <Link to="/avatar" aria-label="Personalizza l'arciere e l'ambientazione" className="aa-bell grid h-8 w-8 place-items-center rounded-full shadow-[0_4px_10px_-4px_rgba(0,0,0,0.7)]">
                <Glyph name="palette" size={15} />
              </Link>
            </div>
            {/* azione principale: lo stesso avvio di sempre del tiro rapido */}
            <Link to="/allenamento" search={{ avvia: "rapido" }} className="aa-cta aa-press flex min-h-[58px] items-center gap-3 rounded-2xl px-3 text-left">
              <AppIcon name="bolt" size={44} enamel="ivory" />
              <span className="min-w-0 flex-1"><b className="block truncate font-display text-[1.45rem] uppercase leading-none tracking-wide">Tiro rapido</b><span className="block truncate text-[0.74rem] font-semibold opacity-85">Registra le frecce di oggi</span></span>
              <Glyph name="chevron" size={18} className="shrink-0 opacity-80" />
            </Link>
            <div className="grid grid-cols-2 gap-2">
              <Plaque to="/allenamento" search={{ avvia: "foto" }} icon="camera" label="Da foto" sub="Leggi il bersaglio" />
              <Plaque to="/segnapunti" icon="scorecard" label="Segnapunti" sub="Punti con gli amici" />
            </div>
            {/* statistiche con l'attività del mese: uscite, frecce, media (dati reali) */}
            <Link to="/statistiche" className="aa-plaque aa-stats-bar aa-press flex min-h-[52px] items-center gap-2 rounded-2xl px-2.5 text-left">
              <AppIcon name="chart" size={32} enamel="ivory" />
              <span className="min-w-0 shrink-0">
                <b className="aa-plaque-title block font-display text-[1.02rem] leading-none">Statistiche</b>
                <span className="aa-plaque-sub block text-[0.62rem]">questo mese</span>
              </span>
              <span className="ml-auto grid grid-cols-3 divide-x divide-white/10">
                <MiniStat icon="footprints" value={String(data.month.sessions)} label="uscite" />
                <MiniStat icon="arrow" value={num(data.month.arrows)} label="frecce" />
                <MiniStat icon="trend" value={data.month.arrows ? data.month.avg.toFixed(2).replace(".", ",") : "—"} label="media" />
              </span>
              <Glyph name="chevron" size={14} className="aa-tone-hi shrink-0 opacity-80" />
            </Link>
              </>
            }
            look={avatar.shown}
            form={duel.data?.form ?? null}
            perks={activePerks}
            banner={duel.data?.company.color}
            info={
              /* in alto a sinistra la prossima gara a cui hai detto «Ci vado» (o la sfida in cui sei dentro); senza, il blocco di oggi */
              upcoming ? (
                <Link
                  data-ui
                  to={upcoming.to as "/"}
                  hash={upcoming.hash}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="aa-hud aa-day aa-press pointer-events-auto grid max-w-[13.5rem] justify-items-start gap-0.5 rounded-2xl px-3 py-2"
                >
                  <p className="aa-day-date flex items-center gap-1.5 text-[0.66rem] font-semibold text-white/80"><Glyph name={upcoming.icon} size={12} className="aa-hud-ico shrink-0" />{upcoming.kicker}</p>
                  <h1 className="aa-day-title line-clamp-2 font-display text-[1.32rem] leading-[1.05] tracking-tight">{upcoming.title}</h1>
                  <p className="aa-day-last flex items-center gap-1.5 text-[0.7rem] leading-snug text-white/85"><Glyph name="calendar" size={12} className="aa-hud-ico shrink-0" /><span className="truncate">{upcoming.when}</span></p>
                  {activePerks.includes("corona") ? (
                    <p className="aa-day-extra mt-0.5 flex flex-wrap gap-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ffcf5a] px-2 py-0.5 text-[0.62rem] font-bold text-[#1a1408]"><Glyph name="trophy" size={11} /> Corona</span>
                    </p>
                  ) : null}
                </Link>
              ) : (
              <div className="aa-hud aa-day grid justify-items-start gap-0.5 rounded-2xl px-3 py-2">
                <p className="aa-day-date flex items-center gap-1.5 text-[0.68rem] font-semibold capitalize text-white/80"><Glyph name="calendar" size={12} className="aa-hud-ico" />{new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}</p>
                <h1 className="aa-day-title font-display text-[1.6rem] leading-none tracking-tight">Il tuo campo</h1>
                <p className="aa-day-last flex items-center gap-1.5 text-[0.72rem] leading-snug text-white/85"><Glyph name="history" size={12} className="aa-hud-ico shrink-0" />{data.since ? `Ultimo tiro ${data.since.n} ${data.since.unit === "h" ? (data.since.n === 1 ? "ora" : "ore") : data.since.n === 1 ? "giorno" : "giorni"} fa` : "Pronto per il primo tiro"}</p>
                {activePerks.includes("corona") ? (
                  <p className="aa-day-extra mt-0.5 flex flex-wrap gap-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ffcf5a] px-2 py-0.5 text-[0.62rem] font-bold text-[#1a1408]"><Glyph name="trophy" size={11} /> Corona</span>
                  </p>
                ) : null}
              </div>
              )
            }
          >
          </HomeGame>
          </GameGuard>
          </div>
        </div>
      </Rise>
      {/* la cosa da fare adesso, una per volta (la prossima gara è già in alto, nel gioco) */}
      {nowList.length ? (
        <Rise i={1}>
          <div className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 [scrollbar-width:none]" aria-label="Da fare adesso">
            {nowList.map((it, k) => (
              <div key={it.id} className="flex w-full shrink-0 snap-center items-center gap-3 rounded-2xl border border-[#7cf0a8]/35 bg-[#7cf0a8]/[0.06] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-[#7cf0a8]">Adesso{nowList.length > 1 ? ` · ${k + 1} di ${nowList.length}` : ""}</p>
                  <p className="truncate font-display text-[1.15rem] leading-tight">{it.title}</p>
                  <p className="text-[0.72rem] leading-snug text-muted">{it.text}</p>
                </div>
                {/* la serie non ha un pulsante: per allenarsi c'è già «Tiro rapido» qui sopra */}
                {it.id === "serie" ? null : it.id === "inviti" ? (
                  <Link to="/sfide" className="aa-press shrink-0 rounded-full border border-[#7cf0a8]/60 px-3 py-1.5 text-xs font-bold text-[#bff7d6]">{it.cta}</Link>
                ) : (
                  <button type="button" onClick={() => reveal("tiro", it.id === "note" ? "home-note" : "home-attrezzatura")} className="aa-press shrink-0 rounded-full border border-[#7cf0a8]/60 px-3 py-1.5 text-xs font-bold text-[#bff7d6]">{it.cta}</button>
                )}
              </div>
            ))}
          </div>
        </Rise>
      ) : null}
      {/* sotto: quattro gruppi che si aprono con un tocco (la Home ricorda quali tieni aperti e in che ordine).
          Dentro c'è tutto quello di prima; chiusi mostrano una riga di riassunto */}
      {order.map((gid, k) => {
        const g = groups[gid];
        if (!g) return null;
        return (
          <Rise key={gid} i={2 + k}>
            <HomeGroup id={gid} title={g.title} summary={g.summary} open={open[gid]} onToggle={() => setOpen({ ...open, [gid]: !open[gid] })} action={g.action} sorting={sorting} onMove={(dir) => setOrder(moveGroup(order, gid, dir))}>
              {g.body}
            </HomeGroup>
          </Rise>
        );
      })}
      <button type="button" onClick={() => setSorting((v) => !v)} className="aa-press mx-auto mt-1 rounded-full px-3 py-2 text-xs font-semibold text-muted">{sorting ? "Fatto: tengo quest'ordine" : "Cambia l'ordine dei gruppi"}</button>
    </div>
  );
}

/** Un gruppo della Home: chiuso mostra titolo e riassunto in una riga, aperto tutto il contenuto. */
function HomeGroup({ id, title, summary, open, onToggle, action, sorting, onMove, children }: { id: string; title: string; summary: string; open: boolean; onToggle: () => void; action?: ReactNode; sorting: boolean; onMove: (dir: 1 | -1) => void; children: ReactNode }) {
  return (
    <section className="aa-home-group">
      <header className={cx(!open && "rounded-2xl border border-line bg-white/[0.03] !px-3 py-2.5", "!items-center")}>
        <button type="button" aria-expanded={open} aria-controls={`home-gruppo-${id}`} onClick={onToggle} className="aa-press flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="min-w-0 flex-1">
            <h2 className="!text-[1.3rem]">{title}</h2>
            {!open ? <span className="mt-1 block truncate text-[0.72rem] text-muted">{summary}</span> : null}
          </span>
          {sorting ? null : <Glyph name="chevron" size={16} className={cx("shrink-0 text-muted transition-transform", open && "rotate-90")} />}
        </button>
        {sorting ? (
          <span className="flex shrink-0 gap-1">
            <button type="button" aria-label={`Sposta ${title} più su`} onClick={() => onMove(-1)} className="aa-press grid h-9 w-9 place-items-center rounded-full bg-white/[0.08] text-base font-bold">↑</button>
            <button type="button" aria-label={`Sposta ${title} più giù`} onClick={() => onMove(1)} className="aa-press grid h-9 w-9 place-items-center rounded-full bg-white/[0.08] text-base font-bold">↓</button>
          </span>
        ) : open ? action : null}
      </header>
      {open ? <div id={`home-gruppo-${id}`} className="grid gap-[0.6rem]">{children}</div> : null}
    </section>
  );
}

function Count({ value, digits = 0, suffix = "" }: { value: number; digits?: number; suffix?: string }) {
  const shown = useCount(value);
  return <>{num(digits ? shown : Math.round(shown), digits)}{suffix}</>;
}

function Meter({ label, value, digits = 0, suffix = "", color }: { label: string; value: number | null; digits?: number; suffix?: string; color?: string }) {
  return (
    <div className="aa-kpi aa-tile h-full" style={color ? ({ "--kpi": color } as CSSProperties) : undefined}>
      <p className="line-clamp-2 min-h-[2.1em] text-[0.68rem] font-semibold leading-tight text-muted">{label}</p>
      <p className="mt-1 font-display text-[1.45rem] tabular-nums leading-none">{value == null ? "—" : <Count value={value} digits={digits} suffix={suffix} />}</p>
    </div>
  );
}

/** Giorni che mancano a una data (AAAA-MM-GG), contati sul calendario di Roma. */
function daysTo(day: string) {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Rome" }));
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86_400_000);
}

function fmtDay(day: string) {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
}

/** «mancano 3 giorni», «domani», «oggi» */
function countdownText(day: string) {
  const n = daysTo(day);
  if (n == null) return "";
  return n <= 0 ? "oggi" : n === 1 ? "domani" : `mancano ${n} giorni`;
}

/** A dicembre e a gennaio: il proprio anno in numeri, da condividere (a gennaio quello appena chiuso). */
function YearCard({ year }: { year: number }) {
  return (
    <Link to="/riepilogo" search={{ vista: "anno" }} className="block">
      <Card className="flex items-center gap-3">
        <AppIcon name="calendar" size={46} />
        <div className="min-w-0 flex-1">
          <p className="aa-home-label">Il tuo {year}</p>
          <p className="text-sm">Frecce, gare e progressi dell'anno, da condividere.</p>
        </div>
        <Glyph name="chevron" size={18} className="shrink-0 text-muted" />
      </Card>
    </Link>
  );
}
