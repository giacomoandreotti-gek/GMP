import type { Waypoint } from "../core/types";

interface Props {
  waypoints: Waypoint[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<Waypoint>) => void;
  onMove: (id: string, d: -1 | 1) => void;
  onRemove: (id: string) => void;
}

function Num({ value, onChange, step = 1, min, max, w = 70 }:
  { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; w?: number }) {
  return <input type="number" style={{ width: w }} value={Number.isFinite(value) ? value : ""} step={step} min={min} max={max}
    onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(v); }} />;
}

export function WaypointTable({ waypoints, selectedId, onSelect, onChange, onMove, onRemove }: Props) {
  if (waypoints.length === 0) {
    return <div className="empty">Nessun waypoint. Premi <b>＋ Waypoint</b> nella barra e fai clic sulla mappa per tracciare la rotta (il primo è la partenza).</div>;
  }
  return (
    <table className="grid">
      <thead><tr><th>#</th><th>Nome</th><th>Lat °</th><th>Lon °</th><th>Quota ft</th><th>KIAS</th><th>Attesa min</th><th></th></tr></thead>
      <tbody>
        {waypoints.map((w, i) => (
          <tr key={w.id} className={w.id === selectedId ? "sel" : ""} onClick={() => onSelect(w.id)}>
            <td>{i + 1}</td>
            <td><input style={{ width: 90 }} value={w.name} onChange={(e) => onChange(w.id, { name: e.target.value })} /></td>
            <td><Num w={95} step={0.0001} min={-90} max={90} value={w.lat} onChange={(v) => onChange(w.id, { lat: v })} /></td>
            <td><Num w={95} step={0.0001} min={-180} max={180} value={w.lon} onChange={(v) => onChange(w.id, { lon: v })} /></td>
            <td><Num step={500} min={0} max={60000} value={w.altFt} onChange={(v) => onChange(w.id, { altFt: v })} /></td>
            <td><Num w={60} step={10} min={80} max={700} value={w.kias} onChange={(v) => onChange(w.id, { kias: v })} /></td>
            <td><Num w={60} step={1} min={0} max={600} value={w.holdMin} onChange={(v) => onChange(w.id, { holdMin: v })} /></td>
            <td className="acts">
              <button onClick={(e) => { e.stopPropagation(); onMove(w.id, -1); }} disabled={i === 0}>↑</button>
              <button onClick={(e) => { e.stopPropagation(); onMove(w.id, 1); }} disabled={i === waypoints.length - 1}>↓</button>
              <button onClick={(e) => { e.stopPropagation(); onRemove(w.id); }}>✕</button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
