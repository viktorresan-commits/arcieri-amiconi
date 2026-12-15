import { useEffect, useRef } from "react";

/**
 * Ferma i movimenti di un riquadro quando non si vede. La scena in cima al profilo ha una cinquantina di
 * animazioni senza fine (stelle, lucciole, bandiere, respiro dell'arciere): continuavano a girare anche con la
 * scena scorsa via, tenendo il telefono al lavoro mentre si leggeva il resto della pagina. Fuori dallo schermo il
 * riquadro prende «aa-still» (movimenti in pausa); quando torna in vista riprendono da dov'erano.
 */
export function useStillAway<T extends Element>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // un poco di margine: quando compare sta già muovendosi
    const io = new IntersectionObserver(([e]) => el.classList.toggle("aa-still", !e.isIntersecting), { rootMargin: "80px 0px" });
    io.observe(el);
    return () => {
      io.disconnect();
      el.classList.remove("aa-still");
    };
  }, []);
  return ref;
}
