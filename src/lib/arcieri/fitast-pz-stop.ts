/**
 * Quando smettere di chiedere al portale FITAST le piazzole di una gara una alla volta (pagina delle piazzole,
 * pulsante CERCA). Le tendine arrivano oltre le piazzole usate e, prima della gara, l'elenco può non essere
 * ancora uscito: senza queste regole si leggono decine di pagine vuote. Senza rete: si prova da solo.
 */
export type PzProbe = {
  /** gara ancora da fare */
  future: boolean;
  /** nomi trovati finora in questo turno */
  found: number;
  /** piazzole vuote di fila */
  empty: number;
  /** turno (0 = il primo) */
  turn: number;
  /** numero scritto a mano in un campo di testo, non scelto in una tendina */
  manual: boolean;
  /** nomi trovati in tutto per la gara (anche nella prima pagina) */
  got: number;
};

/** piazzole vuote di fila, all'inizio di una gara da fare, dopo le quali l'elenco si considera non ancora uscito */
export const NOT_OUT_AFTER = 4;

export function pzStop(s: PzProbe): boolean {
  // a mano ci si ferma dopo tre piazzole vuote di fila, una volta visti dei nomi
  if (s.manual && s.empty >= 3 && s.got > 0) return true;
  // finite le piazzole usate dalla gara: quattro vuote di fila dopo i nomi bastano
  if (s.found > 0 && s.empty >= 4) return true;
  // un secondo turno vuoto non si gira tutto
  if (s.turn > 0 && s.found === 0 && s.empty >= 3) return true;
  // gara da fare e nessun nome nelle prime piazzole: l'elenco non è ancora uscito, si riprova più avanti
  if (s.future && s.got === 0 && s.empty >= NOT_OUT_AFTER) return true;
  return false;
}
