/**
 * Note dell'allenatore: l'allenatore scrive su un allenamento (anche su una volée) o su un'analisi del gesto
 * di un allievo che condivide i suoi allenamenti; l'arciere trova l'avviso in Bacheca e può rispondere.
 * Ogni discussione è fra l'arciere e un allenatore: nessun altro la vede.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { asNum, db } from "./access";
import { coachAccess, nameMap } from "./istruttore.api";
import { cleanNoteBody, noteEnd, noteItem, noteSnippet } from "./coach-notes-rules";

type Sql = Awaited<ReturnType<typeof db>>;
type Item = { sessionId: number | null; gestureId: number | null };

export type CoachNote = {
  id: number;
  /** scritta dall'allenatore (altrimenti è una risposta dell'arciere) */
  fromCoach: boolean;
  authorName: string;
  coachUserId: string;
  body: string;
  end: { block: number; end: number } | null;
  createdAt: string;
  mine: boolean;
};

type NoteRow = { id: number; athlete_user_id: string; coach_user_id: string; author_user_id: string; block_index: number | null; end_index: number | null; body: string; created_at: unknown };

const NOT_YOURS = "Queste note non sono per te.";

/** di chi è l'allenamento o l'analisi */
async function ownerOf(sql: Sql, item: Item): Promise<{ userId: string; memberId: number }> {
  const rows = item.sessionId
    ? await sql<{ user_id: string; member_id: number | null }>`
        select s.user_id, m.id as member_id from sessions s left join members m on m.user_id = s.user_id where s.id = ${item.sessionId} limit 1`
    : await sql<{ user_id: string; member_id: number | null }>`
        select m.user_id, m.id as member_id from gestures g join members m on m.id = g.member_id where g.id = ${item.gestureId} limit 1`;
  const r = rows[0];
  if (!r?.user_id) throw new Error("Allenamento o analisi non trovati.");
  return { userId: r.user_id, memberId: asNum(r.member_id) };
}

/** l'arciere è il proprietario; l'allenatore deve poterlo seguire e l'allievo condividere i suoi dati */
async function roleOf(sql: Sql, viewer: string, owner: { userId: string; memberId: number }): Promise<"athlete" | "coach"> {
  if (viewer === owner.userId) return "athlete";
  let shares = false;
  try {
    const { target } = await coachAccess(sql, viewer, owner.memberId);
    shares = target.share_coach !== false;
  } catch {
    throw new Error(NOT_YOURS);
  }
  if (!shares) throw new Error("L'allievo non condivide i suoi allenamenti con l'allenatore.");
  return "coach";
}

function iso(v: unknown) {
  return v instanceof Date ? v.toISOString() : String(v ?? "");
}

export const listCoachNotes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => noteItem(input))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const owner = await ownerOf(sql, data);
    const role = await roleOf(sql, context.userId, owner);
    const rows = await sql<NoteRow>`
      select id, athlete_user_id, coach_user_id, author_user_id, block_index, end_index, body, created_at from coach_notes
      where athlete_user_id = ${owner.userId}
        and (${role === "athlete"} or coach_user_id = ${context.userId})
        and (session_id = ${data.sessionId ?? -1} or gesture_id = ${data.gestureId ?? -1})
      order by created_at, id`;
    const { names } = await nameMap(sql, [...new Set(rows.map((r) => r.author_user_id))]);
    const notes: CoachNote[] = rows.map((r) => ({
      id: asNum(r.id),
      fromCoach: r.author_user_id === r.coach_user_id,
      authorName: names.get(r.author_user_id) ?? (r.author_user_id === r.coach_user_id ? "Allenatore" : "Arciere"),
      coachUserId: r.coach_user_id,
      body: r.body,
      end: r.block_index != null && r.end_index != null ? { block: asNum(r.block_index), end: asNum(r.end_index) } : null,
      createdAt: iso(r.created_at),
      mine: r.author_user_id === context.userId,
    }));
    // all'allenatore, per un allenamento, le volée tirate: può legare la nota a una di loro
    const ends =
      role === "coach" && data.sessionId
        ? (await sql<{ block_index: number; end_index: number }>`
            select distinct block_index, end_index from shots where session_id = ${data.sessionId} order by block_index, end_index`).map((e) => ({ block: asNum(e.block_index), end: asNum(e.end_index) }))
        : [];
    return { role, notes, ends };
  });

export const addCoachNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const o = (input ?? {}) as { body?: unknown; coachUserId?: unknown };
    return { ...noteItem(input), body: cleanNoteBody(o.body), end: noteEnd(input), coachUserId: typeof o.coachUserId === "string" ? o.coachUserId : "" };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const owner = await ownerOf(sql, data);
    const role = await roleOf(sql, context.userId, owner);
    let coachUserId = context.userId;
    if (role === "athlete") {
      // l'arciere risponde soltanto, a un allenatore che ha già scritto su questo allenamento o analisi
      const had = await sql<{ n: number }>`
        select count(*)::int as n from coach_notes
        where athlete_user_id = ${owner.userId} and coach_user_id = ${data.coachUserId} and author_user_id = coach_user_id
          and (session_id = ${data.sessionId ?? -1} or gesture_id = ${data.gestureId ?? -1})`;
      if (!data.coachUserId || !asNum(had[0]?.n)) throw new Error("Puoi rispondere alle note del tuo allenatore.");
      coachUserId = data.coachUserId;
    }
    const end = role === "coach" && data.sessionId ? data.end : null;
    const made = await sql<{ id: number }>`
      insert into coach_notes (athlete_user_id, coach_user_id, author_user_id, session_id, gesture_id, block_index, end_index, body)
      values (${owner.userId}, ${coachUserId}, ${context.userId}, ${data.sessionId}, ${data.gestureId}, ${end?.block ?? null}, ${end?.end ?? null}, ${data.body})
      returning id`;
    const id = asNum(made[0]?.id);
    // avviso in Bacheca all'altra persona della discussione (non indispensabile: se non parte, la nota resta)
    try {
      const { names } = await nameMap(sql, [context.userId]);
      const who = names.get(context.userId) ?? (role === "coach" ? "Il tuo allenatore" : "L'allievo");
      const toUser = role === "coach" ? owner.userId : coachUserId;
      const title = role === "coach" ? "Nota dell'allenatore" : `Risposta di ${who}`;
      const body = role === "coach" ? `${who}: ${noteSnippet(data.body)}` : noteSnippet(data.body);
      const href = role === "coach" ? (data.sessionId ? `/allenamento/${data.sessionId}` : `/gesti?g=${data.gestureId}`) : `/istruttore/${owner.memberId}`;
      await sql`
        insert into notifications (user_id, title, body, href, dedupe)
        values (${toUser}, ${title}, ${body}, ${href}, ${`cnote-${id}`})
        on conflict (dedupe) do nothing`;
    } catch {
      /* l'avviso non è indispensabile */
    }
    return { id };
  });

export const deleteCoachNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: asNum((input as { id?: unknown })?.id) }))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const gone = await sql<{ id: number }>`delete from coach_notes where id = ${data.id} and author_user_id = ${context.userId} returning id`;
    if (!gone.length) throw new Error("Nota non trovata.");
    await sql`delete from notifications where dedupe = ${`cnote-${data.id}`}`.catch(() => undefined);
    return { ok: true };
  });
