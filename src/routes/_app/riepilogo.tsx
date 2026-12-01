import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button, Card, Empty, ErrorNote, Loading, PageHead, cx } from "@/components/kit";
import { StoryMaker } from "@/components/storie";
import { Glyph } from "@/components/icons";
import { useLoad } from "@/lib/arcieri/use-load";
import { useEntryState } from "@/lib/arcieri/back-restore";
import { SITE_URL } from "@/lib/arcieri/native";
import { H, W, drawMonthStory, shareCanvas } from "@/components/story-draw";
import { YearStory } from "@/components/year-story";
import { monthSummary } from "@/lib/arcieri/riepilogo.api";

type Vista = "mese" | "anno" | "foto" | "video";

export const Route = createFileRoute("/_app/riepilogo")({
  validateSearch: (search: Record<string, unknown>): { vista?: Vista; con?: string } => ({
    ...(search.vista === "mese" || search.vista === "anno" || search.vista === "foto" || search.vista === "video" ? { vista: search.vista } : {}),
    ...(typeof search.con === "string" && search.con ? { con: search.con } : {}),
  }),
  component: Page,
});

/** le storie da condividere: l'immagine del mese, quella dell'anno, la foto con un compagno, il video con i propri numeri */
const VISTE: { id: Vista; label: string; icon: "share" | "calendar" | "camera" | "play"; lede: string }[] = [
  { id: "mese", label: "Il mese", icon: "share", lede: "I numeri del mese in un'immagine verticale, pronta per Instagram e WhatsApp." },
  { id: "anno", label: "L'anno", icon: "calendar", lede: "Frecce, gare e progressi del tuo anno in un'immagine verticale, da condividere." },
  { id: "foto", label: "Foto insieme", icon: "camera", lede: "Il tuo arciere accanto a quello di un compagno, nella tua scena o nella sua." },
  { id: "video", label: "Il mio video", icon: "play", lede: "Undici secondi con il tuo arciere e i tuoi numeri che salgono uno alla volta." },
];

function Page() {
  const search = Route.useSearch();
  const [vista, setVista] = useState<Vista>(search.vista ?? "mese");
  const lede = VISTE.find((v) => v.id === vista)?.lede ?? "";
  return (
    <div className="grid gap-3">
      <PageHead kicker="Profilo" title={vista === "anno" ? "Il mio anno" : "Il mio mese"} lede={lede} />
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white/[0.05] p-1" role="group" aria-label="Cosa condividere">
        {VISTE.map((v) => (
          <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => setVista(v.id)} className={cx("flex min-h-11 items-center justify-center gap-1 rounded-xl px-0.5 text-[0.74rem] font-semibold leading-tight", vista === v.id ? "bg-primary text-primary-fg shadow" : "text-muted")}>
            <Glyph name={v.icon} size={14} className="shrink-0" /> {v.label}
          </button>
        ))}
      </div>
      {vista === "mese" ? <MonthStory /> : vista === "anno" ? <YearStory /> : <StoryMaker mode={vista} con={search.con} />}
    </div>
  );
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shift(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
}

/** Il mio mese: i numeri del mese in un'immagine verticale da condividere. */
function MonthStory() {
  const [month, setMonth] = useEntryState("riepilogo-mese", monthKey(new Date()));
  const { data, error, loading } = useLoad(`month-${month}`, () => monthSummary({ data: { month } }));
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
      if (!off) drawMonthStory(ctx, data, SITE_URL);
    });
    return () => {
      off = true;
    };
    // anche quando finisce il caricamento: i dati possono arrivare un attimo prima che la tela compaia
  }, [data, loading]);
  const thisMonth = monthKey(new Date());
  async function share() {
    if (!canvas.current || !data) return;
    setBusy(true);
    setMsg("");
    try {
      setMsg(await shareCanvas(canvas.current, `arcieri-amiconi-${data.month}.png`, `Il mio ${data.monthName} su Arcieri Amiconi`));
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setMsg(e instanceof Error ? e.message : "Non condivisa");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setMonth(shift(month, -1))} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.06]" aria-label="Mese prima">
          <Glyph name="chevron" size={18} className="rotate-180" />
        </button>
        <p className="font-display text-2xl capitalize">{data?.label ?? month}</p>
        <button type="button" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.06] disabled:opacity-30" aria-label="Mese dopo">
          <Glyph name="chevron" size={18} />
        </button>
      </div>
      {loading ? <Loading /> : error || !data ? <ErrorNote text={error || "Errore"} /> : data.arrows === 0 ? (
        <Empty title={`Nessun tiro a ${data.monthName}`} text="Registra un allenamento: a fine mese qui trovi la tua storia da condividere." />
      ) : (
        <>
          <Card className="grid place-items-center !p-3">
            <canvas ref={canvas} width={W} height={H} className="h-auto w-full max-w-[22rem] rounded-[1.4rem] shadow-card" aria-label={`Riepilogo di ${data.label}`} />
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
