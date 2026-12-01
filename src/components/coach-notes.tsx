import { useEffect, useState, type ReactNode } from "react";
import { Button, Card, ErrorNote, Select, TextArea, cx } from "./kit";
import { Glyph } from "./icons";
import { messageOf } from "@/lib/arcieri/use-load";
import { addCoachNote, deleteCoachNote, listCoachNotes, type CoachNote } from "@/lib/arcieri/coach-notes.api";
import { NOTE_MAX } from "@/lib/arcieri/coach-notes-rules";

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("it-IT", { day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

function endLabel(e: { block: number; end: number }, blocks: number) {
  return `Volée ${e.end + 1}${blocks > 1 ? ` · bersaglio ${e.block + 1}` : ""}`;
}

/**
 * Note dell'allenatore su un allenamento o su un'analisi del gesto.
 * L'allenatore scrive (anche su una volée precisa); l'arciere legge e risponde. Per l'arciere senza note
 * non compare niente: la discussione la apre l'allenatore.
 */
export function CoachNotes({ sessionId, gestureId, bare = false }: { sessionId?: number; gestureId?: number; /** senza scheda intorno (dentro un'altra scheda) */ bare?: boolean }) {
  const [nonce, setNonce] = useState(0);
  // sempre dal server, senza la copia in memoria delle pagine: aprendo l'avviso la nota appena scritta deve esserci
  const [data, setData] = useState<Awaited<ReturnType<typeof listCoachNotes>> | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let off = false;
    setLoading(true);
    listCoachNotes({ data: { sessionId, gestureId } })
      .then((got) => {
        if (off) return;
        setData(got);
        setError("");
      })
      .catch((e: unknown) => {
        if (!off) setError(messageOf(e));
      })
      .finally(() => {
        if (!off) setLoading(false);
      });
    return () => {
      off = true;
    };
  }, [sessionId, gestureId, nonce]);
  const [text, setText] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (loading && !data) return null;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;
  const coach = data.role === "coach";
  if (!coach && !data.notes.length) return null;
  const blocks = new Set(data.ends.map((e) => e.block)).size;
  const noteBlocks = new Set(data.notes.filter((n) => n.end).map((n) => n.end!.block)).size;
  // l'arciere risponde all'allenatore della nota più recente
  const lastCoach = [...data.notes].reverse().find((n) => n.fromCoach)?.coachUserId ?? "";

  async function send() {
    setBusy(true);
    setMsg("");
    try {
      const picked = end ? data!.ends[Number(end)] : null;
      await addCoachNote({ data: { sessionId, gestureId, body: text, coachUserId: coach ? undefined : lastCoach, ...(picked ? { block: picked.block, end: picked.end } : {}) } });
      setText("");
      setEnd("");
      setNonce((n) => n + 1);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Non inviata.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: CoachNote) {
    if (!confirm("Cancellare questa nota?")) return;
    try {
      await deleteCoachNote({ data: { id: n.id } });
      setNonce((x) => x + 1);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Non cancellata.");
    }
  }

  const Box = bare ? BareBox : Card;
  return (
    <Box className="grid gap-3">
      <div className="flex items-center gap-2">
        <Glyph name="notebook" size={18} className="text-muted" />
        <p className="font-semibold">Note dell'allenatore</p>
      </div>
      {data.notes.length ? (
        <ul className="grid gap-2">
          {data.notes.map((n) => (
            <li key={n.id} className={cx("grid gap-1 rounded-xl border px-3 py-2", n.fromCoach ? "border-white/10 bg-white/[0.04]" : "ml-6 border-white/[0.06] bg-transparent")}>
              <div className="flex items-baseline justify-between gap-2 text-[0.7rem] text-muted">
                <span className="truncate">
                  <b className="font-semibold text-fg">{n.authorName}</b>
                  {n.end ? ` · ${endLabel(n.end, Math.max(blocks, noteBlocks))}` : ""}
                </span>
                <span className="shrink-0">{when(n.createdAt)}</span>
              </div>
              <p className="whitespace-pre-line text-sm">{n.body}</p>
              {n.mine ? (
                <button type="button" onClick={() => void remove(n)} className="justify-self-end text-[0.7rem] text-muted underline-offset-2 hover:underline">
                  Cancella
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Scrivi all'allievo cosa hai notato: trova la nota in Bacheca e può risponderti.</p>
      )}
      <div className="grid gap-2">
        {coach && data.ends.length ? (
          <Select value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Volée della nota">
            <option value="">Tutto l'allenamento</option>
            {data.ends.map((e, i) => (
              <option key={`${e.block}-${e.end}`} value={String(i)}>
                {endLabel(e, blocks)}
              </option>
            ))}
          </Select>
        ) : null}
        <TextArea value={text} maxLength={NOTE_MAX} onChange={(e) => setText(e.target.value)} placeholder={coach ? "Per esempio: gomito più alto all'ancoraggio, ottimo il rilascio." : "Rispondi al tuo allenatore"} aria-label={coach ? "Nota per l'allievo" : "Risposta"} className="!min-h-20" />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[0.7rem] tabular-nums text-muted">
            {text.trim().length}/{NOTE_MAX}
          </span>
          <Button onClick={() => void send()} disabled={busy || !text.trim()} variant="primary">
            {busy ? "Invio…" : coach ? "Invia nota" : "Rispondi"}
          </Button>
        </div>
        {msg ? <p className="text-sm text-[#f3a46a]">{msg}</p> : null}
      </div>
    </Box>
  );
}

function BareBox({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}
