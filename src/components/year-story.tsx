import { useEffect, useRef, useState } from "react";
import { Button, Card, Empty, ErrorNote, Loading } from "@/components/kit";
import { Glyph } from "@/components/icons";
import { useLoad } from "@/lib/arcieri/use-load";
import { useEntryState } from "@/lib/arcieri/back-restore";
import { SITE_URL } from "@/lib/arcieri/native";
import { yearSummary } from "@/lib/arcieri/riepilogo.api";
import { recapYearFor } from "@/lib/arcieri/year-recap";
import { H, W, drawYearStory, shareCanvas } from "./story-draw";

const FIRST_YEAR = 2019;

/** Il mio anno: i numeri dell'anno in un'immagine verticale da condividere (a dicembre «fino a oggi»). */
export function YearStory() {
  const [year, setYear] = useEntryState("riepilogo-anno", recapYearFor(new Date()));
  const { data, error, loading } = useLoad(`year-${year}`, () => yearSummary({ data: { year } }));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) return;
    let off = false;
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    void (fonts ? fonts.ready : Promise.resolve()).then(() => {
      if (!off) drawYearStory(ctx, data, SITE_URL);
    });
    return () => {
      off = true;
    };
    // anche quando finisce il caricamento: i dati possono arrivare un attimo prima che la tela compaia
  }, [data, loading]);
  const now = new Date();
  const running = year === now.getFullYear();
  async function share() {
    if (!canvas.current || !data) return;
    setBusy(true);
    setMsg("");
    try {
      setMsg(await shareCanvas(canvas.current, `arcieri-amiconi-${data.year}.png`, `Il mio ${data.year} su Arcieri Amiconi`));
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setMsg(e instanceof Error ? e.message : "Non condivisa");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" disabled={year <= FIRST_YEAR} onClick={() => setYear(year - 1)} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.06] disabled:opacity-30" aria-label="Anno prima">
          <Glyph name="chevron" size={18} className="rotate-180" />
        </button>
        <div className="text-center">
          <p className="font-display text-2xl">{year}</p>
          {running ? <p className="text-[0.7rem] text-muted">fino a oggi</p> : null}
        </div>
        <button type="button" disabled={year >= now.getFullYear()} onClick={() => setYear(year + 1)} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.06] disabled:opacity-30" aria-label="Anno dopo">
          <Glyph name="chevron" size={18} />
        </button>
      </div>
      {loading ? <Loading /> : error || !data ? <ErrorNote text={error || "Errore"} /> : data.arrows === 0 && data.gare.count === 0 ? (
        <Empty title={`Nessun tiro nel ${data.year}`} text="Registra allenamenti e gare: qui trovi il tuo anno da condividere." />
      ) : (
        <>
          <Card className="grid place-items-center !p-3">
            <canvas ref={canvas} width={W} height={H} className="h-auto w-full max-w-[22rem] rounded-[1.4rem] shadow-card" aria-label={`Il mio ${data.year}`} />
          </Card>
          <Button onClick={() => void share()} disabled={busy}>
            <Glyph name="share" size={18} className="mr-2" /> {busy ? "Preparo l'immagine…" : "Condividi l'immagine"}
          </Button>
          {msg ? <p className="text-center text-sm text-muted">{msg}</p> : null}
        </>
      )}
    </>
  );
}
