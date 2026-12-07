import { useRef, type PointerEvent } from "react";
import type { Handle, HandleId } from "@/lib/arcieri/point-fix";

/**
 * Maniglie sopra il fotogramma per correggere a mano i punti di arco e freccia: verdi quelli letti bene,
 * arancioni quelli incerti. Si trascinano col dito; il resto (misure, 3D) lo ricalcola chi le usa.
 */
export function PointFix({ handles, onMove }: { handles: Handle[]; onMove: (id: HandleId, x: number, y: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<HandleId | null>(null);
  const at = (e: PointerEvent) => {
    const r = host.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  return (
    <div ref={host} className="absolute inset-0 z-[3] touch-none">
      {handles.map((h) => {
        const c = h.sure ? "#7cf0a8" : "#ffb84d";
        return (
          <button
            key={h.id}
            type="button"
            aria-label={`${h.label}${h.sure ? "" : ", incerto"}: trascina per correggere`}
            className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
            style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = h.id;
            }}
            onPointerMove={(e) => {
              if (drag.current !== h.id) return;
              e.stopPropagation();
              const p = at(e);
              if (p) onMove(h.id, p.x, p.y);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="grid h-5 w-5 place-items-center rounded-full" style={{ background: `${c}40`, boxShadow: `0 0 0 2px ${c}, 0 0 0 4px rgba(0,0,0,.45)` }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
            </span>
            <span className="pointer-events-none absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded-md bg-black/75 px-1.5 py-0.5 text-[0.6rem] font-semibold" style={{ color: c }}>{h.label}</span>
          </button>
        );
      })}
    </div>
  );
}
