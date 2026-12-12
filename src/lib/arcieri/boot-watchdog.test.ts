// Il controllo di avvio (lo script dentro la pagina) provato con una pagina, un orologio e una rete finti.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { WATCHDOG } from "./boot-watchdog.ts";

type Timer = { at: number; fn: () => void };

function page(opts: { session?: Record<string, string> } = {}) {
  let now = 1_000_000;
  const started = now;
  const timers: Timer[] = [];
  const beacons: { kind: string; extra: string; errs: string[] }[] = [];
  const shown: { html: string; button: { onclick: null | (() => void) } }[] = [];
  const listeners: Record<string, (e: unknown) => void> = {};
  const session = new Map(Object.entries(opts.session ?? {}));
  const state = { loader: false, mainLoader: false, online: true, reloads: 0 };
  const win: Record<string, unknown> = {
    addEventListener: (type: string, fn: (e: unknown) => void) => void (listeners[type] = fn),
  };
  const ctx = createContext({
    window: win,
    document: {
      querySelector: (sel: string) => (sel === ".aa-loading" ? (state.loader || state.mainLoader ? {} : null) : sel === "main.aa-page > .aa-loading:first-child" ? (state.mainLoader ? {} : null) : null),
      createElement: () => {
        const el = {
          html: "",
          button: { onclick: null as null | (() => void) },
          setAttribute() {},
          set innerHTML(v: string) {
            el.html = v;
          },
          querySelector: () => el.button,
          remove: () => void shown.splice(shown.indexOf(el), 1),
        };
        return el;
      },
      body: { appendChild: (el: (typeof shown)[number]) => void shown.push(el) },
    },
    navigator: {
      userAgent: "prova",
      get onLine() {
        return state.online;
      },
      sendBeacon: (_url: string, body: string) => void beacons.push(JSON.parse(body)),
    },
    location: { pathname: "/allenamento", reload: () => void (state.reloads += 1) },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => void session.set(k, String(v)) },
    Date: { now: () => now },
    setTimeout: (fn: () => void, ms: number) => timers.push({ at: now + ms, fn }),
  });
  runInContext(WATCHDOG, ctx);
  return {
    win,
    state,
    beacons,
    shown,
    session,
    /** secondi passati dall'apertura della pagina */
    get seconds() {
      return (now - started) / 1000;
    },
    /** una richiesta di dati partita adesso e ancora in attesa */
    pending(key: string) {
      ((win.__aaPending as Record<string, number> | undefined) ?? (win.__aaPending = {} as Record<string, number>))[key] = now;
    },
    arrived(key: string) {
      delete (win.__aaPending as Record<string, number>)[key];
    },
    /** un file che non si carica (codice, stile, immagine) */
    fail(url: string) {
      listeners.error?.({ target: { src: url } });
    },
    /** fa passare il tempo, eseguendo quello che scade */
    pass(seconds: number) {
      const until = now + seconds * 1000;
      for (;;) {
        const next = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1);
        now = Math.max(now, next.at);
        next.fn();
      }
      now = until;
    },
  };
}

test("il codice dell'app non parte: dopo 12 secondi avviso con «Riprova» e segnalazione", () => {
  const p = page();
  p.pass(11.9);
  assert.equal(p.shown.length, 0);
  p.pass(0.2);
  assert.deepEqual(
    p.beacons.map((b) => b.kind),
    ["non-partita"],
  );
  assert.equal(p.shown.length, 1);
  assert.match(p.shown[0].html, /L'app non è partita/);
  p.shown[0].button.onclick?.();
  assert.equal(p.state.reloads, 1);
});

test("il codice parte in ritardo, dopo l'avviso: l'avviso se ne va da solo", () => {
  const p = page();
  p.pass(12.1);
  assert.equal(p.shown.length, 1);
  p.win.__aaHydrated = 1;
  p.pass(2);
  assert.equal(p.shown.length, 0);
});

test("app partita e pagina pronta: nessun avviso e nessuna segnalazione", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.pass(60);
  assert.equal(p.beacons.length, 0);
  assert.equal(p.shown.length, 0);
});

