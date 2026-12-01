-- Note dell'allenatore su un allenamento (anche su una volée precisa) o su un'analisi del gesto,
-- con le risposte dell'arciere. Le vedono solo l'arciere e l'allenatore della discussione.
-- Si cancellano con l'allenamento o con l'analisi.
create table if not exists coach_notes (
  id serial primary key,
  athlete_user_id text not null,
  coach_user_id text not null,
  author_user_id text not null,
  session_id integer references sessions(id) on delete cascade,
  gesture_id integer references gestures(id) on delete cascade,
  block_index integer,
  end_index integer,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  check ((session_id is null) <> (gesture_id is null))
);
create index if not exists coach_notes_session_idx on coach_notes (session_id, created_at) where session_id is not null;
create index if not exists coach_notes_gesture_idx on coach_notes (gesture_id, created_at) where gesture_id is not null;
create index if not exists coach_notes_athlete_idx on coach_notes (athlete_user_id, created_at desc);
