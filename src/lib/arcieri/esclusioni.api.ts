/**
 * Utenti dell'app ed esclusioni: pagina riservata al fondatore (Gestione compagnia, scheda Utenti).
 *
 * - listUsers: tutti gli account registrati, con l'ultimo accesso, i dispositivi e lo stato.
 * - banPreview / banUser: esclude un account senza avvisarlo (nessuna notifica, nessuna email). Insieme
 *   all'account si escludono i dispositivi da cui è entrato, e a scelta gli altri account visti sugli
 *   stessi dispositivi. Vedi esclusioni.server.ts per cosa vede chi è escluso.
 * - unbanUser: riammette.
 * - accessHelp: per la schermata di chi è escluso, il contatto WhatsApp del fondatore (dalla variabile
 *   FOUNDER_WHATSAPP del server, così il numero non sta nel codice pubblico).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";
import { asBool, asNum, clip, db, ensureMember, staffLevel } from "./access";

function iso(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (!value) return null;
  const t = new Date(String(value));
  return Number.isFinite(t.getTime()) ? t.toISOString() : null;
}

async function founderOnly(sql: Sql, userId: string) {
  const me = await ensureMember(sql, userId);
  if (staffLevel(me) !== "super") throw new Error("Solo il fondatore può vedere gli utenti e le esclusioni.");
  return me;
}

async function isFounderUser(sql: Sql, userId: string) {
  const rows = await sql<{ is_super: unknown; role: string }>`select is_super, role from members where user_id = ${userId}`;
  return rows.some((r) => r.role === "admin" && asBool(r.is_super));
}

function nameOf(r: { given_name: string | null; family_name: string | null; nickname: string | null; name: string | null; email: string | null }) {
  return [r.given_name, r.family_name].filter(Boolean).join(" ").trim() || r.nickname || r.name || (r.email ? r.email.split("@")[0] : "") || "Senza nome";
}

export type AppUser = {
  userId: string;
  memberId: number | null;
  name: string;
  email: string;
  photoUrl: string | null;
  color: string;
  founder: boolean;
  createdAt: string | null;
  lastSeen: string | null;
  devices: { label: string; lastSeen: string | null }[];
  providers: string[];
  banned: null | { at: string | null; linkedTo: string | null; note: string };
};

/** tutti gli account, dal più recente accesso al più vecchio */
export const listUsers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await founderOnly(sql, context.userId);
    const rows = await sql<{
      id: string;
      name: string | null;
      email: string | null;
      created: unknown;
      member_id: number | null;
      given_name: string | null;
      family_name: string | null;
      nickname: string | null;
      photo_url: string | null;
      avatar_color: string | null;
      is_super: unknown;
      role: string | null;
      seen: unknown;
      providers: string | null;
      ban_origin: string | null;
      ban_at: unknown;
      ban_note: string | null;
    }>`
      select u.id, u.name, u.email, u."createdAt" as created,
        m.id as member_id, m.given_name, m.family_name, m.nickname, m.photo_url, m.avatar_color, m.is_super, m.role,
        greatest(
          (select max(a.last_seen) from accessi a where a.user_id = u.id),
          (select max(greatest(s."createdAt", s."updatedAt")) from "session" s where s."userId" = u.id)
        ) as seen,
        (select string_agg(distinct ac."providerId", ',') from account ac where ac."userId" = u.id) as providers,
        e.origin as ban_origin, e.created_at as ban_at, e.note as ban_note
      from "user" u
      left join lateral (select * from members mm where mm.user_id = u.id order by mm.id limit 1) m on true
      left join esclusioni e on e.kind = 'user' and e.key = u.id
      order by seen desc nulls last, u."createdAt" desc`;
    const devs = await sql<{ user_id: string; device: string; last_seen: unknown }>`
      select user_id, device, last_seen from accessi where device_id <> '' order by last_seen desc`;
    const byUser = new Map<string, { label: string; lastSeen: string | null }[]>();
    for (const d of devs) {
      const list = byUser.get(d.user_id) ?? [];
      if (list.length < 6) list.push({ label: d.device || "dispositivo", lastSeen: iso(d.last_seen) });
      byUser.set(d.user_id, list);
    }
    const names = new Map(rows.map((r) => [r.id, nameOf(r)]));
    const users: AppUser[] = rows.map((r) => ({
      userId: r.id,
      memberId: r.member_id == null ? null : asNum(r.member_id),
      name: nameOf(r),
      email: r.email ?? "",
      // le foto grandi restano fuori dall'elenco: con tanti utenti peserebbe troppo
      photoUrl: r.photo_url && r.photo_url.length < 40_000 ? r.photo_url : null,
      color: r.avatar_color || "#1f5c38",
      founder: r.role === "admin" && asBool(r.is_super),
      createdAt: iso(r.created),
      lastSeen: iso(r.seen),
      devices: byUser.get(r.id) ?? [],
      providers: (r.providers ?? "").split(",").filter(Boolean).map((p) => (p === "credential" ? "Email e password" : p === "google" || p.startsWith("grok") ? "Google" : p)).filter((p, i, a) => a.indexOf(p) === i),
      banned: r.ban_origin ? { at: iso(r.ban_at), linkedTo: r.ban_origin !== r.id ? names.get(r.ban_origin) ?? "un account escluso" : null, note: r.ban_note ?? "" } : null,
    }));
    return { users, whatsapp: founderWhatsapp() };
  });

