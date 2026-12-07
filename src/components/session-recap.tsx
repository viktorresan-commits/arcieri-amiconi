import { useEffect, useState } from "react";
import { Card } from "@/components/kit";
import { Glyph } from "@/components/icons";
import { Confetti } from "@/components/celebrate";
import { openExternal, whatsappLink } from "@/lib/arcieri/native";
import { sessionRecap, sessionShareText, type RecapNow, type RecapPast } from "@/lib/arcieri/session-recap";

const DAY = 24 * 3600 * 1000;

/** Riepilogo dell'allenamento: confronto con le sessioni uguali, record personale, condivisione. */
export function SessionRecap({ id, now, past, endedAt }: { id: number; now: RecapNow; past: RecapPast[]; endedAt: string | null }) {
  const recap = sessionRecap(now, past);
  const [party, setParty] = useState(false);
  // i coriandoli solo la prima volta che apri un record appena fatto, non a ogni visita dello storico
  useEffect(() => {
    if (!recap.record) return;
    const fresh = Date.now() - new Date(endedAt ?? now.startedAt).getTime() < DAY;
    if (!fresh) return;
    const key = `aa-record-${id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      /* senza memoria del browser: coriandoli comunque */
    }
    setParty(true);
  }, [recap.record, id, endedAt, now.startedAt]);
  if (now.volume <= 0) return null;
  return (
    <Card className={`relative overflow-hidden ${recap.record ? "border-[#e2b340]" : ""}`}>
      {party ? <Confetti count={24} /> : null}
      <p className="text-xs uppercase tracking-wide text-muted">{recap.record ? "Record personale" : "Riepilogo"}</p>
      {recap.lines.length ? (
        <div className="mt-1 grid gap-1 text-sm">
          {recap.lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted">{now.volume} frecce tirate{now.arrows ? `, ${now.arrows} segnate sul bersaglio` : ""}.</p>
      )}
      <button
        type="button"
        onClick={() => void openExternal(whatsappLink(sessionShareText(now, recap, "")))}
        className="aa-press mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#25d366] px-4 text-sm font-bold text-[#0b1f12]"
      >
        <Glyph name="share" size={16} /> Condividi su WhatsApp
      </button>
    </Card>
  );
}
