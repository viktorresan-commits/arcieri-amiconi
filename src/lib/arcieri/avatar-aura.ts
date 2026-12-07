/** aloni di luce: un bagliore morbido dietro l'arciere (un solo ovale sfumato: non pesa sul disegno) */
export const AURAS: [string, string, string][] = [["nessuna", "Nessuno", ""], ["verde", "Verde elfico", "#5ff0d0"], ["oro", "Oro", "#f6d24f"], ["azzurro", "Azzurro", "#7cc4ff"], ["viola", "Viola", "#c4a2f2"], ["fuoco", "Fuoco", "#ff8a4d"], ["luna", "Luce di luna", "#eaf6ff"]];

/** colore dell'alone di luce, o null se spento */
export function auraColor(id: string): string | null {
  return AURAS.find((q) => q[0] === id)?.[2] || null;
}
