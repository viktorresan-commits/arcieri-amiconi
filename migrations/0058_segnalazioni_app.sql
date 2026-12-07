-- Segnalazioni che l'app manda da sola quando non parte o resta in attesa: prima finivano solo nei registri
-- del server, che durano un'ora. Niente dati personali: pagina, tipo, cosa aspettava, tipo di rete, telefono.
create table if not exists app_reports (
  id bigserial primary key,
  kind text not null default '',
  url text not null default '',
  extra text not null default '',
  errs text not null default '',
  ua text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists app_reports_created_idx on app_reports (created_at desc);
