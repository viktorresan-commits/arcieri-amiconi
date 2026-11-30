/**
 * Esclusioni decise dal fondatore e registro degli accessi (solo server).
 *
 * Ogni chiamata al server di una persona collegata passa da accessGate (vedi authMiddleware):
 * - l'account escluso non può fare niente: ogni richiesta risponde ACCESS_BLOCKED e l'app mostra solo la
 *   schermata "Accesso non disponibile" con il contatto del fondatore. Nessuna notifica, nessuna email;
 * - un account NUOVO (registrato dopo l'esclusione) che entra da un dispositivo usato dall'escluso viene
 *   escluso anche lui: così l'escluso non rientra registrandosi con un altro account. Gli account che
 *   esistevano già (un familiare sullo stesso telefono) non vengono toccati;
 * - i dispositivi da cui entra un account escluso diventano dispositivi esclusi.
 * Il dispositivo è un codice casuale salvato sul telefono o nel browser: chi cancella i dati dell'app o
 * cambia telefono e account non viene riconosciuto (nessun sistema lo garantisce senza schedare il telefono).
 *
 * Le esclusioni stanno in memoria per un minuto per istanza del server: niente lettura del database a ogni
 * richiesta. L'ultimo accesso si scrive al più ogni 5 minuti per persona e dispositivo.
 */
import { getRequest } from "@tanstack/react-start/server";
import { getSql, type Sql } from "@/lib/db";

import { ACCESS_BLOCKED } from "./esclusioni-shared";

export { ACCESS_BLOCKED };

type Row = { kind: string; key: string; origin: string; created_at: unknown };
type Cache = {
  at: number;
  users: Map<string, string>;
  devices: Map<string, { origin: string; at: number }>;
  allow: Set<string>;
};

const TTL = 60_000;
const SEEN_EVERY = 5 * 60_000;
let cache: Cache | null = null;
let loading: Promise<Cache> | null = null;
/** account e dispositivo già controllati contro i dispositivi esclusi (account vecchio: passa) */
const checked = new Map<string, number>();
/** ultimo accesso scritto, per non scrivere a ogni richiesta */
const seen = new Map<string, number>();

function ms(value: unknown) {
  const t = value instanceof Date ? value.getTime() : new Date(String(value)).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** codice del dispositivo mandato dall'app: lettere, cifre e trattini, al più 64 */
export function cleanDeviceId(value: unknown) {
  const s = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z0-9-]{8,64}$/.test(s) ? s : "";
}

async function load(sql: Sql): Promise<Cache> {
  const rows = await sql<Row>`select kind, key, origin, created_at from esclusioni`;
  const next: Cache = { at: Date.now(), users: new Map(), devices: new Map(), allow: new Set() };
  for (const r of rows) {
    if (r.kind === "user") next.users.set(r.key, r.origin);
    else if (r.kind === "device") next.devices.set(r.key, { origin: r.origin, at: ms(r.created_at) });
    else if (r.kind === "allow") next.allow.add(r.key);
  }
  return next;
}

async function bans(sql: Sql) {
  if (cache && Date.now() - cache.at < TTL) return cache;
  loading ??= load(sql)
    .then((c) => {
      cache = c;
      checked.clear();
      return c;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** dopo una modifica del fondatore: questa istanza rilegge subito (le altre entro un minuto) */
export function dropBanCache() {
  cache = null;
  checked.clear();
}

/** sigla breve del dispositivo per il fondatore: sistema e browser, niente altro */
function deviceLabel(ua: string) {
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iPhone/iPad" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : /Linux/i.test(ua) ? "Linux" : "";
  const app = /; wv\)|ArcieriAmiconi/i.test(ua) ? "app" : /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, app].filter(Boolean).join(" · ");
}

async function touch(sql: Sql, userId: string, deviceId: string, ua: string) {
  const key = `${userId}|${deviceId}`;
  const last = seen.get(key) ?? 0;
  if (Date.now() - last < SEEN_EVERY) return;
  seen.set(key, Date.now());
  if (seen.size > 5000) seen.clear();
  try {
    await sql`
      insert into accessi (user_id, device_id, device) values (${userId}, ${deviceId}, ${deviceLabel(ua)})
      on conflict (user_id, device_id) do update set last_seen = now(),
        device = case when excluded.device = '' then accessi.device else excluded.device end`;
  } catch {
    /* l'ultimo accesso non deve mai fermare l'app */
  }
}

/**
 * Lascia passare o ferma una richiesta. Lancia un Error con ACCESS_BLOCKED se l'account è escluso, o se è
 * un account nuovo entrato da un dispositivo escluso (e allora lo esclude).
 */
export async function accessGate(userId: string, deviceIdRaw: unknown, /** solo per sapere che dispositivo è; senza, lo si legge dalla richiesta */ ua?: string) {
  const deviceId = cleanDeviceId(deviceIdRaw);
  let userAgent = ua ?? "";
  if (ua == null) {
    try {
      userAgent = getRequest()?.headers.get("user-agent") ?? "";
    } catch {
      userAgent = "";
    }
  }
  let sql: Sql;
  try {
    sql = await getSql();
  } catch {
    return;
  }
  let b: Cache;
  try {
    b = await bans(sql);
  } catch {
    // tabella non ancora creata o database lento: non si ferma nessuno
    void touch(sql, userId, deviceId, userAgent);
    return;
  }
  await touch(sql, userId, deviceId, userAgent);
  const origin = b.users.get(userId);
  if (origin) {
    // l'escluso entra da un dispositivo nuovo: anche quello diventa escluso
    if (deviceId && !b.devices.has(deviceId)) {
      b.devices.set(deviceId, { origin, at: Date.now() });
      try {
        await sql`insert into esclusioni (kind, key, origin, note) values ('device', ${deviceId}, ${origin}, 'dispositivo usato da un account escluso') on conflict do nothing`;
      } catch {
        /* riprova alla prossima richiesta */
      }
    }
    throw new Error(ACCESS_BLOCKED);
  }
  if (!deviceId || b.allow.has(userId)) return;
  const dev = b.devices.get(deviceId);
  if (!dev) return;
  const key = `${userId}|${deviceId}`;
  if (checked.has(key)) return;
  // dispositivo escluso: si ferma solo un account registrato dopo l'esclusione
  const rows = await sql<{ created: unknown }>`select "createdAt" as created from "user" where id = ${userId} limit 1`;
  const created = ms(rows[0]?.created);
  if (created && created > dev.at) {
    b.users.set(userId, dev.origin);
    try {
      await sql`insert into esclusioni (kind, key, origin, note) values ('user', ${userId}, ${dev.origin}, 'account nuovo da un dispositivo escluso') on conflict do nothing`;
    } catch {
      /* resta fermato da questa istanza; le altre lo rifermano */
    }
    throw new Error(ACCESS_BLOCKED);
  }
  checked.set(key, Date.now());
}

/** l'account (o l'account nuovo su un dispositivo escluso) è fermato? Per la schermata di chi è escluso */
export async function isBlocked(userId: string, deviceIdRaw: unknown) {
  try {
    await accessGate(userId, deviceIdRaw, "");
    return false;
  } catch (e) {
    return e instanceof Error && e.message === ACCESS_BLOCKED;
  }
}
