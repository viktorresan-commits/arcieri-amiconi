import { useEffect, useState } from "react";
import { signOut } from "@/lib/auth/client";
import { accessHelp } from "@/lib/arcieri/esclusioni.api";
import { deviceId } from "@/lib/arcieri/device-id";
import { openExternal } from "@/lib/arcieri/native";

const HELP_TEXT = "Ciao, ho bisogno di aiuto tecnico per entrare nell'app Arcieri Amiconi.";

/**
 * Schermata di chi è stato escluso dal fondatore: nessun dato dell'app, nessuna spiegazione, solo il
 * contatto WhatsApp del fondatore per l'assistenza tecnica e l'uscita dall'account.
 */
export function AccessBlocked() {
  const [wa, setWa] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let cancel = false;
    accessHelp({ data: { deviceId: deviceId() } })
      .then((r) => {
        if (!cancel) setWa(r.whatsapp || "");
      })
      .catch(() => {
        if (!cancel) setWa("");
      });
    return () => {
      cancel = true;
    };
  }, []);
  const link = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(HELP_TEXT)}` : "";
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="grid max-w-sm gap-4">
        <p className="font-display text-2xl">Arcieri Amiconi</p>
        <h1 className="text-lg font-semibold">Accesso non disponibile</h1>
        <p className="text-sm text-muted">Al momento non puoi entrare nell'app con questo account. Per assistenza tecnica scrivi al fondatore su WhatsApp.</p>
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              void openExternal(link);
            }}
            className="aa-press flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#25d366] px-4 text-sm font-bold text-[#06210f]"
          >
            Scrivi al fondatore su WhatsApp
          </a>
        ) : wa === null ? (
          <p className="text-xs text-muted">Un momento…</p>
        ) : null}
        <button
          type="button"
          className="aa-chip justify-self-center px-4 py-2"
          disabled={leaving}
          onClick={() => {
            setLeaving(true);
            void signOut().catch(() => setLeaving(false));
          }}
        >
          {leaving ? "Uscita…" : "Esci da questo account"}
        </button>
      </div>
    </main>
  );
}
