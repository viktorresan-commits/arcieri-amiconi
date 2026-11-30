-- Esclusioni decise dal fondatore e ultimo accesso di ogni persona.
--
-- esclusioni: una riga per account escluso (kind 'user', key = id dell'account), per dispositivo da cui
-- quell'account è entrato (kind 'device', key = codice del dispositivo) e per gli account riammessi a mano
-- nonostante il dispositivo (kind 'allow'). origin è l'account da cui nasce l'esclusione: riammettendo
-- quell'account si tolgono tutte le righe nate da lui.
create table if not exists esclusioni (
  kind text not null,
  key text not null,
  origin text not null,
  note text not null default '',
  created_by text,
  created_at timestamptz not null default now(),
  primary key (kind, key)
);
create index if not exists esclusioni_origin on esclusioni (origin);

-- dispositivi da cui ogni account usa l'app (codice casuale salvato sul telefono o nel browser),
-- con il primo e l'ultimo accesso. Si aggiorna al più ogni pochi minuti.
create table if not exists accessi (
  user_id text not null,
  device_id text not null default '',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  device text not null default '',
  primary key (user_id, device_id)
);
create index if not exists accessi_device on accessi (device_id);
create index if not exists accessi_last on accessi (last_seen desc);
