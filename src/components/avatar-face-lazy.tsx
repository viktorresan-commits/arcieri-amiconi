// Il volto dell'arciere caricato a richiesta. Il disegno (archer-avatar) è il pezzo di codice più grosso dell'app:
// menu, intestazione e pezzi base lo mostrano in ogni pagina, ma non devono aspettarlo per partire. Finché arriva
// resta un tondo vuoto della stessa misura, così niente si sposta.
import { lazy, Suspense } from "react";
import type { AvatarLook } from "@/lib/arcieri/avatar";

const Face = lazy(() => import("./archer-avatar").then((m) => ({ default: m.AvatarFace })));

export function AvatarFaceLazy({ look, className = "h-10 w-10" }: { look: AvatarLook; className?: string }) {
  return (
    <Suspense fallback={<span aria-hidden className={`inline-block bg-black/10 ${className}`} />}>
      <Face look={look} className={className} />
    </Suspense>
  );
}
