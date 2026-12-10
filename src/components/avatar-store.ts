// Aspetto dell'arciere salvato sul telefono e nel profilo: solo dati e funzioni leggere. Sta a parte dal disegno
// (avatar-hero, archer-avatar) perché il guscio dell'app lo usa in ogni pagina e non deve caricare il disegno.
import { useEffect, useMemo, useState } from "react";
import { listAvatars, myAvatar, saveAvatar } from "@/lib/arcieri/avatar.api";
import { avatarSyncStep, sameLook } from "@/lib/arcieri/avatar-sync";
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

/**
 * Tiene allineati l'aspetto di questo telefono e quello del profilo. All'apertura chiede al profilo: un telefono
 * appena installato (o con l'aspetto di partenza) riprende quello salvato; altrimenti manda il proprio quando cambia.
 * L'aspetto di partenza di un telefono nuovo non parte mai verso il profilo.
 */
export function useAvatarSync(shown: AvatarLook, setLook: (look: AvatarLook) => void) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let alive = true;
    myAvatar()
      .then((r) => {
        if (!alive || !r.look) return;
        const state = localLook();
        if (avatarSyncStep({ ...state, serverCustom: r.custom, changed: false }) !== "adotta") return;
        const look = normalizeLook(r.look);
        try {
          localStorage.setItem("aa-avatar-synced", JSON.stringify(look));
        } catch {
          /* niente */
        }
        setLook(look);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setAsked(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!asked) return;
    const text = JSON.stringify(shown);
    let last = "";
    try {
      last = localStorage.getItem("aa-avatar-synced") || "";
    } catch {
      /* niente */
    }
    if (avatarSyncStep({ ...localLook(), serverCustom: false, changed: text !== last }) !== "manda") return;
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
  }, [shown, asked]);
}

/** com'è l'aspetto su questo telefono: mai toccato, o uguale a quello di partenza */
function localLook() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(AVATAR_KEY);
  } catch {
    /* niente */
  }
  if (raw == null) return { localKnown: false, localIsDefault: true };
  try {
    return { localKnown: true, localIsDefault: sameLook(normalizeLook(JSON.parse(raw)) as unknown as Record<string, unknown>, normalizeLook(AVATAR_DEFAULT) as unknown as Record<string, unknown>) };
  } catch {
    return { localKnown: true, localIsDefault: true };
  }
}
