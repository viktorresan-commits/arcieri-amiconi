/**
 * Bonifico alla compagnia già compilato. Chi guida la compagnia (presidente o admin) scrive il conto e gli
 * importi (quota, iscrizione a una gara, evento); ogni iscritto vede i suoi, con i dati pronti da copiare, e
 * dice «ho fatto il bonifico»; chi guida conferma quando il bonifico arriva. L'app non muove denaro.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";
import { asBool, asIso, asNum, clip, db, ensureMember, staffLevel, type MemberRow } from "./access";
import { cleanIban, feeState, ibanOk, payPalUser, revolutUser } from "./bonifico";
import { leadsCompany, myMembership } from "./compagnie.api";
import { peopleOf } from "./segreteria.api";

function dayOf(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const m = String(value ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : "";
}

/** la compagnia di chi chiama e se la guida (presidente, admin della compagnia, o il fondatore dell'app) */
async function who(sql: Sql, me: MemberRow, userId: string) {
  const mine = await myMembership(sql, userId);
  const canManage = (await leadsCompany(sql, userId, mine)) || staffLevel(me) === "super";
  return { companyId: mine.companyId, canManage };
}

async function mustManage(sql: Sql, me: MemberRow, userId: string) {
  const w = await who(sql, me, userId);
  if (!w.canManage) throw new Error("Il conto e gli importi li gestisce il presidente o l'admin della compagnia.");
  return w.companyId;
}

async function feeOf(sql: Sql, feeId: number, companyId: number) {
  const rows = await sql<{ id: number; closed: boolean }>`select id, closed from company_fees where id = ${feeId} and company_id = ${companyId} limit 1`;
  if (!rows[0]) throw new Error("Questo importo non c'è più.");
  return rows[0];
}

export const payBoard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const { companyId, canManage } = await who(sql, me, context.userId);
    const [company, bank, fees, pays] = await Promise.all([
      sql<{ name: string }>`select name from companies where id = ${companyId} limit 1`,
      sql<{ holder: string; iban: string; paypal: string; revolut: string }>`select holder, iban, paypal, revolut from company_bank where company_id = ${companyId} limit 1`,
      sql<{ id: number; title: string; amount_cents: number; due_on: unknown; competition_id: number | null }>`
        select id, title, amount_cents, due_on, competition_id from company_fees where company_id = ${companyId} and not closed order by due_on nulls last, id desc limit 60`,
      sql<{ fee_id: number; user_id: string; declared_at: unknown; confirmed_at: unknown }>`
        select p.fee_id, p.user_id, p.declared_at, p.confirmed_at
        from company_fee_payments p join company_fees f on f.id = p.fee_id
        where f.company_id = ${companyId} and not f.closed`,
    ]);
    const byFee = new Map<number, Map<string, { declaredAt: string | null; confirmedAt: string | null }>>();
    for (const p of pays) {
      const m = byFee.get(asNum(p.fee_id)) ?? new Map();
      m.set(p.user_id, { declaredAt: p.declared_at ? asIso(p.declared_at) : null, confirmedAt: p.confirmed_at ? asIso(p.confirmed_at) : null });
      byFee.set(asNum(p.fee_id), m);
    }
    const people = canManage ? await peopleOf(sql, companyId) : [];
    const hasBank = Boolean(bank[0]?.iban);
    return {
      company: company[0]?.name ?? "",
      canManage,
      // il conto lo vedono solo gli iscritti alla compagnia (questa funzione risponde solo per la propria)
      bank: hasBank ? { holder: bank[0].holder, iban: bank[0].iban } : null,
      // i link PayPal.Me e Revolut.me della compagnia (solo il nome: il link lo costruisce l'app)
      links: { paypal: payPalUser(bank[0]?.paypal), revolut: revolutUser(bank[0]?.revolut) },
      myName: [me.given_name, me.family_name].filter(Boolean).join(" ") || me.nickname || "",
      fees: fees.map((f) => {
        const id = asNum(f.id);
        const mine = byFee.get(id)?.get(context.userId) ?? null;
        return {
          id,
          title: f.title,
          cents: asNum(f.amount_cents),
          dueOn: dayOf(f.due_on),
          competitionId: f.competition_id == null ? null : asNum(f.competition_id),
          state: feeState(mine),
          people: canManage
            ? people.map((p) => {
                const st = byFee.get(id)?.get(p.userId) ?? null;
                return { userId: p.userId, name: p.name, state: feeState(st), declaredOn: st?.declaredAt ? st.declaredAt.slice(0, 10) : "", confirmedOn: st?.confirmedAt ? st.confirmedAt.slice(0, 10) : "" };
              })
            : [],
        };
      }),
    };
  });

