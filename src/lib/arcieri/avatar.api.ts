/**
 * Aspetto dell'arciere di ogni account: lo salva chi lo personalizza, lo vedono tutti
 * sul podio e nelle classifiche.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { db, ensureMember, staffLevel } from "./access";
import { AVATAR_DEFAULT, withoutFounderPieces } from "./avatar";
import { sameLook } from "./avatar-sync";

const startLook = AVATAR_DEFAULT as unknown as Record<string, string | boolean>;

/** Tiene solo le voci conosciute, con testi corti o vero/falso. */
function cleanLook(raw: unknown) {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Record<string, string | boolean> = {};
  for (const [key, def] of Object.entries(AVATAR_DEFAULT)) {
    const v = src[key];
    if (typeof def === "boolean" && typeof v === "boolean") out[key] = v;
    else if (typeof def === "string" && typeof v === "string" && v.length <= 24 && /^[#a-zA-Z0-9 _-]*$/.test(v)) out[key] = v;
  }
  return out;
}

export const saveAvatar = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ look: cleanLook((input as { look?: unknown } | null)?.look) }))
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    // corona, scaglie e piume di fenice sono del Fondatore: chi non lo è non li salva
    const look = staffLevel(me) === "super" ? data.look : withoutFounderPieces(data.look);
    const before = await sql<{ look: unknown }>`select look from avatars where user_id = ${context.userId} limit 1`;
    const old = before[0] ? cleanLook(typeof before[0].look === "string" ? JSON.parse(before[0].look) : before[0].look) : null;
    const isStart = (l: Record<string, string | boolean>) => sameLook({ ...startLook, ...l }, startLook);
    // un telefono appena installato manda l'aspetto di partenza: non deve coprire quello personalizzato del profilo
    if (old && !isStart(old) && isStart(look)) return { ok: true, kept: true };
    if (old && !sameLook(old, look)) {
      // quello di prima resta nella storia (gli ultimi 30), così si può riprendere
      await sql`insert into avatar_history (user_id, look) values (${context.userId}, ${JSON.stringify(old)}::jsonb)`;
      await sql`delete from avatar_history where user_id = ${context.userId} and id not in (select id from avatar_history where user_id = ${context.userId} order by id desc limit 30)`;
    }
    await sql`
      insert into avatars (user_id, look, updated_at)
      values (${context.userId}, ${JSON.stringify(look)}::jsonb, now())
      on conflict (user_id) do update set look = excluded.look, updated_at = now()`;
    return { ok: true, kept: false };
  });

/** l'aspetto salvato nel profilo di chi chiama (per riprenderlo su un telefono nuovo) e quelli precedenti */
export const myAvatar = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    const parse = (v: unknown) => cleanLook(typeof v === "string" ? JSON.parse(v) : v);
    const rows = await sql<{ look: unknown }>`select look from avatars where user_id = ${context.userId} limit 1`;
    const past = await sql<{ id: number; look: unknown; saved_at: unknown }>`select id, look, saved_at from avatar_history where user_id = ${context.userId} order by id desc limit 30`;
    const look = rows[0] ? parse(rows[0].look) : null;
    return {
      look,
      custom: Boolean(look) && !sameLook({ ...startLook, ...look }, startLook),
      past: past.map((r) => ({ id: Number(r.id), look: parse(r.look), savedAt: r.saved_at instanceof Date ? r.saved_at.toISOString() : String(r.saved_at ?? "") })),
    };
  });

export const listAvatars = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    const rows = await sql<{ user_id: string; look: unknown; company_id: number | null }>`
      select a.user_id, a.look, cm.company_id
      from avatars a left join company_members cm on cm.user_id = a.user_id`;
    const out: Record<string, Record<string, string | boolean>> = {};
    for (const r of rows) {
      const look = cleanLook(typeof r.look === "string" ? JSON.parse(r.look) : r.look);
      // lo stemma "della compagnia" è quello della compagnia di chi lo porta, non di chi guarda
      const emblem = typeof look.emblem === "string" ? look.emblem : AVATAR_DEFAULT.emblem;
      if ((emblem === "compagnia" || look.capePattern === "stemma") && r.company_id != null) look.crest = String(r.company_id);
      out[r.user_id] = look;
    }
    return out;
  });
