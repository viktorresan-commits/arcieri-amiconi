-- Gli aspetti precedenti dell'arciere: ogni volta che il profilo cambia, quello di prima resta qui (gli ultimi 30).
-- Serve a riprenderlo se un telefono lo copre per sbaglio.
create table if not exists avatar_history (
  id bigserial primary key,
  user_id text not null,
  look jsonb not null,
  saved_at timestamptz not null default now()
);
create index if not exists avatar_history_user on avatar_history (user_id, id desc);
