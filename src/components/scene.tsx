import { useEffect, useState, type AnimationEvent } from "react";
import { sectionOf, type StationId } from "@/lib/arcieri/shortcuts";

/**
 * Sfondo della sezione: un dipinto dello stesso mondo del campo di tiro in Casa, uno per sezione e nel suo colore.
 * Gli ambienti (postazione, campo, arena, sala della compagnia) sono scene larghe appoggiate in alto, come una
 * finestra sul mondo: sotto continua il colore della sezione
 * (bottega dell'arco, radura di allenamento, banco degli strumenti, studio sul lago, torneo, biblioteca, cortile della compagnia).
 * I dipinti delle sezioni sono sobri e già scuri (crepuscolo, notte, interni): poche forme, grandi zone vuote dove sta il testo.
 * Le immagini sono già piccole: il telefono non deve sfocarle mentre apre la pagina.
 * Cambiando sezione il nuovo dipinto compare sopra il vecchio. Il dipinto è fermo e in Casa non c'è:
 * lì il campo lo disegna già il gioco, e un secondo strato a tutto schermo pesava sulla grafica del telefono.
 */
export type SceneId = "home" | StationId;

const FILE: Record<SceneId, string> = {
  home: "casa",
  prepara: "ambiente-postazione",
  allena: "ambiente-campo",
  gareggia: "ambiente-arena",
  impara: "ambiente-studio",
  squadra: "ambiente-gilda",
};
/** ambienti: scene larghe, da appoggiare in alto (sotto continua il colore della sezione) */
const AMBIENTE: Partial<Record<SceneId, boolean>> = { prepara: true, allena: true, gareggia: true, impara: true, squadra: true };
const url = (id: SceneId) => `/sfondi/${FILE[id]}.webp`;

export function sceneOf(path: string, search?: unknown): SceneId {
  if (path === "/") return "home";
  return sectionOf(path, search) ?? "allena";
}

let preloaded = false;

export function Scene({ path, search }: { path: string; search?: unknown }) {
  const id = sceneOf(path, search);
  const home = id === "home";
  const [layers, setLayers] = useState<{ id: SceneId; n: number }[]>(() => [{ id, n: 0 }]);
  useEffect(() => {
    setLayers((cur) => {
      const last = cur[cur.length - 1];
      return last?.id === id ? cur : [last, { id, n: last.n + 1 }];
    });
  }, [id]);
  // gli altri dipinti si scaricano con calma, così il cambio di sezione non resta mai vuoto
  useEffect(() => {
    if (preloaded) return;
    preloaded = true;
    const t = window.setTimeout(() => {
      for (const k of Object.keys(FILE) as SceneId[]) if (k !== "home") new Image().src = url(k);
    }, 2500);
    return () => window.clearTimeout(t);
  }, []);
  // a dissolvenza finita resta solo il dipinto nuovo
  const done = (e: AnimationEvent<HTMLSpanElement>) => {
    if (e.animationName === "aa-scene-fade") setLayers((cur) => cur.slice(-1));
  };
  return (
    <div aria-hidden className="aa-scene" data-scene={id}>
      {home
        ? null
        : layers.map((l, i) => {
            if (l.id === "home") return null;
            const fresh = i > 0 && i === layers.length - 1;
            return (
              <span key={l.n} className={fresh ? "aa-scene-layer is-new" : "aa-scene-layer"} onAnimationEnd={fresh ? done : undefined}>
                <span className="aa-scene-img" data-amb={AMBIENTE[l.id as SceneId] ? "1" : undefined} style={{ backgroundImage: `url(${url(l.id)})` }} />
              </span>
            );
          })}
      <span className="aa-scene-veil" />
    </div>
  );
}
