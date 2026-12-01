import { createFileRoute } from "@tanstack/react-router";
import { GestureHub } from "@/components/gesture-hub";

export const Route = createFileRoute("/_app/gesti")({
  validateSearch: (search: Record<string, unknown>): { g?: number } => {
    const g = Number(search.g);
    return Number.isInteger(g) && g > 0 ? { g } : {};
  },
  component: Page,
});

/** Storico del gesto: ora è una scheda dell'analisi del gesto (qui si apre già sullo storico; ?g= apre un'analisi). */
function Page() {
  const { g } = Route.useSearch();
  return <GestureHub initial="storico" open={g ?? null} />;
}