export const saveBank = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { holder?: unknown; iban?: unknown };
    return { holder: clip(raw.holder, 70).trim(), iban: cleanIban(raw.iban).slice(0, 34) };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const companyId = await mustManage(sql, me, context.userId);
    if (!data.iban && !data.holder) {
      // si toglie solo il conto: i link PayPal e Revolut della stessa riga restano
      await sql`update company_bank set holder = '', iban = '', updated_by = ${context.userId}, updated_at = now() where company_id = ${companyId}`;
      return { ok: true };
    }
    if (!data.holder) throw new Error("Scrivi a chi è intestato il conto.");
    if (!ibanOk(data.iban)) throw new Error("Questo IBAN non è scritto giusto: controlla lettere e cifre.");
    await sql`
      insert into company_bank (company_id, holder, iban, updated_by, updated_at) values (${companyId}, ${data.holder}, ${data.iban}, ${context.userId}, now())
      on conflict (company_id) do update set holder = excluded.holder, iban = excluded.iban, updated_by = excluded.updated_by, updated_at = now()`;
    // si rilegge: «salvato» si dice solo se il conto è davvero nel database
    const saved = await sql<{ iban: string }>`select iban from company_bank where company_id = ${companyId} limit 1`;
    if (saved[0]?.iban !== data.iban) throw new Error("Il conto non è stato salvato: riprova tra poco.");
    return { ok: true };
  });

/** i link PayPal.Me e Revolut.me della compagnia (vuoti per toglierli) */
export const savePayLinks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { paypal?: unknown; revolut?: unknown };
    return { paypal: clip(raw.paypal, 120).trim(), revolut: clip(raw.revolut, 120).trim() };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const companyId = await mustManage(sql, me, context.userId);
    const paypal = payPalUser(data.paypal);
    const revolut = revolutUser(data.revolut);
    if (data.paypal && !paypal) throw new Error("Il link PayPal non va: deve essere come paypal.me/NomeDellaCompagnia.");
    if (data.revolut && !revolut) throw new Error("Il link Revolut non va: deve essere come revolut.me/nomedellacompagnia.");
    await sql`
      insert into company_bank (company_id, paypal, revolut, updated_by, updated_at) values (${companyId}, ${paypal}, ${revolut}, ${context.userId}, now())
      on conflict (company_id) do update set paypal = excluded.paypal, revolut = excluded.revolut, updated_by = excluded.updated_by, updated_at = now()`;
    return { ok: true };
  });

export const saveFee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { title?: unknown; cents?: unknown; dueOn?: unknown; competitionId?: unknown };
    const due = String(raw.dueOn ?? "").match(/^\d{4}-\d{2}-\d{2}$/)?.[0] ?? "";
    const comp = Math.round(asNum(raw.competitionId));
    return { title: clip(raw.title, 80).trim(), cents: Math.round(asNum(raw.cents)), dueOn: due, competitionId: comp > 0 ? comp : 0 };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const companyId = await mustManage(sql, me, context.userId);
    if (data.title.length < 3) throw new Error("Scrivi per cosa è l'importo (per esempio: Iscrizione Torneo di primavera).");
    if (!(data.cents >= 1 && data.cents <= 999_999)) throw new Error("Scrivi un importo tra 0,01 e 9.999,99 €.");
    const open = await sql<{ n: number }>`select count(*)::int as n from company_fees where company_id = ${companyId} and not closed`;
    if (asNum(open[0]?.n) >= 40) throw new Error("Ci sono già 40 importi aperti: chiudi quelli finiti prima di aggiungerne altri.");
    if (data.competitionId) {
      // l'iscrizione a una gara del calendario: la gara deve esserci, e un solo importo aperto per gara
      const comp = await sql<{ id: number }>`select id from competitions where id = ${data.competitionId} limit 1`;
      if (!comp[0]) throw new Error("Questa gara non c'è più.");
      const dup = await sql<{ id: number }>`select id from company_fees where company_id = ${companyId} and competition_id = ${data.competitionId} and not closed limit 1`;
      if (dup[0]) throw new Error("Per questa gara c'è già un importo: chiudilo in «Quote e iscrizioni» prima di metterne un altro.");
    }
    await sql`insert into company_fees (company_id, title, amount_cents, due_on, competition_id, created_by) values (${companyId}, ${data.title}, ${data.cents}, ${data.dueOn || null}, ${data.competitionId || null}, ${context.userId})`;
    return { ok: true };
  });

/** chiude un importo: sparisce dagli elenchi, i pagamenti segnati restano nel database */
export const closeFee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: asNum((input as { id?: unknown } | null)?.id) }))
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const companyId = await mustManage(sql, me, context.userId);
    await feeOf(sql, data.id, companyId);
    await sql`update company_fees set closed = true where id = ${data.id} and company_id = ${companyId}`;
    return { ok: true };
  });

