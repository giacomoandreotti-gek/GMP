import { DRAW_KINDS, type DrawKind, type Drawing } from "../core/types";

const SWATCHES = ["#ffffff", "#ff4d4d", "#ffb020", "#ffe14d", "#4cc38a", "#4cc3ff", "#a98bff", "#000000"];
export interface DrawStyle { color: string; width: number; size: number }

interface Props {
  drawings: Drawing[]; activeKind: DrawKind | null; style: DrawStyle;
  onStart: (k: DrawKind) => void; onStyle: (p: Partial<DrawStyle>) => void;
  onChange: (id: string, p: Partial<Drawing>) => void; onRemove: (id: string) => void; onClear: () => void; onFocus: (d: Drawing) => void;
}

const ICON: Record<DrawKind, string> = { arrow: "➚", line: "╱", circle: "◯", rect: "▭", text: "T" };

export function DrawPanel(p: Props) {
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
      <div className="hint">Scegli lo strumento, poi clicca sulla mappa: freccia, cerchio e rettangolo con due clic; linea con più clic e Invio; testo con un clic (poi lo scrivi qui sotto).</div>
      <h4>Stile</h4>
      <div className="swatches">
        {SWATCHES.map((c) => <button key={c} className={`sw ${p.style.color === c ? "on" : ""}`} style={{ background: c }} title={c} onClick={() => p.onStyle({ color: c })} />)}
        <input type="color" value={p.style.color} onChange={(e) => p.onStyle({ color: e.target.value })} title="Altro colore" />
      </div>
      <div className="two">
        <label>Spessore <select value={p.style.width} onChange={(e) => p.onStyle({ width: Number(e.target.value) })}>{[2, 3, 5, 8].map((w) => <option key={w} value={w}>{w} px</option>)}</select></label>
        <label>Testo <select value={p.style.size} onChange={(e) => p.onStyle({ size: Number(e.target.value) })}>{[12, 16, 22, 30].map((w) => <option key={w} value={w}>{w} px</option>)}</select></label>
      </div>
      <h4>Disegni ({p.drawings.length})</h4>
      {p.drawings.length === 0 && <div className="hint">Nessun disegno.</div>}
      <ul className="drawlist">
        {p.drawings.map((d) => (
          <li key={d.id}>
            <input type="color" value={d.color} onChange={(e) => p.onChange(d.id, { color: e.target.value })} title="Colore" />
            <span className="di" title={DRAW_KINDS.find((k) => k.id === d.kind)!.label}>{ICON[d.kind]}</span>
            {d.kind === "text"
              ? <input className="dtext" value={d.text ?? ""} onChange={(e) => p.onChange(d.id, { text: e.target.value })} placeholder="testo" />
              : <span className="grow muted">{DRAW_KINDS.find((k) => k.id === d.kind)!.label}</span>}
            {d.kind === "text"
              ? <select value={d.size ?? 16} onChange={(e) => p.onChange(d.id, { size: Number(e.target.value) })}>{[12, 16, 22, 30, 40].map((w) => <option key={w} value={w}>{w}</option>)}</select>
              : <select value={d.width} onChange={(e) => p.onChange(d.id, { width: Number(e.target.value) })}>{[2, 3, 5, 8].map((w) => <option key={w} value={w}>{w}px</option>)}</select>}
            <button onClick={() => p.onFocus(d)} title="Inquadra">⌖</button>
            <button onClick={() => p.onRemove(d.id)} title="Elimina">✕</button>
          </li>
        ))}
      </ul>
      {p.drawings.length > 0 && <div className="btnrow"><button onClick={p.onClear}>Elimina tutti i disegni</button></div>}
    </div>
  );
}
