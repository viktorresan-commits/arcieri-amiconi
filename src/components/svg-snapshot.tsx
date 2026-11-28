import { useEffect, useRef, useState, type ReactElement } from "react";
import { lastSnapshot, requestSnapshot } from "@/lib/arcieri/svg-snapshot";

/**
 * Una figura vettoriale mostrata come immagine (vedi lib/arcieri/svg-snapshot): riempie il riquadro del
 * genitore. Si prepara quando la scheda arriva vicino allo schermo; finché non è pronta il riquadro resta
 * vuoto (lo sfondo della nicchia), e se non si riesce a farne un'immagine si disegna dal vivo come prima.
 * `id` deve cambiare quando cambia il disegno (aspetto, stemmi…); `ready` false: non ancora (dati in arrivo).
 */
export function SvgSnapshot({ id, render, className = "", ready = true }: { id: string; render: () => ReactElement; className?: string; ready?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null | undefined>(() => (typeof window === "undefined" ? undefined : lastSnapshot(id)));
  const [live, setLive] = useState(false);
  const make = useRef(render);
  make.current = render;
  useEffect(() => {
    const el = ref.current;
    if (!el || !ready || live) return;
    let alive = true;
    let asked = false;
    const ask = () => {
      if (asked) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      asked = true;
      void requestSnapshot(id, () => make.current(), r.width, r.height).then((u) => {
        if (!alive) return;
        if (u) setUrl(u);
        else setLive(true);
      });
    };
    if (typeof IntersectionObserver === "undefined") {
      ask();
      return () => {
        alive = false;
      };
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) ask();
      },
      { rootMargin: "500px 0px" },
    );
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [id, ready, live]);
  return (
    <span ref={ref} className={`absolute inset-0 block ${className}`}>
      {live ? render() : url ? <img src={url} alt="" draggable={false} decoding="async" className="pointer-events-none block h-full w-full select-none" /> : null}
    </span>
  );
}