test("pagina cambiata poco prima dei 12 secondi (dati chiesti da mezzo secondo): niente avviso, niente segnalazione", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.pass(11.5);
  p.state.mainLoader = true;
  p.pending("squad-board-0");
  p.pass(1.2);
  p.arrived("squad-board-0");
  p.state.mainLoader = false;
  p.pass(60);
  assert.equal(p.beacons.length, 0);
  assert.equal(p.shown.length, 0);
});

test("pagina ferma ad aspettare il server dall'avvio: segnalazione «in-attesa» e avviso, che sparisce quando i dati arrivano", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.pass(1);
  p.state.mainLoader = true;
  p.pending("dash-0");
  p.pass(11.1);
  assert.deepEqual(
    p.beacons.map((b) => b.kind),
    ["in-attesa"],
  );
  assert.match(p.beacons[0].extra, /dash-0:11s/);
  assert.equal(p.shown.length, 1);
  assert.doesNotMatch(p.shown[0].html, /non è partita/);
  p.arrived("dash-0");
  p.state.mainLoader = false;
  p.pass(2);
  assert.equal(p.shown.length, 0);
  p.pass(120);
  assert.equal(p.beacons.length, 1);
});

test("dati chiesti tardi che poi restano fermi: si segnala quando l'attesa passa gli 8 secondi, una volta sola", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.pass(11.5);
  p.state.mainLoader = true;
  p.pending("gare-0");
  p.pass(1);
  assert.equal(p.beacons.length, 0);
  p.pass(8.5);
  assert.deepEqual(
    p.beacons.map((b) => b.kind),
    ["in-attesa"],
  );
  assert.equal(p.shown.length, 1);
  p.pass(60);
  assert.equal(p.beacons.length, 1);
  assert.equal(p.shown.length, 1);
});

test("un riquadro che carica dentro una pagina già aperta: si segnala se è fermo, ma senza avviso sopra la pagina", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.pass(1);
  p.state.loader = true;
  p.pending("notes-0");
  p.pass(11.1);
  assert.deepEqual(
    p.beacons.map((b) => b.kind),
    ["in-attesa"],
  );
  assert.equal(p.shown.length, 0);
});

test("senza rete: l'app partita non mostra avvisi", () => {
  const p = page();
  p.win.__aaHydrated = 1;
  p.state.online = false;
  p.state.mainLoader = true;
  p.pending("dash-0");
  p.pass(60);
  assert.equal(p.beacons.length, 0);
  assert.equal(p.shown.length, 0);
});

test("un file del codice non si carica e l'app non parte: la pagina si ricarica da sola, una volta", () => {
  const p = page();
  p.fail("https://app.test/assets/index-C7wrT6ZB.js");
  p.fail("https://app.test/assets/kit-Be7cLQyd.js");
  p.pass(2.9);
  assert.equal(p.state.reloads, 0);
  p.pass(0.2);
  assert.equal(p.state.reloads, 1);
  // la pagina ricaricata (stessa scheda): se il file manca ancora non si ricarica di nuovo, arriva l'avviso
  const again = page({ session: Object.fromEntries(p.session) });
  again.fail("https://app.test/assets/index-C7wrT6ZB.js");
  again.pass(12.1);
  assert.equal(again.state.reloads, 0);
  assert.equal(again.shown.length, 1);
  assert.match(again.shown[0].html, /index-C7wrT6ZB\.js/);
});

test("un file non si carica ma l'app parte lo stesso: non si ricarica", () => {
  const p = page();
  p.fail("https://app.test/assets/charts-DLSmiZbz.js");
  p.pass(1);
  p.win.__aaHydrated = 1;
  p.pass(30);
  assert.equal(p.state.reloads, 0);
});

test("un'immagine o un file di un altro sito che non si carica non fa ricaricare la pagina", () => {
  const p = page();
  p.fail("https://app.test/compagnie/fabriano-stemma.png");
  p.fail("https://app.test/assets/foto-abc.png");
  p.fail("https://fonts.googleapis.com/css2?family=Outfit");
  p.pass(11);
  assert.equal(p.state.reloads, 0);
});

test("senza rete un file che manca non fa ricaricare la pagina", () => {
  const p = page();
  p.state.online = false;
  p.fail("https://app.test/assets/index-C7wrT6ZB.js");
  p.pass(11);
  assert.equal(p.state.reloads, 0);
});
