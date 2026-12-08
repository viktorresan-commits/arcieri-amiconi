// Aspetto dell'arciere salvato sul telefono e nel profilo: solo dati e funzioni leggere. Sta a parte dal disegno
// (avatar-hero, archer-avatar) perché il guscio dell'app lo usa in ogni pagina e non deve caricare il disegno.
import { useEffect, useMemo, useState } from "react";
import { listAvatars, saveAvatar } from "@/lib/arcieri/avatar.api";
import { AVATAR_DEFAULT, AVATAR_KEY, normalizeLook, type AvatarLook } from "@/lib/arcieri/avatar";
import { useLocalState } from "@/lib/arcieri/local-store";
import { useMainGear } from "@/lib/arcieri/main-gear";

const SHAFT_BY_MATERIAL: Record<string, string> = { legno: "#c99a5e", carbonio: "#1d1f22", alluminio: "#9aa7b2", "carbo-alluminio": "#5b6670", bambu: "#c9b46a" };
const BOW_IDS = ["olimpico", "compound", "nudo", "longbow", "ricurvo", "storico", "asiatico", "flatbow"];

/** Aspetto salvato + (se scelto) arco e frecce dell'attrezzatura principale. */
export function useAvatar() {
  const [raw, setLook] = useLocalState<AvatarLook>(AVATAR_KEY, AVATAR_DEFAULT);
  const look = useMemo(() => normalizeLook(raw), [raw]);
  const main = useMainGear();
  const shown = useMemo<AvatarLook>(() => {
    if (!look.useMain || !main) return look;
    const b = main.bowSpecs ?? {};
    const a = main.arrowSpecs ?? {};
    return {
      ...look,
      bowType: BOW_IDS.includes(b.bowType) ? b.bowType : look.bowType,
      riser: b.riser || look.riser,
      limbs: b.limbs || look.limbs,
      fletch: a.fletch || look.fletch,
      cock: a.cock || look.cock,
      nock: a.nock || look.nock,
      shaft: a.shaft || SHAFT_BY_MATERIAL[a.material ?? ""] || look.shaft,
    };
  }, [look, main]);
  return { look, setLook, shown, main };
}

let teamCache: Promise<Record<string, Record<string, string | boolean>>> | null = null;

/** Aspetti degli arcieri della squadra (per podio e classifiche), caricati una volta. */
export function useTeamAvatars() {
  const [map, setMap] = useState<Record<string, AvatarLook>>({});
  useEffect(() => {
    let alive = true;
    const job = (teamCache ??= listAvatars().catch(() => ({})));
    job.then((raw) => {
      if (!alive) return;
      const out: Record<string, AvatarLook> = {};
      for (const [id, look] of Object.entries(raw)) out[id] = normalizeLook(look);
      setMap(out);
    });
    return () => {
      alive = false;
    };
  }, []);
  return map;
}

/** Manda al profilo l'aspetto attuale (con un attimo di ritardo, solo se è cambiato). */
export function useAvatarSync(shown: AvatarLook) {
  useEffect(() => {
    const text = JSON.stringify(shown);
    let last = "";
    try {
      last = localStorage.getItem("aa-avatar-synced") || "";
    } catch {
      /* niente */
    }
    if (text === last) return;
    const id = window.setTimeout(() => {
      saveAvatar({ data: { look: shown } })
        .then(() => {
          try {
            localStorage.setItem("aa-avatar-synced", text);
          } catch {
            /* niente */
          }
          teamCache = null;
        })
        .catch(() => undefined);
    }, 1800);
    return () => window.clearTimeout(id);
  }, [shown]);
}
