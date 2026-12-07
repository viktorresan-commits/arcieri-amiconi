import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { asNum, db, ensureMember, staffLevel } from "./access";

/** Le segnalazioni che l'app manda da sola (non parte, resta in attesa): le vede solo il fondatore. */
export const listAppReports = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    if (staffLevel(me) !== "super") throw new Error("Le segnalazioni dell'app le vede solo il fondatore.");
    const rows = await sql<{ id: number; kind: string; url: string; extra: string; errs: string; ua: string; created_at: unknown }>`
      select id, kind, url, extra, errs, ua, created_at from app_reports order by created_at desc limit 60`.catch(() => []);
    const groups = await sql<{ kind: string; url: string; n: number }>`
      select kind, url, count(*)::int as n from app_reports where created_at > now() - interval '7 days' group by kind, url order by n desc limit 12`.catch(() => []);
    const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? ""));
    return {
      week: groups.map((g) => ({ kind: g.kind, url: g.url, n: asNum(g.n) })),
      items: rows.map((r) => ({ id: asNum(r.id), kind: r.kind, url: r.url, extra: r.extra, errs: r.errs, ua: r.ua, at: iso(r.created_at) })),
    };
  });
