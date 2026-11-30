import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Avatar, Card, Empty, ErrorNote, Loading, SectionHead, Segmented, TextInput, cx } from "@/components/kit";
import { Glyph } from "@/components/icons";
import { useLoad } from "@/lib/arcieri/use-load";
import { banPreview, banUser, listUsers, unbanUser, type AppUser } from "@/lib/arcieri/esclusioni.api";

const DAY = 86_400_000;

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "oggi alle 19:05", "ieri alle 8:12", "28/11/2026 alle 21:40 (2 giorni fa)" */
function when(iso: string | null) {
  if (!iso) return "mai";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "mai";
  const hm = new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY);
  if (days <= 0) return `oggi alle ${hm}`;
  if (days === 1) return `ieri alle ${hm}`;
  const date = new Date(t).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
  const ago = days < 60 ? `${days} giorni fa` : `${Math.round(days / 30)} mesi fa`;
  return `${date} alle ${hm} (${ago})`;
}

function dateOnly(iso: string | null) {
  if (!iso) return "";
  const t = new Date(iso);
  return Number.isFinite(t.getTime()) ? t.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
}

/**
 * Fondatore: tutti gli utenti dell'app con l'ultimo accesso, ed esclusione silenziosa (nessun avviso a chi
 * viene escluso: vede solo "Accesso non disponibile" con il WhatsApp del fondatore per l'assistenza).
 */
