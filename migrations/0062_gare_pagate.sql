-- Iscrizioni alle gare segnate pagate dall'arciere (anche per le gare lette dal portale, che non hanno una riga
-- in competitions: per questo niente chiave esterna, e nome e giorno restano scritti qui per la cronologia).
create table if not exists gara_pays (
  user_id text not null,
  competition_id integer not null,
  amount_cents integer not null,
  title text not null default '',
  day date,
  paid_at timestamptz not null default now(),
  primary key (user_id, competition_id)
);
