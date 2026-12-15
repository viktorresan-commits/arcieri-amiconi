import { createFileRoute } from "@tanstack/react-router";

/**
 * Un file dell'app che non c'è (di solito quello di una versione vecchia, chiesto da una pagina rimasta aperta o
 * tenuta sul telefono). I file veri di /assets li dà il servizio prima di arrivare qui. Senza questa risposta il
 * «non trovato» usciva come pagina intera e con la stessa regola dei file veri («tienilo per un anno»): il
 * telefono se lo teneva, e a ogni riapertura quella pagina restava ferma su «L'app non è partita» (tre arcieri
 * fra il 9 e l'11 dicembre). Qui la risposta è corta e non si tiene.
 */
const gone = () => new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export const Route = createFileRoute("/assets/$")({
  server: { handlers: { GET: gone, HEAD: gone } },
});
