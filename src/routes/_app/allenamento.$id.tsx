import { sessionTime } from "@/lib/arcieri/session-time";
import { createFileRoute, Link } from "@tanstack/react-router";
import { StatusMark } from "@/components/icons";
import { useRef, useState } from "react";
import { tagsOf } from "@/lib/arcieri/arrow-tags";
import { ArrowPicker, type ArrowSet } from "@/components/arrow-picker";
import { Glyph } from "@/components/icons";
import { deleteSession, getSession, saveSession } from "@/lib/arcieri/training.api";
import { faceById, fmtAvg, summarize, aimAngleLabel, aimTargetLabel, sagomaMaxOf, keypad, ringPoint, scoreAtRadius, type AimAngle, type AimTarget, type Face } from "@/lib/arcieri/scoring";
import { fmtClock, fmtWhen } from "@/lib/arcieri/time";
import { BOWS, DISCIPLINES, DISTANCES, bowLabel, disciplineLabel } from "@/lib/arcieri/labels";
import { BODIES, PROGRAMS, programById } from "@/lib/arcieri/program";
import { useLoad } from "@/lib/arcieri/use-load";
import { listEquipment, listSetups } from "@/lib/arcieri/club.api";
import { Button, Card, ErrorNote, Field, Loading, PageHead, Select, TextArea, TextInput } from "@/components/kit";
import { TargetFace } from "@/components/target-face";
import { ShotLab } from "@/components/shot-lab";
import { SagomaLab } from "@/components/sagoma-lab";
import { BoarTarget } from "@/components/boar-target";
import { AimPick } from "@/components/aim-pick";
import { CoachNotes } from "@/components/coach-notes";
import { SessionRecap } from "@/components/session-recap";

export const Route = createFileRoute("/_app/allenamento/$id")({ component: Page });

function Page() {
  const { id } = Route.useParams();
  const numeric = Number(id);
  const [nonce, setNonce] = useState(0);
  const { data, error, loading } = useLoad(`session-${id}-${nonce}`, () => getSession({ data: { id: numeric } }));
  const [gone, setGone] = useState("");
  const [editing, setEditing] = useState(false);
  // allenamento senza frecce sul bersaglio: il bersaglio si apre solo se lo chiedi
  const [marking, setMarking] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;
  const face = faceById(data.session.face);
  const tally = summarize(data.shots, face.max);
  const plan = programById(data.session.program);
  const prior = data.prior;
  const volume = Math.max(tally.arrows, data.session.arrowsDeclared ?? 0);
  const noShots = tally.arrows === 0;
  return (
    <div className="grid gap-3">
      <PageHead title={fmtWhen(data.session.startedAt)} lede={`${plan ? plan.title + " · " : ""}${data.session.distanceM} m · ${bowLabel(data.session.bowType, data.session.bowCustom)} · ${disciplineLabel(data.session.discipline)}${data.session.aimTarget ? ` · ${aimTargetLabel(data.session.aimTarget)} · ${aimAngleLabel(data.session.aimAngle)}` : ""}`} />
      <div className="grid grid-cols-3 gap-2 text-center">
        {noShots ? (
          <>
            <Card className="p-3"><p className="text-xs text-muted">Frecce</p><p className="font-display text-3xl tabular-nums">{volume}</p></Card>
            <Card className="p-3"><p className="text-xs text-muted">Punti</p><p className="font-display text-3xl tabular-nums">—</p></Card>
          </>
        ) : (
          <>
            <Card className="p-3"><p className="text-xs text-muted">Media</p><p className="font-display text-3xl tabular-nums">{fmtAvg(tally.avg)}</p></Card>
            <Card className="p-3"><p className="text-xs text-muted">Punti</p><p className="font-display text-3xl tabular-nums">{tally.points}</p></Card>
          </>
        )}
        <Card className="p-3"><p className="text-xs text-muted">Tempo</p><p className="font-display text-3xl tabular-nums">{fmtClock(sessionTime(data.session))}</p></Card>
      </div>
      {!noShots && volume > tally.arrows ? (
        <p className="text-sm text-muted">Frecce tirate: {volume}, di cui {tally.arrows} segnate sul bersaglio. Media e punti contano solo quelle segnate.</p>
      ) : null}
      {editing ? (
        <Editor
          session={data.session}
          own={Boolean(data.own)}
          shots={data.shots}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setNonce((n) => n + 1);
          }}
        />
      ) : noShots && !marking ? (
        <NoTarget session={data.session} onMark={() => setMarking(true)} onSaved={() => setNonce((n) => n + 1)} />
      ) : (
        <Volleys
          session={data.session}
          initial={data.shots}
          tags={tagsOf(data.arrowSpecs ?? "")}
          arrowSpecs={data.arrowSpecs ?? ""}
          arrowSets={data.arrowSets ?? []}
          face={face}
          sagoma={data.session.face.startsWith("sagoma")}
          onSaved={() => setNonce((n) => n + 1)}
        />
      )}
      {data.own && !editing ? (
        <SessionRecap
          id={numeric}
          endedAt={data.session.endedAt ?? null}
          past={data.past ?? []}
          now={{ arrows: tally.arrows, volume, avg: tally.avg, points: tally.points, distanceM: data.session.distanceM, faceLabel: face.label, startedAt: data.session.startedAt }}
        />
      ) : null}
      {plan && !editing ? (
        <Card>
          <p className="text-xs uppercase tracking-wide text-muted">Rispetto alle sessioni precedenti</p>
          {prior && prior.arrows ? (
            <p className="mt-1 text-sm">
              Media {fmtAvg(tally.avg)} contro {fmtAvg(prior.avg)} del {prior.startedAt.slice(0, 10)}
              {tally.arrows === prior.arrows ? ", stesso numero di frecce." : ` (${tally.arrows} frecce contro ${prior.arrows}).`}
              {" "}Il volume non è stato alzato dal programma.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted">Prima sessione di questo tipo. La prossima parte da qui, non da un carico più alto.</p>
          )}
          {data.session.body ? <p className="mt-2 text-sm text-muted">Stato: {data.session.body}.</p> : null}
        </Card>
      ) : null}
      {data.session.targetPhoto && !editing ? <img src={data.session.targetPhoto} alt="Rosata della sessione" className="w-full rounded-2xl border border-line object-cover" /> : null}
      {data.own && !editing ? <CoachNotes sessionId={numeric} /> : null}
      <Link to="/allenamento" search={{ vista: "storico" }}><Button variant="ghost" className="w-full">Storico</Button></Link>
      {!editing ? <Button onClick={() => setEditing(true)}>Modifica dati</Button> : null}
      <Link to="/allenamento" search={{ id: numeric }}><Button variant="ghost" className="w-full">Correggi frecce</Button></Link>
      <Button
        variant="danger"
        onClick={() => {
          if (!confirm("Eliminare questo allenamento?")) return;
          deleteSession({ data: { id: numeric } })
            .then(() => setGone("Eliminato."))
            .catch((e: unknown) => setGone(e instanceof Error ? e.message : "Errore"));
        }}
      >
        Elimina
      </Button>
      {gone ? <p className="text-sm">{gone}</p> : null}
    </div>
  );
}

