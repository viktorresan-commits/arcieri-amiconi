# Serie a settimane, «Il tuo anno», commento dell'allenatore — piano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** serie misurata in settimane, riepilogo dell'anno condivisibile, note dell'allenatore con risposta.

**Architecture:** due moduli puri e testati (`week-streak.ts`, `year-recap.ts`) usati da server e client; il
riepilogo dell'anno estende «Il mio mese» (stessa API e stessa storia su canvas, con aiuti di disegno in
comune); le note sono una tabella nuova con API autorizzata come la scheda Allenatore e avvisi nella
tabella `notifications` esistente.

**Tech Stack:** TanStack Start (createServerFn + authMiddleware), Postgres (`sql` tagged), React 19,
Tailwind; test con `node --experimental-strip-types --test`.

**Spec:** `docs/superpowers/specs/2026-12-01-serie-anno-commenti-design.md`

## Global Constraints

- Testi in italiano, senza emoji, tono sobrio; mai inviti colpevolizzanti.
- Una settimana vale con **almeno 2 giorni diversi** di tiro (allenamenti con frecce + gare con punteggio), lunedì-domenica, ora di Roma.
- Scala premi «Settimane di fila»: **4, 12, 26, 52**. `streak_7` non si assegna più, chi l'ha lo tiene.
- Riquadro dell'anno in Home **dal 1° dicembre al 31 gennaio** (a gennaio l'anno precedente).
- Note: massimo **500 caratteri**; visibili solo ad arciere e allenatore; solo allievi con `share_coach` non falso; l'arciere risponde, non apre discussioni.
- Moduli puri importati dai test con estensione `.ts` e senza import interni (i test girano con node, senza bundler).
- Nessuna dipendenza nuova. Migrazione `migrations/0055_note_allenatore.sql`.

## Review Focus

1. Domenica sera / lunedì mattina: i giorni arrivano già come chiavi di Roma; la settimana cambia di lunedì (test in Task 1).
2. Anno senza tiri o senza gare: pagina vuota gentile, storia senza bersaglio o senza riga gare, nessun errore (Task 5 e 7).
3. Allievo con condivisione spenta, o allenatore di un'altra compagnia: il server rifiuta lettura e scrittura (Task 8).
4. Nota vuota, solo spazi o oltre 500 caratteri: rifiutata con messaggio chiaro (Task 8).
5. Avviso aperto dopo che l'allenamento o l'analisi è stato cancellato: le note spariscono con l'oggetto (on delete cascade), la pagina mostra l'errore che già mostra.

---

### Task 1: Modulo della serie a settimane

**Files:**
- Create: `src/lib/arcieri/week-streak.ts`
- Test: `src/lib/arcieri/week-streak.test.ts`
- Modify: `package.json` (script `test`: aggiungere i due file di test nuovi di questo piano)

**Interfaces:**
- Produces: `WEEK_DAYS_NEEDED = 2`; `type WeekStreak = { weeks: number; thisWeekDays: number; best: number; need: number }`;
  `mondayOf(day: string): string` (YYYY-MM-DD → lunedì YYYY-MM-DD, aritmetica UTC);
  `weekStreak(days: Iterable<string>, today: string, need = WEEK_DAYS_NEEDED): WeekStreak`.
  Regole: giorni distinti, ignorati quelli dopo `today`; `weeks` parte dalla settimana in corso se già valida,
  altrimenti dalla precedente, e conta all'indietro le settimane valide consecutive; `best` = serie più lunga
  in tutta la storia.

- [ ] Step 1: test `mondayOf`: `2026-12-01`→`2026-11-30`, `2026-11-29`→`2026-11-23`, `2027-01-01`→`2026-12-28`.
- [ ] Step 2: test `weekStreak`: vuoto → `{weeks:0,thisWeekDays:0,best:0,need:2}`; 2 giorni in ciascuna delle 3 settimane precedenti e 0 in corso → weeks 3, thisWeekDays 0; in corso con 2 giorni + 2 precedenti valide → weeks 3; settimana con 1 solo giorno spezza; stesso giorno ripetuto conta una volta; serie passata di 5 e attuale 1 → best 5, weeks 1.
- [ ] Step 3: `node --experimental-strip-types --test src/lib/arcieri/week-streak.test.ts` → FAIL (modulo assente).
- [ ] Step 4: implementare; rilanciare → PASS. Aggiungere il file allo script `test`.
- [ ] Step 5: commit.

