-- Un importo può essere l'iscrizione a una gara del calendario: così «Paga ora» compare sulla scheda della gara.
alter table company_fees add column if not exists competition_id integer references competitions (id) on delete set null;
create index if not exists company_fees_competition on company_fees (company_id, competition_id) where competition_id is not null;