/** l'arciere dice di aver fatto il bonifico (o lo ritira, finché non è confermato) */
export const declarePaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { feeId?: unknown; on?: unknown };
    return { feeId: asNum(raw.feeId), on: asBool(raw.on) };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    const mine = await myMembership(sql, context.userId);
    const fee = await feeOf(sql, data.feeId, mine.companyId);
    if (fee.closed) throw new Error("Questo importo è chiuso.");
    if (data.on) {
      await sql`
        insert into company_fee_payments (fee_id, user_id, declared_at) values (${data.feeId}, ${context.userId}, now())
        on conflict (fee_id, user_id) do update set declared_at = coalesce(company_fee_payments.declared_at, now())`;
    } else {
      await sql`update company_fee_payments set declared_at = null where fee_id = ${data.feeId} and user_id = ${context.userId} and confirmed_at is null`;
    }
    return { ok: true };
  });

/** chi guida la compagnia conferma che il bonifico è arrivato (o toglie la conferma) */
export const confirmPaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { feeId?: unknown; userId?: unknown; on?: unknown };
    return { feeId: asNum(raw.feeId), userId: clip(raw.userId, 80), on: asBool(raw.on) };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const companyId = await mustManage(sql, me, context.userId);
    await feeOf(sql, data.feeId, companyId);
    const people = await peopleOf(sql, companyId);
    if (!people.some((p) => p.userId === data.userId)) throw new Error("Questa persona non è nella compagnia.");
    if (data.on) {
      await sql`
        insert into company_fee_payments (fee_id, user_id, confirmed_at, confirmed_by) values (${data.feeId}, ${data.userId}, now(), ${context.userId})
        on conflict (fee_id, user_id) do update set confirmed_at = now(), confirmed_by = excluded.confirmed_by`;
    } else {
      await sql`update company_fee_payments set confirmed_at = null, confirmed_by = null where fee_id = ${data.feeId} and user_id = ${data.userId}`;
    }
    return { ok: true };
  });

/** le iscrizioni alle gare che l'arciere ha segnato pagate (solo le sue) */
export const garaPays = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    const rows = await sql<{ competition_id: number; amount_cents: number; title: string; day: unknown }>`
      select competition_id, amount_cents, title, day from gara_pays where user_id = ${context.userId} order by day desc nulls last limit 400`;
    return { pays: rows.map((r) => ({ competitionId: asNum(r.competition_id), cents: asNum(r.amount_cents), title: r.title, day: dayOf(r.day) })) };
  });

/**
 * L'arciere segna pagata (o non più pagata) l'iscrizione a una gara: basta la sua parola. Se la compagnia ha un
 * importo collegato a quella gara, chi la guida lo vede fra quelli da confermare.
 */
export const setGaraPaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { competitionId?: unknown; cents?: unknown; on?: unknown; title?: unknown; day?: unknown };
    const day = String(raw.day ?? "").match(/^\d{4}-\d{2}-\d{2}$/)?.[0] ?? "";
    return { competitionId: Math.round(asNum(raw.competitionId)), cents: Math.round(asNum(raw.cents)), on: asBool(raw.on), title: clip(raw.title, 120).trim(), day };
  })
  .handler(async ({ data, context }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    if (!data.competitionId) throw new Error("Questa gara non c'è più.");
    if (data.on && !(data.cents >= 0 && data.cents <= 999_999)) throw new Error("Scrivi un importo tra 0 e 9.999,99 €.");
    if (data.on) {
      await sql`
        insert into gara_pays (user_id, competition_id, amount_cents, title, day) values (${context.userId}, ${data.competitionId}, ${data.cents}, ${data.title}, ${data.day || null})
        on conflict (user_id, competition_id) do update set amount_cents = excluded.amount_cents, title = excluded.title, day = excluded.day`;
    } else {
      await sql`delete from gara_pays where user_id = ${context.userId} and competition_id = ${data.competitionId}`;
    }
    // l'importo che la compagnia ha collegato a questa gara, se c'è: segue la parola dell'arciere (la conferma resta a chi guida)
    if (data.competitionId > 0) {
      const mine = await myMembership(sql, context.userId);
      const fee = await sql<{ id: number }>`select id from company_fees where company_id = ${mine.companyId} and competition_id = ${data.competitionId} and not closed limit 1`;
      if (fee[0]) {
        const feeId = asNum(fee[0].id);
        if (data.on) {
          await sql`
            insert into company_fee_payments (fee_id, user_id, declared_at) values (${feeId}, ${context.userId}, now())
            on conflict (fee_id, user_id) do update set declared_at = coalesce(company_fee_payments.declared_at, now())`;
        } else {
          await sql`update company_fee_payments set declared_at = null where fee_id = ${feeId} and user_id = ${context.userId} and confirmed_at is null`;
        }
      }
    }
    return { ok: true };
  });
