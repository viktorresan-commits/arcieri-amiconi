import { useEffect, useState, type ReactNode } from "react";

/**
 * Pulsante per le cose che si cancellano. Il primo tocco non cancella: il pulsante diventa «Conferma» per quattro
 * secondi e solo il secondo tocco esegue. Prima scontrini, voci della spesa, obiettivi e messaggi sparivano al primo
 * tocco, anche dato per sbaglio scorrendo la pagina. Se la cancellazione non riesce il pulsante torna com'era.
 */
export function ConfirmTap({ onConfirm, label, className, armedClassName = "shrink-0 rounded-full bg-danger px-3 py-1.5 text-xs font-bold text-danger-fg", armedChildren = "Conferma", children }: {
  onConfirm: () => unknown;
  /** che cosa si cancella, per chi usa la lettura dello schermo: «Elimina lo scontrino» */
  label: string;
  className?: string;
  armedClassName?: string;
  armedChildren?: ReactNode;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed || busy) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed, busy]);
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={armed ? `Conferma: ${label}` : label}
      className={armed ? armedClassName : className}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setBusy(true);
        Promise.resolve()
          .then(onConfirm)
          .catch(() => {})
          .finally(() => {
            setBusy(false);
            setArmed(false);
          });
      }}
    >
      {armed ? armedChildren : children}
    </button>
  );
}