### Task 2: Serie a settimane in Home

**Files:**
- Modify: `src/lib/arcieri/training.api.ts` (`dashboard`, righe ~968-990: sostituire il calcolo `streak` a giorni)
- Modify: `src/components/journey.tsx` (props e testi della riga con la fiamma)
- Modify: `src/routes/_app/index.tsx:331`

**Interfaces:**
- Consumes: `weekStreak`, `WEEK_DAYS_NEEDED` (Task 1); `romeDayKey` da `./time`.
- Produces: `dashboard()` restituisce `streak: WeekStreak` al posto del numero.
  Giorni: `romeDayKey(c.startedAt)` delle card con frecce + `starts_on` delle gare con punteggio (stessa condizione `scored` del ciclo esistente).
- `JourneyCard({ totalArrows, weekArrows, streak }: { …; streak: WeekStreak })`. Testi:
  titolo `N settimane di fila` / `1 settimana di fila` / `Nessuna serie aperta`;
  sotto `Questa settimana: X giorni su 2` e, se X < 2, `Tira ancora entro domenica`, altrimenti `Settimana fatta`.
  Il commento in testa al file dice «serie di settimane».

- [ ] Step 1: modifiche; bundle-check di `index.tsx` con esbuild (comando in LEGGIMI del progetto) → nessun errore.
- [ ] Step 2: commit.

### Task 3: Premi «Settimane di fila»

**Files:**
- Modify: `src/lib/arcieri/prize-ladders.ts` (`LadderId` + voce in `LADDERS`)
- Modify: `src/components/prize-mark.tsx:8` (`FAMILY_OF.settimane = "flame"`)
- Modify: `src/lib/arcieri/badges.ts:64-75,119` (via il conteggio a giorni e `streak_7`)

