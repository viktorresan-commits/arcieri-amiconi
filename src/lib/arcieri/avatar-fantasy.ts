/**
 * Accessori fantasy dell'arciere: quattro posti (schiena, testa, intorno, ai piedi), 25 scelte ciascuno più
 * «niente». Un pezzo per posto, tutti abbinabili fra loro e con qualsiasi abito, cappello e stile.
 */
export type FxItem = readonly [id: string, label: string];
export type FxSlot = "fxBack" | "fxHead" | "fxAround" | "fxGround";

export const FX_BACK: readonly FxItem[] = [
  ["nessuno", "Niente"],
  ["ali-bianche", "Ali bianche"], ["ali-nere", "Ali nere"], ["ali-oro", "Ali d'oro"], ["ali-fenice", "Ali di fenice"], ["ali-celesti", "Ali celesti"], ["ali-ottone", "Ali d'ottone"],
  ["pipistrello-nere", "Ali di pipistrello"], ["pipistrello-rosse", "Pipistrello rosse"], ["pipistrello-viola", "Pipistrello viola"],
  ["drago-verdi", "Ali di drago verdi"], ["drago-rosse", "Ali di drago rosse"], ["drago-blu", "Ali di drago blu"],
  ["fata-azzurre", "Ali di fata azzurre"], ["fata-rosa", "Ali di fata rosa"], ["fata-verdi", "Ali di fata verdi"],
  ["farfalla-arancio", "Farfalla arancio"], ["farfalla-blu", "Farfalla blu"], ["farfalla-viola", "Farfalla viola"],
  ["luce-oro", "Ali di luce d'oro"], ["luce-azzurra", "Ali di luce azzurra"],
  ["spade", "Spade incrociate"], ["bastone", "Bastone del mago"], ["scudo", "Scudo tondo"], ["stendardo", "Stendardo"], ["coda-volpe", "Coda di volpe"],
];
export const FX_HEAD: readonly FxItem[] = [
  ["nessuno", "Niente"],
  ["corna-piccole", "Cornetti"], ["corna-ariete", "Corna d'ariete"], ["corna-demone", "Corna lunghe"], ["corna-drago", "Corna di drago"], ["corna-cervo", "Palchi di cervo"], ["unicorno", "Corno d'unicorno"],
  ["orecchie-gatto", "Orecchie di gatto"], ["orecchie-volpe", "Orecchie di volpe"], ["orecchie-coniglio", "Orecchie di coniglio"], ["orecchie-lupo", "Orecchie di lupo"], ["antenne", "Antenne di fata"],
  ["aureola-oro", "Aureola d'oro"], ["aureola-azzurra", "Aureola azzurra"], ["aureola-nera", "Aureola nera"],
  ["fiamma-rossa", "Fiamma"], ["fiamma-blu", "Fiamma blu"], ["fiamma-verde", "Fiamma verde"],
  ["stella", "Stella"], ["luna", "Falce di luna"], ["cristallo", "Cristallo"], ["runa", "Runa"], ["corona-luce", "Corona di luce"], ["corona-ghiaccio", "Corona di ghiaccio"], ["corona-fiori", "Corona di fiori"], ["occhio", "Occhio veggente"],
];
export const FX_AROUND: readonly FxItem[] = [
  ["nessuno", "Niente"],
  ["lucciole", "Lucciole"], ["sfere-oro", "Sfere d'oro"], ["sfere-azzurre", "Sfere azzurre"], ["sfere-viola", "Sfere viola"], ["fatui-blu", "Fuochi fatui blu"], ["fatui-verdi", "Fuochi fatui verdi"],
  ["scintille", "Scintille"], ["braci", "Braci"], ["stelle", "Stelle"], ["neve", "Neve"], ["foglie", "Foglie"], ["foglie-autunno", "Foglie d'autunno"],
  ["petali-rosa", "Petali rosa"], ["petali-bianchi", "Petali bianchi"], ["bolle", "Bolle"], ["piume", "Piume"], ["farfalle", "Farfalle"], ["pipistrelli", "Pipistrelli"], ["corvi", "Corvi"],
  ["rune-oro", "Rune d'oro"], ["rune-azzurre", "Rune azzurre"], ["cristalli", "Cristalli"], ["fulmini", "Fulmini"], ["pianeti", "Lune in orbita"], ["cuori", "Cuori"],
];
export const FX_GROUND: readonly FxItem[] = [
  ["nessuno", "Niente"],
  ["cerchio-oro", "Cerchio magico d'oro"], ["cerchio-azzurro", "Cerchio azzurro"], ["cerchio-viola", "Cerchio viola"], ["cerchio-rosso", "Cerchio rosso"], ["cerchio-verde", "Cerchio verde"],
  ["fiamme-rosse", "Fiamme"], ["fiamme-blu", "Fiamme blu"], ["fiamme-verdi", "Fiamme verdi"],
  ["nebbia-bianca", "Nebbia"], ["nebbia-viola", "Nebbia viola"], ["nebbia-verde", "Nebbia verde"],
  ["ghiaccio", "Ghiaccio"], ["cristalli", "Cristalli"], ["erba", "Erba e fiori"], ["funghi", "Funghi"], ["radici", "Radici"], ["acqua", "Acqua"], ["lava", "Lava"],
  ["nuvola", "Nuvola"], ["ombra", "Ombra viva"], ["stelle", "Polvere di stelle"], ["foglie", "Foglie cadute"], ["petali", "Tappeto di petali"], ["pietra", "Pietra antica"], ["ragnatela", "Ragnatela"],
];
export const FX_SLOTS: readonly { key: FxSlot; label: string; items: readonly FxItem[] }[] = [
  { key: "fxBack", label: "Sulla schiena", items: FX_BACK },
  { key: "fxHead", label: "Sulla testa", items: FX_HEAD },
  { key: "fxAround", label: "Intorno", items: FX_AROUND },
  { key: "fxGround", label: "Ai piedi", items: FX_GROUND },
];
/** una scelta salvata che non esiste (più) vale «niente» */
export function fxValue(slot: FxSlot, v: unknown): string {
  const items = FX_SLOTS.find((s) => s.key === slot)!.items;
  return typeof v === "string" && items.some((i) => i[0] === v) ? v : "nessuno";
}