type Session = Awaited<ReturnType<typeof getSession>>["session"];
type Shot = Omit<Awaited<ReturnType<typeof getSession>>["shots"][number], "tag" | "set"> & { tag?: number | null; set?: number | null };

/** i dati dell'allenamento così come sono, da rimandare al salvataggio cambiando solo quello che serve */
function baseData(session: Session) {
  return {
    clientKey: session.clientKey,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    place: session.place,
    distanceM: session.distanceM,
    discipline: session.discipline,
    bowType: session.bowType,
    bowCustom: session.bowCustom,
    face: session.face,
    setupId: session.setupId,
    arrowsPerEnd: session.arrowsPerEnd,
    endsPlanned: session.endsPlanned,
    blocksPlanned: session.blocksPlanned,
    weather: session.weather,
    feeling: session.feeling,
    rating: session.rating,
    notes: session.notes,
    durationMs: session.durationMs,
    timerLimitMs: session.timerLimitMs,
    endLimitMs: session.endLimitMs,
    gearSnapshot: session.gearSnapshot,
    stringNote: session.stringNote,
    program: session.program,
    body: session.body,
    dispersion: session.dispersion,
    errors: session.errors,
    targetPhoto: session.targetPhoto,
    aimTarget: session.aimTarget || "padiglione",
    aimAngle: session.aimAngle || "frontale",
  };
}

/**
 * Allenamento senza frecce sul bersaglio: va bene così. Si possono segnare dopo,
 * oppure salvare (o cambiare) solo quante frecce sono state tirate.
 */
