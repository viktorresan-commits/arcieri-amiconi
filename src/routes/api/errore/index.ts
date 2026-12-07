import { createFileRoute } from "@tanstack/react-router";
import { db } from "@/lib/arcieri/access";
import { cleanReport } from "@/lib/arcieri/app-report";

/**
 * Segnalazioni dall'app quando non parte: errori del codice nel telefono e stato (profilo ricordato sì/no).
 * Niente dati personali: finisce nei registri del server e, ripulita, nella tabella app_reports (la legge il fondatore).
 */
export const Route = createFileRoute("/api/errore/")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const text = (await request.text().catch(() => "")).slice(0, 4000);
        console.error(`[errore-app] ${text}`);
        // si salva anche nella base dati (i registri del server durano un'ora): al più 200 l'ora, tenute 30 giorni
        const rep = cleanReport(text);
        if (rep) {
          try {
            const sql = await db();
            const recent = await sql<{ n: number }>`select count(*)::int as n from app_reports where created_at > now() - interval '1 hour'`;
            if (Number(recent[0]?.n ?? 0) < 200) {
              await sql`insert into app_reports (kind, url, extra, errs, ua) values (${rep.kind}, ${rep.url}, ${rep.extra}, ${rep.errs}, ${rep.ua})`;
              await sql`delete from app_reports where created_at < now() - interval '30 days'`;
            }
          } catch {
            /* la segnalazione non deve mai rompere niente */
          }
        }
        return new Response("ok", { headers: { "cache-control": "no-store" } });
      },
    },
  },
});
