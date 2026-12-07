import { useState } from "react";
import { Card, ErrorNote, Loading, SectionHead } from "@/components/kit";
import { useLoad } from "@/lib/arcieri/use-load";
import { listAppReports } from "@/lib/arcieri/segnalazioni.api";

const KIND: Record<string, string> = { "in-attesa": "In attesa del server", "non-partita": "App non partita", lenta: "Richiesta lenta (oltre 6 s)" };
const phone = (ua: string) => (/Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : "Computer") + (/; wv\)/.test(ua) ? " (app)" : "");
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/** Segnalazioni automatiche dell'app degli ultimi 30 giorni: dove si blocca e cosa stava aspettando. Solo fondatore. */
export function AppReports() {
  const { data, error, loading } = useLoad("app-reports", () => listAppReports());
  const [open, setOpen] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;
  return (
    <Card className="grid gap-2">
      <SectionHead title="Segnalazioni dell'app" sub="Le manda l'app da sola quando non parte, aspetta il server per più di 12 secondi o una richiesta supera i 6 secondi (con il tempo del telefono e quello del server). Nessun dato personale." />
      {data.week.length ? (
        <ul className="grid gap-1 text-sm">
          {data.week.map((g) => (
            <li key={g.kind + g.url} className="flex items-baseline justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-2">
              <span className="min-w-0 truncate">{KIND[g.kind] ?? g.kind} · <span className="text-muted">{g.url || "/"}</span></span>
              <b className="tabular-nums">{g.n}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nessuna segnalazione negli ultimi 7 giorni.</p>
      )}
      {data.items.length ? (
        <button type="button" className="justify-self-start text-xs font-semibold text-muted underline-offset-2 hover:underline" onClick={() => setOpen((x) => !x)}>
          {open ? "Nascondi il dettaglio" : `Dettaglio delle ultime ${data.items.length}`}
        </button>
      ) : null}
      {open ? (
        <ol className="grid gap-2">
          {data.items.map((r) => (
            <li key={r.id} className="rounded-xl border border-line px-3 py-2 text-xs">
              <p className="font-semibold">{when(r.at)} · {KIND[r.kind] ?? r.kind} · {r.url || "/"} · {phone(r.ua)}</p>
              {r.extra ? <p className="mt-1 break-words text-muted">Aspettava: {r.extra}</p> : null}
              {r.errs ? <p className="mt-1 break-words text-muted">Errori: {r.errs}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}