function NoTarget({ session, onMark, onSaved }: { session: Session; onMark: () => void; onSaved: () => void }) {
  const planned = session.arrowsPerEnd * session.endsPlanned * session.blocksPlanned;
  const declared = session.arrowsDeclared;
  const [count, setCount] = useState(String(declared ?? planned));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const n = Math.round(Number(count));
  const changed = n !== declared;

  async function save() {
    setErr("");
    if (!Number.isFinite(n) || n < 1 || n > 60000) {
      setErr("Metti quante frecce hai tirato, da 1 a 60000.");
      return;
    }
    setBusy(true);
    try {
      await saveSession({ data: { ...baseData(session), arrowsDeclared: n, shots: [] } });
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="grid gap-3">
      {declared ? (
        <p className="text-sm">
          <b>{declared} {declared === 1 ? "freccia tirata" : "frecce tirate"}</b>, senza punti. Contano per esperienza, classifiche e riepiloghi; la media resta quella delle frecce segnate sul bersaglio.
        </p>
      ) : (
        <p className="text-sm">Nessuna freccia sul bersaglio. Va bene anche così: puoi salvare solo quante frecce hai tirato.</p>
      )}
      <Field label={declared ? "Frecce tirate" : `Frecce tirate (il piano ne prevede ${planned})`}>
        <div className="flex gap-2">
          <TextInput inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ""))} className="flex-1" />
          <Button disabled={busy || !changed} onClick={() => void save()}>{busy ? "Salvo..." : declared ? "Cambia" : "Salva"}</Button>
        </div>
      </Field>
      {err ? <ErrorNote text={err} /> : null}
      <Button variant="ghost" onClick={onMark}>Segna le frecce sul bersaglio</Button>
    </Card>
  );
}

