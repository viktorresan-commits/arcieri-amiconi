/**
 * Le gare che ci sono solo sul portale FITAST (nessuno le ha aggiunte nell'app) arrivano all'app con un numero
 * negativo: meno il numero della gara sul portale. Alla prima cosa salvata (punteggio, piazzole, cartellino,
 * compagni di piazzola) diventano una gara vera dell'app, collegata al portale («fitast:numero» nelle note):
 * così si possono segnare le piazzole anche delle gare che nessuno ha messo in calendario.
 */
import type { Sql } from "@/lib/db";
import { asNum } from "./access";
import { championshipName } from "./fitast-ours";
import { titleName } from "./fitast-league";

/** numero e giorno della gara sul portale per un numero negativo dell'app (null: non è una gara del portale) */
export async function portalGaraOf(sql: Sql, competitionId: number): Promise<{ garaId: string; day: string; title: string } | null> {
  if (!(competitionId < 0) || !Number.isInteger(competitionId)) return null;
  const garaId = String(-competitionId);
  const rows = await sql<{ gara_title: string; held_on: string | null }>`
    select gara_title, held_on::text as held_on from fitast_standings
    where gara_id = ${garaId} and held_on is not null
    order by (kind = 'gara-arcieri') desc, (kind = 'gara-piazzole') desc
    limit 1`;
  const day = String(rows[0]?.held_on ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return { garaId, day, title: rows[0]?.gara_title ?? "" };
}

/** il numero vero della gara nell'app: quello dato se positivo, altrimenti la gara del portale (creata se manca) */
export async function realCompetitionId(sql: Sql, competitionId: number, userId: string): Promise<number> {
  if (competitionId > 0) return competitionId;
  const g = await portalGaraOf(sql, competitionId);
  if (!g) throw new Error("Scegli la gara.");
  const pattern = `^fitast:${g.garaId}([^0-9]|$)`;
  const found = await sql<{ id: number }>`select id from competitions where notes ~ ${pattern} order by id limit 1`;
  if (found[0]) return asNum(found[0].id);
  const name = (championshipName(g.title) || titleName(g.title) || `Gara ${g.garaId}`).slice(0, 120);
  const rows = await sql<{ id: number }>`
    insert into competitions (name, starts_on, place, organizer, kind, distance_m, category, signup_deadline, external_url, notes, created_by)
    values (${name}, ${g.day}::date, '', '', 'campionato', null, '', null, '', ${`fitast:${g.garaId}`}, ${userId})
    returning id`;
  return asNum(rows[0].id);
}
