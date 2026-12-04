import { DRAW_KINDS, DASH_STYLES, type DashStyle, type DrawKind, type Drawing } from "../core/types";

const SWATCHES = ["#ffffff", "#ff4d4d", "#ffb020", "#ffe14d", "#4cc38a", "#4cc3ff", "#a98bff", "#000000"];
export interface DrawStyle { color: string; width: number; size: number; dash: DashStyle; opacity: number; fillOpacity: number; arrowStart: boolean; arrowEnd: boolean }

interface Props {
  selectedId: string | null; onSelect: (id: string | null) => void; drawings: Drawing[]; activeKind: DrawKind | null; style: DrawStyle;
  onStart: (k: DrawKind) => void; onStyle: (p: Partial<DrawStyle>) => void;
  onChange: (id: string, p: Partial<Drawing>) => void; onRemove: (id: string) => void; onClear: () => void; onFocus: (d: Drawing) => void;
}

interface Look { color: string; width: number; dash: DashStyle; opacity: number; fillOpacity: number; arrowStart: boolean; arrowEnd: boolean }
/** Campi di stile condivisi tra «nuovi disegni» e «disegno selezionato». */
function StyleFields({ v, kind, onChange }: { v: Look; kind: DrawKind | "all"; onChange: (p: Partial<Look>) => void }) {
  const hasLine = kind !== "text", hasFill = kind === "circle" || kind === "rect" || kind === "all", hasArrows = kind === "line" || kind === "arrow" || kind === "all";
  return (
    <div className="stylefields">
      <div className="swatches">
        {SWATCHES.map((c) => <button key={c} className={`sw ${v.color === c ? "on" : ""}`} style={{ background: c }} title={c} onClick={() => onChange({ color: c })} />)}
        <input type="color" value={v.color} onChange={(e) => onChange({ color: e.target.value })} title="Altro colore" />
      </div>
      {hasLine && <>
        <label className="sl">Stile linea <select value={v.dash} onChange={(e) => onChange({ dash: e.target.value as DashStyle })} data-f="dash">{DASH_STYLES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <label className="sl">Spessore <select value={v.width} onChange={(e) => onChange({ width: Number(e.target.value) })}>{[1, 2, 3, 5, 8, 10].map((w) => <option key={w} value={w}>{w} px</option>)}</select></label>
        <label className="sl">Opacità linea <input type="range" min={0.1} max={1} step={0.05} value={v.opacity} onChange={(e) => onChange({ opacity: Number(e.target.value) })} data-f="opacity" /></label>
      </>}
      {hasFill && <label className="sl">Opacità riempimento <input type="range" min={0} max={1} step={0.05} value={v.fillOpacity} onChange={(e) => onChange({ fillOpacity: Number(e.target.value) })} data-f="fillOpacity" /></label>}
      {hasArrows && <div className="two">
        <label className="chk"><input type="checkbox" checked={v.arrowStart} onChange={(e) => onChange({ arrowStart: e.target.checked })} data-f="arrowStart" /> Freccia all'inizio</label>
        <label className="chk"><input type="checkbox" checked={v.arrowEnd} onChange={(e) => onChange({ arrowEnd: e.target.checked })} data-f="arrowEnd" /> Freccia alla fine</label>
      </div>}
    </div>
  );
}
const lookOf = (d: Drawing): Look => ({ color: d.color, width: d.width, dash: d.dash ?? "solid", opacity: d.opacity ?? 1, fillOpacity: d.fillOpacity ?? 0.15,
  arrowStart: !!d.arrowStart, arrowEnd: d.kind === "arrow" ? d.arrowEnd !== false : !!d.arrowEnd });

const ICON: Record<DrawKind, string> = { arrow: "➚", line: "╱", circle: "◯", rect: "▭", text: "T" };

export function DrawPanel(p: Props) {
  const selected = p.drawings.find((d) => d.id === p.selectedId);
  return (
    <div className="panel">
      <h3>Disegno</h3>
      <div className="drawtools">
        {DRAW_KINDS.map((k) => (
          <button key={k.id} className={p.activeKind === k.id ? "active" : ""} onClick={() => p.onStart(k.id)} data-draw={k.id}>
            <span className="di">{ICON[k.id]}</span>{k.label}
          </button>
        ))}
      </div>
      <div className="hint">Clicca un disegno sulla mappa (o nell'elenco) per modificarlo: trascina i punti per cambiare forma e dimensione, ✥ per spostarlo, + per aggiungere vertici alle linee, tasto destro su un vertice per toglierlo. Il lucchetto lo blocca.</div>
      <div className="hint">Scegli lo strumento, poi clicca sulla mappa: freccia, cerchio e rettangolo con due clic; linea con più clic e Invio; testo con un clic (poi lo scrivi qui sotto).</div>
      <h4>Stile per i nuovi disegni</h4>
      <StyleFields v={p.style} kind="all" onChange={(q) => p.onStyle(q)} />
      <label className="sl">Dimensione testo <select value={p.style.size} onChange={(e) => p.onStyle({ size: Number(e.target.value) })}>{[12, 16, 22, 30].map((w) => <option key={w} value={w}>{w} px</option>)}</select></label>
      <h4>Disegni ({p.drawings.length})</h4>
      {p.drawings.length === 0 && <div className="hint">Nessun disegno.</div>}
      <ul className="drawlist">
        {p.drawings.map((d) => (
          <li key={d.id} className={d.id === p.selectedId ? "sel" : ""} onClick={() => p.onSelect(d.id)}>
            <input type="color" value={d.color} onChange={(e) => p.onChange(d.id, { color: e.target.value })} title="Colore" />
            <span className="di" title={DRAW_KINDS.find((k) => k.id === d.kind)!.label}>{ICON[d.kind]}</span>
            {d.kind === "text"
              ? <input className="dtext" value={d.text ?? ""} onChange={(e) => p.onChange(d.id, { text: e.target.value })} placeholder="testo" />
              : <span className="grow muted">{d.name || DRAW_KINDS.find((k) => k.id === d.kind)!.label}</span>}
            {d.kind === "text"
              ? <select value={d.size ?? 16} onChange={(e) => p.onChange(d.id, { size: Number(e.target.value) })}>{[12, 16, 22, 30, 40].map((w) => <option key={w} value={w}>{w}</option>)}</select>
              : <select value={d.width} onChange={(e) => p.onChange(d.id, { width: Number(e.target.value) })}>{[2, 3, 5, 8].map((w) => <option key={w} value={w}>{w}px</option>)}</select>}
            <button className={d.locked ? "active" : ""} onClick={(e) => { e.stopPropagation(); p.onChange(d.id, { locked: !d.locked }); }} title={d.locked ? "Bloccato: clic per sbloccare" : "Blocca"}>{d.locked ? "🔒" : "🔓"}</button>
            <button onClick={() => p.onFocus(d)} title="Inquadra">⌖</button>
            <button onClick={() => p.onRemove(d.id)} title="Elimina">✕</button>
          </li>
        ))}
      </ul>
      {selected && (
        <div className="seledit">
          <h4>Proprietà del disegno selezionato</h4>
          {selected.kind === "text" && <>
            <input className="dtext" value={selected.text ?? ""} onChange={(e) => p.onChange(selected.id, { text: e.target.value })} placeholder="testo" />
            <label className="sl">Dimensione <select value={selected.size ?? 16} onChange={(e) => p.onChange(selected.id, { size: Number(e.target.value) })}>{[12, 16, 22, 30, 40].map((w) => <option key={w} value={w}>{w} px</option>)}</select></label>
          </>}
          <StyleFields v={lookOf(selected)} kind={selected.kind} onChange={(q) => p.onChange(selected.id, q)} />
        </div>
      )}
      {p.drawings.length > 0 && <div className="btnrow"><button onClick={p.onClear}>Elimina tutti i disegni</button></div>}
    </div>
  );
}