function Volleys({
  session,
  initial,
  tags,
  arrowSpecs,
  arrowSets,
  face,
  sagoma,
  onSaved,
}: {
  session: Session;
  initial: Shot[];
  tags: number[];
  arrowSpecs: string;
  arrowSets: ArrowSet[];
  face: Face;
  sagoma: boolean;
  onSaved: () => void;
}) {
  const keys = keypad(face);
  const [shots, setShots] = useState<Shot[]>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const groups = new Map<string, Shot[]>();
  for (let block = 0; block < Math.max(1, session.blocksPlanned); block += 1) {
    for (let end = 0; end < Math.max(1, session.endsPlanned); end += 1) groups.set(`${block}-${end}`, []);
  }
  for (const shot of shots) {
    const key = `${shot.block}-${shot.end}`;
    groups.set(key, [...(groups.get(key) ?? []), shot]);
  }

  // i salvataggi vanno in coda: se tocchi o sposti più frecce di fila nessuna modifica si perde
  const saving = useRef(false);
  const queued = useRef<{ next: Shot[]; plan?: { endsPlanned: number; blocksPlanned: number } } | null>(null);
  const planRef = useRef({ endsPlanned: session.endsPlanned, blocksPlanned: session.blocksPlanned });
  const [pick, setPick] = useState<number | null>(null);

  async function save(next: Shot[], plan?: { endsPlanned: number; blocksPlanned: number }) {
    if (plan) planRef.current = plan;
    await saveSession({
      data: {
        ...baseData(session),
        endsPlanned: planRef.current.endsPlanned,
        blocksPlanned: planRef.current.blocksPlanned,
        shots: next,
      },
    });
  }

  async function commit(next: Shot[], plan?: { endsPlanned: number; blocksPlanned: number }) {
    setShots(next);
    if (saving.current) {
      queued.current = { next, plan: plan ?? queued.current?.plan };
      return;
    }
    saving.current = true;
    setBusy(true);
    setErr("");
    try {
      await save(next, plan);
      while (queued.current) {
        const q = queued.current;
        queued.current = null;
        await save(q.next, q.plan);
      }
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Volée non salvata: riprova.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  /** Tocco su un punto vuoto del bersaglio: nuova freccia nella prima volée con posto libero. */
  function addAt(nx: number, ny: number) {
    const open0 = open ? open.split("-").map(Number) : null;
    let slot = open0 ? (() => {
      const [block, end] = open0;
      const used = new Set(shots.filter((x) => x.block === block && x.end === end).map((x) => x.arrow));
      if (used.size >= session.arrowsPerEnd) return null;
      let arrow = 0;
      while (used.has(arrow)) arrow += 1;
      return { block, end, arrow };
    })() : null;
    let plan: { endsPlanned: number; blocksPlanned: number } | undefined;
    if (!slot) slot = freeSlots(shots, { ...session, ...planRef.current })[0] ?? null;
    if (!slot) {
      plan = { endsPlanned: planRef.current.endsPlanned + 1, blocksPlanned: planRef.current.blocksPlanned };
      slot = freeSlots(shots, { ...session, ...plan })[0] ?? null;
    }
    if (!slot) return;
    const hit = scoreAtRadius(face, Math.hypot(nx, ny));
    if (navigator.vibrate) navigator.vibrate(10);
    void commit([...shots, { ...slot, score: hit.miss ? 0 : hit.score, isX: hit.isX, miss: hit.miss, nx, ny }], plan);
  }

  function paint(index: number, score: number, isX: boolean, miss: boolean, nx: number, ny: number, done: boolean) {
    const next = shots.map((item, i) => (i === index ? { ...item, score: miss ? 0 : score, isX: miss ? false : isX, miss, nx, ny } : item));
    setShots(next);
    if (done) void commit(next);
  }

  function relocate(index: number, nx: number, ny: number, done: boolean) {
    const hit = scoreAtRadius(face, Math.hypot(nx, ny));
    paint(index, hit.score, hit.isX, hit.miss, nx, ny, done);
  }

  function setArrow(shot: Shot, score: number, isX: boolean, miss: boolean) {
    const spot = ringPoint(face, score, isX, miss, shot.block * 100 + shot.end * 10 + shot.arrow);
    const index = shots.findIndex((item) => item.block === shot.block && item.end === shot.end && item.arrow === shot.arrow);
    if (index < 0) return;
    paint(index, score, isX, miss, spot.nx, spot.ny, true);
  }

  function addArrow(block: number, end: number) {
    const used = new Set(shots.filter((shot) => shot.block === block && shot.end === end).map((shot) => shot.arrow));
    let arrow = 0;
    while (used.has(arrow)) arrow += 1;
    if (arrow >= 24) return;
    void commit([...shots, { block, end, arrow, score: 0, isX: false, miss: true, nx: null, ny: null }]);
  }

  /** Le frecce di una foto vanno nella prima volée libera (o nella prossima vuota); a piano pieno se ne aggiunge una. Quelle in più continuano nella volée dopo. */
  function photoVolley(cur: Shot[], plan: { endsPlanned: number; blocksPlanned: number }, hits: { nx: number; ny: number; score: number; isX: boolean; miss: boolean }[], fresh: boolean): { shots: Shot[]; plan: { endsPlanned: number; blocksPlanned: number } } {
    let p = plan;
    let free = freeSlots(cur, { ...session, ...p });
    if (fresh) {
      const busy = new Set(cur.map((x) => `${x.block}:${x.end}`));
      free = free.filter((slot) => !busy.has(`${slot.block}:${slot.end}`));
    }
    if (!free.length) {
      p = p.endsPlanned < 60 ? { ...p, endsPlanned: p.endsPlanned + 1 } : { ...p, blocksPlanned: p.blocksPlanned + 1 };
      free = freeSlots(cur, { ...session, ...p });
      if (fresh) {
        const busy = new Set(cur.map((x) => `${x.block}:${x.end}`));
        free = free.filter((slot) => !busy.has(`${slot.block}:${slot.end}`));
      }
    }
    const first = free[0];
    if (first) free = free.filter((slot) => slot.block === first.block && slot.end === first.end);
    const added = hits.slice(0, free.length).map((hit, index) => ({
      ...free[index],
      score: hit.miss ? 0 : hit.score,
      isX: hit.isX,
      miss: hit.miss,
      nx: hit.nx,
      ny: hit.ny,
    }));
    const out = { shots: [...cur, ...added], plan: p };
    // più frecce di quante ne restano nella volée: le altre vanno nella volée dopo
    return added.length && added.length < hits.length ? photoVolley(out.shots, out.plan, hits.slice(added.length), true) : out;
  }

  function dropArrow(shot: Shot) {
    void commit(shots.filter((item) => !(item.block === shot.block && item.end === shot.end && item.arrow === shot.arrow)));
  }

  return (
    <>
      <p className="text-sm text-muted">Tocca il bersaglio per aggiungere una freccia, tocca una freccia per darle il numero o toglierla, tienila e trascinala per spostarla.</p>
      {sagoma ? (
        <BoarTarget
          max={sagomaMaxOf(session.face)}
          shots={shots}
          onMove={(index, score, miss, nx, ny, done) => paint(index, score, false, miss, nx, ny, done)}
        />
      ) : (
        <TargetFace face={face} shots={shots} onMove={relocate} onHit={addAt} onPick={(i) => setPick(i)} picked={pick} color="#e07a2f" numbers />
      )}
      {pick != null && shots[pick] ? (
        <Card className="aa-rise grid gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              Volée {shots[pick].end + 1} · freccia {shots[pick].arrow + 1} · {shots[pick].miss ? "M" : shots[pick].isX ? "X" : shots[pick].score}
              {shots[pick].tag != null ? ` · n.${shots[pick].tag}${shots[pick].set != null ? ` (${arrowSets.find((a) => a.id === shots[pick].set)?.name ?? "serie"})` : ""}` : ""}
            </p>
            <button type="button" aria-label="Chiudi" className="grid h-9 w-9 place-items-center rounded-full bg-white/5" onClick={() => setPick(null)}><Glyph name="close" size={16} /></button>
          </div>
          <p className="text-xs text-muted">Quale freccia della tua attrezzatura era?{arrowSets.length > 1 ? " Scegli prima la serie (colore delle penne)." : ""}</p>
          <ArrowPicker
            sets={arrowSets}
            setId={shots[pick].set ?? null}
            tag={shots[pick].tag ?? null}
            fallbackTags={tags}
            used={(setId) => shots.filter((x, i) => i !== pick && x.block === shots[pick].block && x.end === shots[pick].end && (x.set ?? null) === setId && x.tag != null).map((x) => x.tag as number)}
            onPick={(setId, tag) => {
              const next = shots.map((x, i) => (i === pick ? { ...x, set: tag == null ? null : setId, tag } : x));
              setPick(null);
              void commit(next);
            }}
          />
          <button type="button" className="justify-self-start rounded-xl border border-line px-3 py-2 text-sm" onClick={() => { const shot = shots[pick]; setPick(null); dropArrow(shot); }}>Togli questa freccia</button>
        </Card>
      ) : null}
      {shots.length > session.arrowsPerEnd * session.endsPlanned * session.blocksPlanned ? (
        <div className="grid gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm">
          <p><StatusMark state="warn" />Ci sono {shots.length} frecce ma il piano ne prevede {session.arrowsPerEnd * session.endsPlanned * session.blocksPlanned} ({session.arrowsPerEnd} × {session.endsPlanned} volée × {session.blocksPlanned} bersagli).</p>
          <Button disabled={busy} onClick={() => void commit(fitToPlan(shots, session.arrowsPerEnd, session.endsPlanned, session.blocksPlanned))}>Tieni solo le prime {session.arrowsPerEnd * session.endsPlanned * session.blocksPlanned}</Button>
        </div>
      ) : null}
      {sagoma ? <Card><SagomaLab animal="cinghiale" shots={shots} /></Card> : null}
      {sagoma ? null : <ShotLab
        arrowSpecs={arrowSpecs}
        arrowSets={arrowSets}
        face={face}
        shots={shots}
        volleyLabel={(() => { const first = freeSlots(shots, session)[0]; return `volée ${first ? first.block * session.endsPlanned + first.end + 1 : session.endsPlanned * session.blocksPlanned + 1}`; })()}
        expected={(() => { const free = freeSlots(shots, session); const first = free[0]; return first ? free.filter((x) => x.block === first.block && x.end === first.end).length : session.arrowsPerEnd; })()}
        onPhoto={sagoma ? undefined : (hits) => {
          const next = photoVolley(shots, { endsPlanned: session.endsPlanned, blocksPlanned: session.blocksPlanned }, hits, false);
          void commit(next.shots, next.plan);
        }}
        onPhotoBatch={sagoma ? undefined : (volleys) => {
          let cur = shots;
          let plan = { endsPlanned: session.endsPlanned, blocksPlanned: session.blocksPlanned };
          volleys.forEach((hits, i) => {
            const next = photoVolley(cur, plan, hits, i > 0);
            cur = next.shots;
            plan = next.plan;
          });
          void commit(cur, plan);
        }}
      />}
      <Card>
        <div data-hold-actions="">
          <p className="mb-2 text-sm text-muted">Tocca una volée per correggere le frecce. Il punteggio e le statistiche si aggiornano subito.</p>
          <ul className="grid gap-2 text-sm">
            {[...groups.entries()].map(([key, rows]) => {
              const [block, end] = key.split("-").map(Number);
              const on = open === key;
              const total = rows.reduce((sum, shot) => sum + shot.score, 0);
              return (
                <li key={key} className="grid gap-2">
                  <button type="button" onClick={() => setOpen(on ? null : key)} className="flex min-h-11 items-center justify-between gap-2 text-left">
                    <span>Volée {end + 1}{session.blocksPlanned > 1 ? ` · bersaglio ${block + 1}` : ""}</span>
                    <span className="tabular-nums">{rows.length ? `${rows.map((shot) => (shot.miss ? "M" : shot.isX ? "X" : shot.score)).join(" ")} = ${total}` : "vuota"}</span>
                  </button>
                  {on ? (
                    <div className="grid gap-2 pb-1">
                      {rows.sort((a, b) => a.arrow - b.arrow).map((shot) => (
                        <div key={shot.arrow} className="flex flex-wrap gap-1">
                          {keys.map((item) => {
                            const chosen = shot.miss ? item.miss : item.isX ? shot.isX : !shot.isX && !shot.miss && shot.score === item.score;
                            return (
                              <button key={item.label} type="button" disabled={busy} onClick={() => setArrow(shot, item.score, item.isX, item.miss)} className={`h-10 min-w-10 rounded-lg border text-sm font-semibold ${chosen ? "border-accent bg-accent text-accent-fg" : "border-line"}`}>{item.label}</button>
                            );
                          })}
                          <button type="button" disabled={busy} onClick={() => dropArrow(shot)} className="h-10 rounded-lg border border-line px-2 text-sm">Togli</button>
                        </div>
                      ))}
                      <button type="button" disabled={busy} onClick={() => addArrow(block, end)} className="h-10 rounded-lg border border-dashed border-line text-sm">Aggiungi freccia</button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {err ? <ErrorNote text={err} /> : null}
          {session.notes ? <p className="mt-3 text-sm text-muted">{session.notes}</p> : null}
          {session.feeling ? <p className="mt-2 text-sm">Sensazioni: {session.feeling}</p> : null}
          {session.dispersion ? <p className="mt-2 text-sm">Dispersione: {session.dispersion}</p> : null}
          {session.errors ? <p className="mt-2 text-sm">Errori: {session.errors}</p> : null}
          {session.gearSnapshot ? (
            <Link to="/attrezzatura" className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-hair bg-white/[0.04] px-2.5 py-1 text-xs text-muted">
              <Glyph name="bag" size={13} /> {session.gearSnapshot}
            </Link>
          ) : null}
        </div>
      </Card>
    </>
  );
}

function clockParts(iso: string | null) {
  if (!iso) return { day: "", time: "" };
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

function stamp(day: string, time: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match || !clock) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(clock[1]), Number(clock[2]), 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function countOf(raw: string, fallback: number, max: number) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(max, n);
}

/** Posti liberi del piano (bersaglio, volée, freccia), in ordine. */
function freeSlots(shots: Shot[], session: { arrowsPerEnd: number; endsPlanned: number; blocksPlanned: number }) {
  const used = new Set(shots.map((s) => `${s.block}:${s.end}:${s.arrow}`));
  const out: { block: number; end: number; arrow: number }[] = [];
  for (let block = 0; block < Math.max(1, session.blocksPlanned); block += 1)
    for (let end = 0; end < Math.max(1, session.endsPlanned); end += 1)
      for (let arrow = 0; arrow < Math.max(1, session.arrowsPerEnd); arrow += 1)
        if (!used.has(`${block}:${end}:${arrow}`)) out.push({ block, end, arrow });
  return out;
}

/** Rimette le frecce in fila nel piano nuovo; quelle oltre il piano vengono tolte. */
function fitToPlan(shots: Shot[], per: number, ends: number, blocks: number) {
  const ordered = [...shots].sort((a, b) => a.block - b.block || a.end - b.end || a.arrow - b.arrow);
  const perBlock = per * ends;
  return ordered.slice(0, perBlock * blocks).map((shot, i) => ({ ...shot, block: Math.floor(i / perBlock), end: Math.floor((i % perBlock) / per), arrow: i % per }));
}

function Editor({
  session,
  own,
  shots,
  onClose,
  onSaved,
}: {
  session: Session;
  own: boolean;
  shots: Shot[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const start = clockParts(session.startedAt);
  const end = clockParts(session.endedAt);
  const [day, setDay] = useState(start.day);
  const [from, setFrom] = useState(start.time);
  const [to, setTo] = useState(end.time);
  const [place, setPlace] = useState(session.place);
  const [distance, setDistance] = useState(String(session.distanceM));
  const [bow, setBow] = useState(session.bowType);
  const [bowCustom, setBowCustom] = useState(session.bowCustom);
  const [discipline, setDiscipline] = useState(session.discipline);
  const [aimTarget, setAimTarget] = useState<AimTarget>(session.aimTarget === "sagoma" || session.aimTarget === "piattello" || session.aimTarget === "altro" ? session.aimTarget : "padiglione");
  const [aimAngle, setAimAngle] = useState<AimAngle>(session.aimAngle === "alto" || session.aimAngle === "basso" || session.aimAngle === "destra" || session.aimAngle === "sinistra" || session.aimAngle === "lato" ? session.aimAngle : "frontale");
  const [face, setFace] = useState(session.face || "wa10");
  const [arrowsPerEnd, setArrowsPerEnd] = useState(String(session.arrowsPerEnd));
  const [endsPlanned, setEndsPlanned] = useState(String(session.endsPlanned));
  const [blocksPlanned, setBlocksPlanned] = useState(String(session.blocksPlanned));
  const [weather, setWeather] = useState(session.weather);
  const [feeling, setFeeling] = useState(session.feeling);
  const [rating, setRating] = useState(session.rating == null ? "" : String(session.rating));
  const [notes, setNotes] = useState(session.notes);
  const [program, setProgram] = useState(session.program);
  const [body, setBody] = useState(session.body);
  const [dispersion, setDispersion] = useState(session.dispersion);
  const [errors, setErrors] = useState(session.errors);
  // frecce tirate senza segnarle sul bersaglio: il campo c'è se sono già dichiarate o se non ce n'è nessuna segnata
  const askDeclared = session.arrowsDeclared != null || shots.length === 0;
  const [declared, setDeclared] = useState(session.arrowsDeclared == null ? "" : String(session.arrowsDeclared));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // attrezzatura dell'allenamento: si può passare a un'altra configurazione (anche a quella nuova)
  const [setupId, setSetupId] = useState<number | null>(session.setupId);
  const setups = useLoad(own ? "ed-setups" : "ed-setups-none", () => (own ? listSetups() : Promise.resolve([])));
  const gearList = useLoad(own ? "ed-gear" : "ed-gear-none", () => (own ? listEquipment() : Promise.resolve([])));
  const snapshotOf = (id: number | null) => {
    if (id === session.setupId) return session.gearSnapshot;
    const su = (setups.data ?? []).find((x) => x.id === id);
    const items = [su?.bowId, su?.arrowId].map((gid) => (gearList.data ?? []).find((g) => g.id === gid)).filter(Boolean);
    return items.map((g) => `${g?.name} ${g?.brand} ${g?.model}`.trim()).join(" · ");
  };

  async function save() {
    setErr("");
    const started = stamp(day, from);
    const ended = to ? stamp(day, to) : null;
    const meters = Number(distance.replace(",", "."));
    if (!started) {
      setErr("Data e ora di inizio non valgono.");
      return;
    }
    if (to && !ended) {
      setErr("Ora di fine non valida.");
      return;
    }
    if (ended && ended.getTime() <= started.getTime()) {
      setErr("La fine deve essere dopo l'inizio.");
      return;
    }
    if (!Number.isFinite(meters) || meters < 5 || meters > 200) {
      setErr("La distanza va da 5 a 200 metri.");
      return;
    }
    const durationMs = ended ? ended.getTime() - started.getTime() : session.durationMs;
    if (durationMs > 86_400_000) {
      setErr("Un allenamento può durare al massimo 24 ore.");
      return;
    }
    const declaredN = declared.trim() === "" ? null : Math.round(Number(declared));
    if (declaredN != null && (!Number.isFinite(declaredN) || declaredN < 1 || declaredN > 60000)) {
      setErr("Le frecce tirate vanno da 1 a 60000, oppure lascia vuoto.");
      return;
    }
    setBusy(true);
    try {
      await saveSession({
        data: {
          clientKey: session.clientKey,
          startedAt: started.toISOString(),
          endedAt: ended ? ended.toISOString() : session.endedAt,
          place,
          distanceM: meters,
          discipline,
          bowType: bow,
          bowCustom,
          face,
          setupId,
          arrowsPerEnd: countOf(arrowsPerEnd, session.arrowsPerEnd, 24),
          endsPlanned: countOf(endsPlanned, session.endsPlanned, 60),
          blocksPlanned: countOf(blocksPlanned, session.blocksPlanned, 40),
          weather,
          feeling,
          rating: rating === "" ? null : Number(rating),
          notes,
          durationMs,
          timerLimitMs: session.timerLimitMs,
          endLimitMs: session.endLimitMs,
          gearSnapshot: snapshotOf(setupId),
          stringNote: session.stringNote,
          program,
          body,
          dispersion,
          errors,
          targetPhoto: session.targetPhoto,
          aimTarget,
          aimAngle,
          ...(askDeclared ? { arrowsDeclared: declaredN } : {}),
          shots: fitToPlan(shots, countOf(arrowsPerEnd, session.arrowsPerEnd, 24), countOf(endsPlanned, session.endsPlanned, 60), countOf(blocksPlanned, session.blocksPlanned, 40)),
        },
      });
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Salvataggio non riuscito.");
      setBusy(false);
    }
  }

  return (
    <Card className="grid gap-3">
      <p className="text-sm text-muted">Questi dati sono quelli letti da classifiche, statistiche, calendario e squadra.</p>
      <Field label="Data"><TextInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Dalle"><TextInput type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Alle"><TextInput type="time" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label="Luogo"><TextInput value={place} onChange={(e) => setPlace(e.target.value)} /></Field>
      <Field label="Distanza (m)">
        <div className="flex flex-wrap gap-2">
          {DISTANCES.map((d) => (
            <button key={d} type="button" className={`min-h-11 rounded-full border px-3 ${Number(distance) === d ? "border-accent bg-accent text-accent-fg" : "border-line"}`} onClick={() => setDistance(String(d))}>{d}</button>
          ))}
        </div>
        <TextInput className="mt-2" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />
      </Field>
      <Field label="Arco">
        <Select value={bow} onChange={(e) => setBow(e.target.value)}>{BOWS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select>
      </Field>
      {bow === "altro" ? <Field label="Che arco"><TextInput value={bowCustom} onChange={(e) => setBowCustom(e.target.value)} /></Field> : null}
      {own ? (
        <Field label="Attrezzatura (arco e frecce)">
          <Select value={setupId ?? ""} onChange={(e) => setSetupId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Nessuna configurazione</option>
            {session.setupId != null && !(setups.data ?? []).some((x) => x.id === session.setupId) ? <option value={session.setupId}>{session.gearSnapshot || "Configurazione eliminata"}</option> : null}
            {(setups.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Link to="/attrezzatura" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary"><Glyph name="bag" size={13} /> Apri la borsa per aggiungere o cambiare arco e frecce</Link>
        </Field>
      ) : null}
      <Field label="Disciplina">
        <Select value={discipline} onChange={(e) => setDiscipline(e.target.value)}>{DISCIPLINES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select>
      </Field>
      <AimPick target={aimTarget} angle={aimAngle} face={face} onChange={(next) => { setAimTarget(next.aimTarget); setAimAngle(next.aimAngle); setFace(next.face); }} />
      {aimTarget === "altro" ? (
        <Field label="Che bersaglio">
          <Select value={face} onChange={(e) => setFace(e.target.value)}>
            <option value="field6">Field 6 zone</option>
            <option value="eq-5">5 zone uguali</option>
            <option value="eq-10">10 zone senza X</option>
            <option value="wa10">10 zone</option>
          </Select>
        </Field>
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <Field label="Frecce per volée"><TextInput inputMode="numeric" value={arrowsPerEnd} onChange={(e) => setArrowsPerEnd(e.target.value)} /></Field>
        <Field label="Volée"><TextInput inputMode="numeric" value={endsPlanned} onChange={(e) => setEndsPlanned(e.target.value)} /></Field>
        <Field label="Bersagli"><TextInput inputMode="numeric" value={blocksPlanned} onChange={(e) => setBlocksPlanned(e.target.value)} /></Field>
      </div>
      <p className="text-sm text-muted">Totale previsto: {countOf(arrowsPerEnd, session.arrowsPerEnd, 24) * countOf(endsPlanned, session.endsPlanned, 60) * countOf(blocksPlanned, session.blocksPlanned, 40)} frecce. Le frecce segnate si rimettono in fila nel piano nuovo; se aumenti i numeri, aggiungile da Correggi frecce.</p>
      {shots.length > countOf(arrowsPerEnd, session.arrowsPerEnd, 24) * countOf(endsPlanned, session.endsPlanned, 60) * countOf(blocksPlanned, session.blocksPlanned, 40) ? (
        <p className="rounded-xl border border-danger/50 bg-danger/10 p-2 text-sm"><StatusMark state="warn" />Hai {shots.length} frecce segnate: salvando, restano solo le prime {countOf(arrowsPerEnd, session.arrowsPerEnd, 24) * countOf(endsPlanned, session.endsPlanned, 60) * countOf(blocksPlanned, session.blocksPlanned, 40)} e le altre vengono tolte.</p>
      ) : null}
      {askDeclared ? (
        <Field label="Frecce tirate senza segnarle">
          <TextInput inputMode="numeric" value={declared} onChange={(e) => setDeclared(e.target.value.replace(/[^0-9]/g, ""))} placeholder="vuoto: solo le frecce segnate" />
          <p className="mt-1 text-xs text-muted">Contano come frecce tirate (esperienza, classifiche, riepiloghi), non nella media.</p>
        </Field>
      ) : null}
      <Field label="Obiettivo">
        <Select value={program} onChange={(e) => setProgram(e.target.value)}>
          <option value="">Nessuno</option>
          {PROGRAMS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </Select>
      </Field>
      <Field label="Stato">
        <Select value={body} onChange={(e) => setBody(e.target.value)}>
          <option value="">Non indicato</option>
          {BODIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
      </Field>
      <Field label="Meteo">
        <div className="flex flex-wrap gap-2">
          {["Indoor", "Sereno", "Nuvoloso", "Vento", "Pioggia"].map((item) => (
            <button key={item} type="button" className={`min-h-11 rounded-full border px-3 ${weather === item ? "border-accent bg-accent text-accent-fg" : "border-line"}`} onClick={() => setWeather(item)}>{item}</button>
          ))}
        </div>
      </Field>
      <Field label="Valutazione">
        <Select value={rating} onChange={(e) => setRating(e.target.value)}>
          <option value="">Nessuna</option>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
      </Field>
      <Field label="Sensazioni"><TextArea value={feeling} onChange={(e) => setFeeling(e.target.value)} /></Field>
      <Field label="Note"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Field label="Dispersione"><TextInput value={dispersion} onChange={(e) => setDispersion(e.target.value)} /></Field>
      <Field label="Errori"><TextInput value={errors} onChange={(e) => setErrors(e.target.value)} /></Field>
      {err ? <ErrorNote text={err} /> : null}
      <Button disabled={busy} onClick={() => void save()}>Salva e aggiorna le statistiche</Button>
      <Button variant="ghost" onClick={onClose}>Annulla</Button>
    </Card>
  );
}