/** prima di escludere: gli altri account visti sugli stessi dispositivi */
export const banPreview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ userId: clip((input as { userId?: unknown } | null)?.userId, 80) }))
  .handler(async ({ data, context }) => {
    const sql = await db();
    await founderOnly(sql, context.userId);
    const devices = await sql<{ n: number }>`select count(*)::int as n from accessi where user_id = ${data.userId} and device_id <> ''`;
    const others = await sql<{ id: string; name: string | null; email: string | null; given_name: string | null; family_name: string | null; nickname: string | null; seen: unknown }>`
      select u.id, u.name, u.email, m.given_name, m.family_name, m.nickname,
        (select max(a2.last_seen) from accessi a2 where a2.user_id = u.id) as seen
      from "user" u
      left join lateral (select * from members mm where mm.user_id = u.id order by mm.id limit 1) m on true
      where u.id <> ${data.userId} and u.id in (
        select a.user_id from accessi a where a.device_id <> '' and a.device_id in (
          select device_id from accessi where user_id = ${data.userId} and device_id <> ''))
      order by seen desc nulls last`;
    const list = [];
    for (const o of others) {
      if (await isFounderUser(sql, o.id)) continue;
      list.push({ userId: o.id, name: nameOf(o), email: o.email ?? "", lastSeen: iso(o.seen) });
    }
    return { devices: asNum(devices[0]?.n), others: list };
  });

/** esclude un account (e i suoi dispositivi, e a scelta gli altri account degli stessi dispositivi) */
export const banUser = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { userId?: unknown; also?: unknown; note?: unknown };
    return {
      userId: clip(raw.userId, 80),
      also: Array.isArray(raw.also) ? raw.also.slice(0, 20).map((v) => clip(v, 80)).filter(Boolean) : [],
      note: clip(raw.note, 300),
    };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    await founderOnly(sql, context.userId);
    if (!data.userId) throw new Error("Account non indicato.");
    const targets = [data.userId, ...data.also.filter((u) => u !== data.userId)];
    for (const uid of targets) {
      if (uid === context.userId) throw new Error("Non puoi escludere te stesso.");
      if (await isFounderUser(sql, uid)) throw new Error("Il fondatore non si può escludere.");
      const exists = await sql<{ id: string }>`select id from "user" where id = ${uid} limit 1`;
      if (!exists[0]) throw new Error("Account non trovato.");
    }
    const origin = data.userId;
    for (const uid of targets) {
      await sql`delete from esclusioni where kind = 'allow' and key = ${uid}`;
      await sql`
        insert into esclusioni (kind, key, origin, note, created_by)
        values ('user', ${uid}, ${origin}, ${uid === origin ? data.note : "stesso dispositivo"}, ${context.userId})
        on conflict (kind, key) do update set origin = excluded.origin, note = excluded.note, created_by = excluded.created_by, created_at = now()`;
      await sql`
        insert into esclusioni (kind, key, origin, note, created_by)
        select 'device', device_id, ${origin}, 'dispositivo usato da un account escluso', ${context.userId}
        from accessi where user_id = ${uid} and device_id <> ''
        on conflict (kind, key) do nothing`;
    }
    const { dropBanCache } = await import("./esclusioni.server");
    dropBanCache();
    return { ok: true, count: targets.length };
  });

/** riammette un account. Quello da cui è nata l'esclusione si porta dietro dispositivi e account collegati */
export const unbanUser = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ userId: clip((input as { userId?: unknown } | null)?.userId, 80) }))
  .handler(async ({ data, context }) => {
    const sql = await db();
    await founderOnly(sql, context.userId);
    const row = await sql<{ origin: string }>`select origin from esclusioni where kind = 'user' and key = ${data.userId} limit 1`;
    const origin = row[0]?.origin;
    if (!origin) return { ok: true, count: 0 };
    let count = 1;
    if (origin === data.userId) {
      const linked = await sql<{ n: number }>`select count(*)::int as n from esclusioni where kind = 'user' and origin = ${origin}`;
      count = asNum(linked[0]?.n, 1);
      await sql`delete from esclusioni where origin = ${origin} and kind in ('user', 'device')`;
    } else {
      // account collegato riammesso da solo: resta ammesso anche se usa un dispositivo escluso
      await sql`delete from esclusioni where kind = 'user' and key = ${data.userId}`;
      await sql`
        insert into esclusioni (kind, key, origin, note, created_by) values ('allow', ${data.userId}, ${origin}, 'riammesso dal fondatore', ${context.userId})
        on conflict (kind, key) do nothing`;
    }
    const { dropBanCache } = await import("./esclusioni.server");
    dropBanCache();
    return { ok: true, count };
  });

/** numero WhatsApp del fondatore (solo cifre, con il prefisso internazionale), dalla variabile del server */
function founderWhatsapp() {
  const raw = (process.env.FOUNDER_WHATSAPP ?? "").replace(/[^\d]/g, "");
  if (!raw) return "";
  if (raw.length === 10 && raw.startsWith("3")) return `39${raw}`;
  return raw.replace(/^00/, "");
}

/**
 * Per la schermata di chi è escluso: è davvero escluso (sessione attuale e dispositivo)? Se sì, il contatto
 * WhatsApp del fondatore. Senza authMiddleware, che fermerebbe proprio questa richiesta.
 */
export const accessHelp = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ deviceId: clip((input as { deviceId?: unknown } | null)?.deviceId, 64) }))
  .handler(async ({ data }) => {
    const { getSessionUser } = await import("@/lib/auth/verify.server");
    const { assertSameSiteRequest } = await import("@/lib/auth/isolation.server");
    assertSameSiteRequest();
    let userId = "";
    try {
      userId = (await getSessionUser())?.id ?? "";
    } catch {
      userId = "";
    }
    if (!userId) return { blocked: false, whatsapp: "" };
    const { isBlocked } = await import("./esclusioni.server");
    const blocked = await isBlocked(userId, data.deviceId);
    return { blocked, whatsapp: blocked ? founderWhatsapp() : "" };
  });