export function UtentiPanel() {
  const [nonce, setNonce] = useState(0);
  const { data, error, loading } = useLoad(`utenti-${nonce}`, () => listUsers());
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"tutti" | "esclusi">("tutti");
  const [open, setOpen] = useState<string | null>(null);
  const reload = () => setNonce((n) => n + 1);
  const users = data?.users ?? [];
  const stats = useMemo(() => {
    const now = Date.now();
    const seenWithin = (ms: number) => users.filter((u) => u.lastSeen && now - new Date(u.lastSeen).getTime() < ms).length;
    const today = users.filter((u) => u.lastSeen && new Date(u.lastSeen).getTime() >= startOfDay(now)).length;
    return { total: users.length, today, week: seenWithin(7 * DAY), month: seenWithin(30 * DAY), banned: users.filter((u) => u.banned).length };
  }, [users]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNote text={error || "Elenco non disponibile."} />;
  const needle = q.trim().toLowerCase();
  const list = users.filter((u) => (show === "esclusi" ? Boolean(u.banned) : true) && (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)));
  return (
    <div className="grid gap-3">
      <Card className="grid gap-2">
        <SectionHead title="Utenti dell'app" sub="Ultimo accesso: l'ultima volta che hanno aperto l'app, da qualsiasi telefono o computer." />
        <dl className="grid grid-cols-4 gap-1.5 text-center">
          {[
            { k: "Iscritti", v: stats.total },
            { k: "Oggi", v: stats.today },
            { k: "7 giorni", v: stats.week },
            { k: "30 giorni", v: stats.month },
          ].map((s) => (
            <div key={s.k} className="rounded-2xl bg-white/[0.04] px-1 py-2">
              <dd className="font-display text-xl leading-none">{s.v}</dd>
              <dt className="mt-1 text-[0.65rem] text-muted">{s.k}</dt>
            </div>
          ))}
        </dl>
        {!data.whatsapp ? <p className="text-xs text-muted">Manca il numero WhatsApp per l'assistenza: chi è escluso vedrà solo il messaggio, senza il pulsante per scriverti.</p> : null}
      </Card>
      <div className="grid gap-2">
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nome o email" type="search" autoComplete="off" />
        <Segmented value={show} onChange={setShow} options={[{ id: "tutti", label: `Tutti (${stats.total})` }, { id: "esclusi", label: `Esclusi (${stats.banned})` }]} />
      </div>
      {!list.length ? (
        <Empty title={show === "esclusi" ? "Nessun escluso" : "Nessun utente trovato"} text={show === "esclusi" ? "Qui compaiono gli account che hai escluso dall'app." : "Prova con un altro nome o un'altra email."} />
      ) : (
        <Card className="grid gap-1 p-2">
          <ul className="grid gap-1">
            {list.map((u) => (
              <UserRow key={u.userId} u={u} open={open === u.userId} onToggle={() => setOpen(open === u.userId ? null : u.userId)} onDone={reload} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function UserRow({ u, open, onToggle, onDone }: { u: AppUser; open: boolean; onToggle: () => void; onDone: () => void }) {
  return (
    <li className={cx("rounded-2xl", u.banned ? "bg-danger/[0.07]" : "bg-white/[0.03]")}>
      <button type="button" className="flex w-full items-center gap-3 p-2 text-left" onClick={onToggle} aria-expanded={open}>
        <Avatar label={u.name} color={u.color} photo={u.photoUrl} size="sm" admin={u.founder} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold">{u.name}</span>
            {u.founder ? <span className="shrink-0 rounded-full bg-[#ffd27a] px-1.5 py-px text-[0.6rem] font-bold text-[#1a1408]">Fondatore</span> : null}
            {u.banned ? <span className="shrink-0 rounded-full bg-danger px-1.5 py-px text-[0.6rem] font-bold text-danger-fg">Escluso</span> : null}
          </span>
          {u.email ? <span className="block truncate text-[0.7rem] text-muted">{u.email}</span> : null}
          <span className="block text-[0.7rem] text-muted">Ultimo accesso: {when(u.lastSeen)}</span>
        </span>
        <Glyph name="chevron" size={14} className={cx("shrink-0 text-muted transition-transform", open ? "rotate-90" : "")} />
      </button>
      {open ? <UserDetail u={u} onDone={onDone} /> : null}
    </li>
  );
}

function UserDetail({ u, onDone }: { u: AppUser; onDone: () => void }) {
  const [step, setStep] = useState<"" | "ban" | "unban">("");
  return (
    <div className="grid gap-2 px-2 pb-2.5 text-xs">
      <dl className="grid gap-1 text-muted">
        <div>
          <dt className="inline">Iscritto il </dt>
          <dd className="inline text-fg">{dateOnly(u.createdAt) || "data sconosciuta"}</dd>
          {u.providers.length ? <dd className="inline"> · accesso con {u.providers.join(" e ")}</dd> : null}
        </div>
        {u.devices.length ? (
          <div>
            <dt>Dispositivi</dt>
            <dd>
              <ul className="mt-0.5 grid gap-0.5">
                {u.devices.map((d, i) => (
                  <li key={i} className="text-fg">
                    {d.label} <span className="text-muted">· {when(d.lastSeen)}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : (
          <div>Dispositivi: non ancora registrati (si segnano dal prossimo accesso).</div>
        )}
        {u.banned ? (
          <div className="text-danger">
            Escluso {u.banned.at ? `il ${dateOnly(u.banned.at)}` : ""}
            {u.banned.linkedTo ? ` · collegato a ${u.banned.linkedTo}` : ""}
            {u.banned.note && !u.banned.linkedTo ? ` · ${u.banned.note}` : ""}
          </div>
        ) : null}
      </dl>
      {step === "ban" ? (
        <BanConfirm u={u} onCancel={() => setStep("")} onDone={onDone} />
      ) : step === "unban" ? (
        <UnbanConfirm u={u} onCancel={() => setStep("")} onDone={onDone} />
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {u.memberId != null ? (
            <Link to="/arciere/$id" params={{ id: String(u.memberId) }} className="aa-chip">
              Profilo
            </Link>
          ) : null}
          {u.founder ? (
            <span className="text-muted">Il fondatore non si può escludere.</span>
          ) : u.banned ? (
            <button type="button" className="aa-chip" onClick={() => setStep("unban")}>
              Riammetti
            </button>
          ) : (
            <button type="button" className="aa-chip" onClick={() => setStep("ban")}>
              Escludi dall'app
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function BanConfirm({ u, onCancel, onDone }: { u: AppUser; onCancel: () => void; onDone: () => void }) {
  const { data, error, loading } = useLoad(`ban-preview-${u.userId}`, () => banPreview({ data: { userId: u.userId } }));
  const [also, setAlso] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="grid gap-2 rounded-2xl border border-danger/40 bg-danger/[0.06] p-2.5">
      <p className="text-sm font-semibold">Escludere {u.name}?</p>
      <p className="text-muted">
        Non riceverà nessun avviso. Quando apre l'app vedrà solo «Accesso non disponibile», con il tuo WhatsApp per l'assistenza tecnica.
        {data?.devices ? ` Vengono esclusi anche i suoi dispositivi (${data.devices}): un account nuovo registrato da lì non entra.` : ""}
      </p>
      {loading ? <p className="text-muted">Controllo gli altri account sugli stessi dispositivi…</p> : null}
      {error ? <ErrorNote text={error} /> : null}
      {data?.others.length ? (
        <fieldset className="grid gap-1">
          <legend className="mb-1 font-semibold">Altri account visti sugli stessi dispositivi</legend>
          {data.others.map((o) => (
            <label key={o.userId} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-2 py-1.5">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-danger,#e5484d)]"
                checked={also.includes(o.userId)}
                onChange={(e) => setAlso((list) => (e.target.checked ? [...list, o.userId] : list.filter((x) => x !== o.userId)))}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-fg">{o.name}</span>
                <span className="block truncate text-muted">{o.email ? `${o.email} · ` : ""}ultimo accesso {when(o.lastSeen)}</span>
              </span>
            </label>
          ))}
          <p className="text-muted">Spunta solo quelli che sono suoi: potrebbe essere il telefono di famiglia.</p>
        </fieldset>
      ) : null}
      <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota per te (facoltativa)" maxLength={300} />
      {err ? <ErrorNote text={err} /> : null}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy || loading}
          className="rounded-full bg-danger px-3 py-1.5 text-xs font-bold text-danger-fg disabled:opacity-60"
          onClick={() => {
            setBusy(true);
            setErr("");
            banUser({ data: { userId: u.userId, also, note } })
              .then(() => onDone())
              .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Esclusione non riuscita."))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Escludo…" : also.length ? `Conferma: escludi ${also.length + 1} account` : "Conferma: escludi"}
        </button>
        <button type="button" className="aa-chip" onClick={onCancel} disabled={busy}>
          Annulla
        </button>
      </div>
    </div>
  );
}

function UnbanConfirm({ u, onCancel, onDone }: { u: AppUser; onCancel: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="grid gap-2 rounded-2xl border border-hair bg-white/[0.04] p-2.5">
      <p className="text-sm font-semibold">Riammettere {u.name}?</p>
      <p className="text-muted">
        {u.banned?.linkedTo
          ? `Torna a entrare solo questo account; ${u.banned.linkedTo} resta escluso.`
          : "Torna a entrare normalmente, con i suoi dati di prima. Insieme a lui vengono riammessi i suoi dispositivi e gli account esclusi con lui."}
      </p>
      {err ? <ErrorNote text={err} /> : null}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-accent-fg disabled:opacity-60"
          onClick={() => {
            setBusy(true);
            setErr("");
            unbanUser({ data: { userId: u.userId } })
              .then(() => onDone())
              .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Non riuscito."))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Riammetto…" : "Conferma: riammetti"}
        </button>
        <button type="button" className="aa-chip" onClick={onCancel} disabled={busy}>
          Annulla
        </button>
      </div>
    </div>
  );
}
