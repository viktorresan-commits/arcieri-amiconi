import { cx } from "@/components/kit";
import { PAINT_BOW_COLORS, PAINT_HAIR_COLORS, PAINT_HEADS, PAINT_HUES, PAINT_PANTS_COLORS, PAINT_TUNICS, paintFilter, paintHeadOf, paintTint, type AvatarLook } from "@/lib/arcieri/avatar";

// la cartella cambia numero quando le immagini cambiano: così nessun telefono mescola pezzi vecchi e nuovi
const DIR = "/avatar-dipinto/2";
const layer = "absolute inset-0 h-full w-full select-none";

/**
 * L'arciere "dipinto": immagini sovrapposte nate dalla stessa figura base, così i pezzi combaciano.
 * Sotto il corpo (calvo), poi la tunica (bordi e colletto fermi, stoffa colorabile), in cima i capelli scelti.
 */
const tint = (f: string) => (f === "none" ? undefined : { filter: f });

export function PaintedAvatar({ look, className = "h-96 w-auto" }: { look: Pick<AvatarLook, "paintHead" | "paintTunic" | "paintHue"> & Partial<Pick<AvatarLook, "paintHair" | "paintPants" | "paintBow">>; className?: string }) {
  const tunic = PAINT_TUNICS.some((t) => t.id === look.paintTunic) ? look.paintTunic : "rossa";
  const filter = paintFilter(look.paintHue);
  // il corpo è la figura calva: i capelli (o il viso dell'arciera) sono un pezzo sopra
  const head = paintHeadOf(look);
  const hair = paintTint(PAINT_HAIR_COLORS, look.paintHair);
  const pants = paintTint(PAINT_PANTS_COLORS, look.paintPants);
  const bow = paintTint(PAINT_BOW_COLORS, look.paintBow);
  return (
    <div className={cx("relative", className)} style={{ aspectRatio: "640 / 1090" }} role="img" aria-label="L'arciere dipinto">
      <img src={`${DIR}/base.webp`} alt="" draggable={false} decoding="async" className={layer} />
      {pants === "none" ? null : <img src={`${DIR}/pantaloni.webp`} alt="" draggable={false} decoding="async" className={layer} style={tint(pants)} />}
      {bow === "none" ? null : <img src={`${DIR}/arco.webp`} alt="" draggable={false} decoding="async" className={layer} style={tint(bow)} />}
      <img src={`${DIR}/tunica-${tunic}.webp`} alt="" draggable={false} decoding="async" className={layer} />
      <img src={`${DIR}/tunica-${tunic}-stoffa.webp`} alt="" draggable={false} decoding="async" className={layer} style={filter === "none" ? undefined : { filter }} />
      {head === "calvo" ? null : <img src={`${DIR}/testa-${head}.webp`} alt="" draggable={false} decoding="async" className={layer} />}
      {/* il colore dei capelli tinge solo i capelli (un pezzo a parte), non il viso; l'arciera tiene i suoi */}
      {head === "calvo" || head === "arciera" || hair === "none" ? null : <img src={`${DIR}/testa-${head}-pelo.webp`} alt="" draggable={false} decoding="async" className={layer} style={tint(hair)} />}
    </div>
  );
}

const chip = "aa-chip shrink-0";
const chipOn = "border-[#e0b15a]/60 bg-[#e0b15a]/15 text-[#f1cf8a]";

function Dots({ title, list, value, onPick }: { title: string; list: readonly { id: string; label: string; dot: string }[]; value: string; onPick: (id: string) => void }) {
  const cur = list.some((c) => c.id === value) ? value : "";
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-semibold text-muted">{title}</span>
      <div className="flex flex-wrap gap-2">
        {list.map((c) => (
          <button key={c.id || "base"} type="button" aria-pressed={cur === c.id} aria-label={`${title}: ${c.label}`} onClick={() => onPick(c.id)} className={cx("grid h-11 w-11 place-items-center rounded-full border-2", cur === c.id ? "border-[#e0b15a]" : "border-transparent")}>
            <span className="h-8 w-8 rounded-full border border-white/20" style={{ background: c.dot }} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** le scelte dello stile dipinto: viso, modello della tunica, colore della stoffa */
export function PaintControls({ look, set }: { look: AvatarLook; set: <K extends keyof AvatarLook>(k: K, v: AvatarLook[K]) => void }) {
  const tunic = PAINT_TUNICS.find((t) => t.id === look.paintTunic) ?? PAINT_TUNICS[0];
  const head = paintHeadOf(look);
  const hue = (PAINT_HUES as readonly string[]).includes(look.paintHue) ? look.paintHue : "0";
  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-white/[0.03] p-3">
      <div className="grid gap-1.5">
        <span className="text-xs font-semibold text-muted">Viso e capelli</span>
        <div className="flex flex-wrap gap-1.5">
          {PAINT_HEADS.map((h) => <button key={h.id} type="button" aria-pressed={head === h.id} onClick={() => set("paintHead", h.id)} className={cx(chip, head === h.id && chipOn)}>{h.label}</button>)}
        </div>
      </div>
      {head === "calvo" || head === "arciera" ? null : <Dots title="Colore dei capelli" list={PAINT_HAIR_COLORS} value={look.paintHair} onPick={(id) => set("paintHair", id)} />}
      <div className="grid gap-1.5">
        <span className="text-xs font-semibold text-muted">Tunica</span>
        <div className="flex flex-wrap gap-1.5">
          {PAINT_TUNICS.map((t) => <button key={t.id} type="button" aria-pressed={tunic.id === t.id} onClick={() => set("paintTunic", t.id)} className={cx(chip, tunic.id === t.id && chipOn)}>{t.label}</button>)}
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-xs font-semibold text-muted">Colore della stoffa</span>
        <div className="flex flex-wrap gap-2">
          {PAINT_HUES.map((h) => (
            <button key={h} type="button" aria-pressed={hue === h} aria-label={h === "0" ? "Colore di partenza" : h === "grigio" ? "Grigio" : `Tinta ${h}`} onClick={() => set("paintHue", h)} className={cx("grid h-11 w-11 place-items-center rounded-full border-2", hue === h ? "border-[#e0b15a]" : "border-transparent")}>
              <span className="h-8 w-8 rounded-full border border-white/20" style={{ background: tunic.base, filter: paintFilter(h) === "none" ? undefined : paintFilter(h) }} />
            </button>
          ))}
        </div>
      </div>
      <Dots title="Pantaloni" list={PAINT_PANTS_COLORS} value={look.paintPants} onPick={(id) => set("paintPants", id)} />
      <Dots title="Arco" list={PAINT_BOW_COLORS} value={look.paintBow} onPick={(id) => set("paintBow", id)} />
      <p className="text-xs text-muted">Lo stile dipinto si vede qui di fronte e nel Profilo. Per ora: nove teste, due tuniche e i colori di capelli, stoffa, pantaloni e arco. Barbe, cappelli e altri modelli arrivano man mano. Il tiro animato, il gioco e le miniature restano col disegno di sempre, con tutte le tue scelte.</p>
    </div>
  );
}