**Interfaces:**
- Consumes: `weekStreak` (Task 1).
- Produces: scala `{ id: "settimane", unit: "settimane di fila", one: "settimana di fila", steps: steps("weeks", [4, 12, 26, 52], (n) => `${n} settimane di fila`) }`;
  in `syncBadges`: `settimane: weekStreak([...days, ...loads.map((l) => l.day)], romeDayKey(new Date().toISOString())).best`.
  `streak_7` resta in `SINGLE_PRIZES` (chi l'ha lo vede ancora) ma non entra più in `codes`.

- [ ] Step 1: modifiche; tsc isolato sui tre file → nessun errore nuovo.
- [ ] Step 2: commit.

### Task 4: Sfida del giorno contata a settimana

**Files:** Modify: `src/routes/_app/sfida-giorno.tsx`

**Interfaces:** Consumes: `mondayOf` (Task 1). La striscia mostra lunedì-domenica della settimana in corso;
al posto di «Serie: N giorni» → `Questa settimana: N sfide` (`1 sfida`). Lede della pagina senza «serie».

- [ ] Step 1: modifica; bundle-check → ok. Step 2: commit.

### Task 5: Modulo puro del riepilogo dell'anno

**Files:** Create: `src/lib/arcieri/year-recap.ts`; Test: `src/lib/arcieri/year-recap.test.ts`

**Interfaces:**
- `recapYearFor(date: Date): number` — gennaio → anno precedente, altrimenti anno in corso.
- `showYearCard(date: Date): boolean` — vero a dicembre e gennaio.
- `avgRise(months: { month: string; arrows: number; tenths: number }[], minArrows = 30): { from: number; to: number } | null`
  (`tenths` = somma dei decimi del mese); mesi con almeno `minArrows` frecce in ordine; `k = min(3, floor(n/2))`;
  `from` = media dei primi k, `to` = media degli ultimi k (pesate per frecce); `null` se n < 2.
- `busiestMonth(arrowsByMonth: Record<string, number>): string | null` — chiave `YYYY-MM` con più frecce, a parità la più recente.

- [ ] Step 1: test: `recapYearFor(new Date(2027,0,15))`→2026, `(2026,11,1)`→2026; `showYearCard` vero per dic/gen, falso a novembre; `avgRise` con 1 mese → null, con 4 mesi validi usa 2+2, ignora mesi sotto 30 frecce; `busiestMonth({})`→null.
- [ ] Step 2: FAIL; Step 3: implementare → PASS; aggiungere allo script `test`; commit.

### Task 6: API dell'anno

**Files:** Modify: `src/lib/arcieri/riepilogo.api.ts` (nuova `yearSummary` accanto a `monthSummary`)

**Interfaces:**
- Consumes: `avgRise`, `busiestMonth`, `recapYearFor` (Task 5); `weekStreak` (Task 1); `garaLoads` da `./gara-volume`; `romeDayKey`.
- Produces: `yearSummary({ data: { year } })` (anno 2019…anno in corso, altrimenti `recapYearFor(new Date())`) →
  `{ year, name, company, arrows, sessions, days, gare: { count, bestRank: number | null, bestName: string }, avg: number | null, rise: { from; to } | null, best: { points; max } | null, busiest: string | null /* nome del mese */, prizes: number, longestWeeks: number, rank: { pos; of } | null, dots }`.
  `arrows` = frecce degli allenamenti + `arrows` delle gare dell'anno; `prizes` = `user_achievements.unlocked_at` nell'anno;
  `longestWeeks` = `weekStreak` dei giorni dell'anno (allenamenti + gare), campo `best`; `rank` come nel mese ma sull'anno;
  `dots` fino a 120 frecce con posizione. Miglior volée come nel mese.

- [ ] Step 1: implementare; tsc isolato → nessun errore nuovo. Step 2: commit.

### Task 7: Storia dell'anno e riquadro in Home

**Files:**
- Create: `src/components/story-draw.ts` (aiuti di disegno condivisi)
- Create: `src/components/year-story.tsx`
- Modify: `src/routes/_app/riepilogo.tsx` (scheda «L'anno», `vista=anno`, titolo «Il mio anno» quando attiva; il disegno del mese usa gli aiuti condivisi senza cambiare aspetto)
- Modify: `src/routes/_app/index.tsx` (riquadro nella sezione Progressi quando `showYearCard(new Date())`)

**Interfaces:**
- `story-draw.ts`: `W = 1080`, `H = 1920`, `cssVar`, `roundRect`, `num`, `drawBackdrop(ctx, kicker: string, title: string, name: string)`, `drawTarget(ctx, dots)`, `drawBoxes(ctx, boxes: { v: string; l: string; c: string }[])`, `drawFooter(ctx, lines: string[], company: string)`, `shareCanvas(canvas, fileName, text): Promise<string>` (messaggio da mostrare, "" se condiviso).
- `YearStory()`: anno con frecce avanti/indietro (non oltre l'anno in corso, non prima del 2019), `useLoad("year-"+year, …)`; vuoto: «Nessun tiro nel {anno}». Storia: kicker `ARCIERI AMICONI · IL MIO ANNO`, titolo l'anno, bersaglio con i punti (se ci sono), riquadri frecce / allenamenti / gare (`miglior posto N°`) / media in decimi (`+x dall'inizio` se `rise`), righe: mese con più frecce, serie più lunga in settimane, premi dell'anno, posto in compagnia (massimo 3).
- Home: `Link to="/riepilogo" search={{ vista: "anno" }}` con `AppIcon` esistente, titolo `Il tuo {anno}`, sotto `Frecce, gare e progressi dell'anno, da condividere`.

- [ ] Step 1: estrarre gli aiuti e rifare il mese con essi; Step 2: storia dell'anno e scheda; Step 3: riquadro in Home.
- [ ] Step 4: bundle-check di `riepilogo.tsx` e `index.tsx`; render della storia del mese prima/dopo nel browser di prova per confermare che non cambia; render della storia dell'anno con dati finti (pieni e vuoti).
- [ ] Step 5: commit.

### Task 8: Note dell'allenatore — tabella e API

**Files:**
- Create: `migrations/0055_note_allenatore.sql`
- Create: `src/lib/arcieri/coach-notes.api.ts`
- Modify: `src/lib/arcieri/istruttore.api.ts:198` (esportare `coachAccess`)

**Interfaces:**
- Tabella `coach_notes(id serial pk, athlete_user_id text, coach_user_id text, author_user_id text, session_id int → sessions on delete cascade, gesture_id int → gestures on delete cascade, block_index int null, end_index int null, body text check 1..500, created_at)`, vincolo: esattamente uno fra `session_id` e `gesture_id`; indici su `(session_id, created_at)` e `(gesture_id, created_at)`.
- `type CoachNote = { id: number; fromCoach: boolean; authorName: string; coachUserId: string; body: string; end: { block: number; end: number } | null; createdAt: string; mine: boolean }`.
- `listCoachNotes({ data: { sessionId?, gestureId? } })` → `{ role: "coach" | "athlete"; notes: CoachNote[]; ends: { block: number; end: number }[] /* solo coach + seduta */ }`.
  Arciere = proprietario dell'oggetto (sessione: `sessions.user_id`; gesto: `members.user_id` di `gestures.member_id`): vede le note di tutti i suoi allenatori.
  Altrimenti `coachAccess` + `share_coach !== false`, vede solo le proprie (`coach_user_id = me`). Altrimenti errore «Queste note non sono per te.».
- `addCoachNote({ data: { sessionId?, gestureId?, body, block?, end?, coachUserId? } })` → `{ id }`. Testo ripulito, 1-500 caratteri
  («Scrivi la nota.» / «Massimo 500 caratteri.»). Allenatore: `coach_user_id = me`. Arciere: solo risposta, `coachUserId` deve avere già una nota su quell'oggetto («Puoi rispondere alle note del tuo allenatore.»).
  Avviso all'altra parte (`on conflict (dedupe) do nothing`, dedupe `cnote-<id>`): all'arciere «Nota dell'allenatore» → `/allenamento/<id>` o `/gesti?g=<id>`; all'allenatore «Risposta di <nome>» → `/istruttore/<memberId>`. Corpo dell'avviso: primi 120 caratteri.
- `deleteCoachNote({ data: { id } })` → solo l'autore.

- [ ] Step 1: migrazione e API; tsc isolato → nessun errore nuovo. Step 2: commit.

### Task 9: Note dell'allenatore — interfaccia

**Files:**
- Create: `src/components/coach-notes.tsx`
- Modify: `src/routes/_app/allenamento.$id.tsx` (dopo la foto del bersaglio, solo se `data.own` e non in modifica)
- Modify: `src/components/gesture-gallery.tsx` (`GestureDetail`: note in fondo; `GestureGallery({ reloadKey, initialOpen })`)
- Modify: `src/components/gesture-hub.tsx`, `src/routes/_app/gesti.tsx` (`?g=<id>` apre lo storico su quell'analisi)
- Modify: `src/routes/_app/istruttore_.$id.tsx` (note nel gesto aperto, nella foto ingrandita, e nuova lista «Ultimi allenamenti» — 8 più recenti, ognuno apribile con le note — in fondo a Progressi)

**Interfaces:**
- `CoachNotes({ sessionId, gestureId }: { sessionId?: number; gestureId?: number })`: per l'arciere senza note non mostra nulla;
  scheda «Note dell'allenatore» con i messaggi (autore, data, «Volée N · bersaglio M» se c'è), cancella sui propri,
  campo di testo con contatore 0/500 e pulsante «Invia nota» (allenatore, con scelta facoltativa della volée fra `ends`) o «Rispondi» (arciere, all'allenatore della nota più recente).
  Linee sottili e componenti del kit esistente (`Card`, `TextArea`, `Button`, `Select`).

- [ ] Step 1: componente e inserimenti; bundle-check dei file toccati.
- [ ] Step 2: render del componente nel browser di prova con risposte finte (allenatore con volée, arciere con due note, arciere senza note).
- [ ] Step 3: commit.

### Task 10: Verifica finale e pubblicazione

- [ ] `npm test` con i due file nuovi (node strip-types) → PASS; tsc isolato su tutti i file toccati → nessun errore nuovo.
- [ ] Push; workflow «Verifica codice» verde (rilanciare se Maven 429); deploy Vercel READY; migrazione 0055 applicata nel build.
- [ ] Revisione di tutto il ramo con un revisore nuovo.
