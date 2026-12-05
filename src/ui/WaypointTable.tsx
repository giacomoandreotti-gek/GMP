import { SPEED_TYPES, convertSpeed, fmtSpeed, speedInfo, type SpeedType } from "../core/speed";
import type { Bullseye, Waypoint } from "../core/types";
import { WP_KINDS, type WpKind } from "../core/types";
import { fromReference, toMagnetic } from "../core/geo";
import type { CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton, Num } from "./fields";

interface Props {
  waypoints: Waypoint[];
  selectedId: string | null;
  coordFormat: CoordFormat;
  bullseye: Bullseye | null;
  magVarDeg: number;
  lockAll: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<Waypoint>) => void;
  onMove: (id: string, d: -1 | 1) => void;
  onRemove: (id: string) => void;
  /** Copia una proprietà (riferimento quota o velocità) su tutti i waypoint del volo. */
  onApplyAll: (patch: Partial<Waypoint>) => void;
}

export function bullseyeText(be: Bullseye | null, lat: number, lon: number, magVar: number): string {
  if (!be) return "—";
  const r = fromReference(be.lat, be.lon, lat, lon);
  return `${String(Math.round(toMagnetic(r.brgDeg, magVar)) % 360).padStart(3, "0")}/${Math.round(r.distNm)}`;
}

export function WaypointTable({ waypoints, selectedId, coordFormat, bullseye, magVarDeg, lockAll, onSelect, onChange, onMove, onRemove, onApplyAll }: Props) {
  if (waypoints.length === 0) {
    return <div className="empty">Nessun waypoint per questo volo. Premi <b>＋ Waypoint</b> nella barra e fai clic sulla mappa (il primo è il decollo).</div>;
  }
  return (
    <table className="grid">
      <thead><tr><th></th><th>#</th><th>Nome</th><th>Tipo</th><th>Coordinate</th><th>Quota ft</th><th>Velocità</th><th>Attesa min</th><th>{bullseye ? bullseye.name : "Bullseye"}</th><th></th></tr></thead>
      <tbody>
        {waypoints.map((w, i) => (
          <tr key={w.id} className={w.id === selectedId ? "sel" : ""} onClick={() => onSelect(w.id)}>
            <td><LockButton locked={w.locked} forced={lockAll} onToggle={() => onChange(w.id, { locked: !w.locked })} /></td>
            <td>{i + 1}</td>
            <td><input style={{ width: 90 }} value={w.name} onChange={(e) => onChange(w.id, { name: e.target.value })} /></td>
            <td>
              <select value={w.kind} onChange={(e) => onChange(w.id, { kind: e.target.value as WpKind })}>
                {WP_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </td>
            <td><CoordInput lat={w.lat} lon={w.lon} format={coordFormat} width={coordFormat === "mgrs" ? 170 : 215} disabled={lockAll || w.locked} onChange={(la, lo) => onChange(w.id, { lat: la, lon: lo })} /></td>
            <td className="nw">
              <Num step={500} min={0} max={60000} value={w.altFt} onChange={(v) => onChange(w.id, { altFt: v })} />
              <select className="altref" value={w.altRef ?? "msl"} title="Riferimento della quota: livello del mare (MSL) o sopra il suolo (AGL)"
                onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(w.id, { altRef: e.target.value === "agl" ? "agl" : undefined })}>
                <option value="msl">MSL</option><option value="agl">AGL</option>
              </select>
              <button className="applyall" title={`Imposta ${w.altFt} ft ${w.altRef === "agl" ? "AGL" : "MSL"} su tutti i waypoint`}
                onClick={(e) => { e.stopPropagation(); onApplyAll({ altFt: w.altFt, altRef: w.altRef === "agl" ? "agl" : undefined }); }}>⇊</button>
            </td>
            <td className="nw">
              <select className="spdtype" value={w.spd ?? "ias"} title="Tipo di velocità: indicata (IAS), vera (TAS), al suolo (GS) o Mach" data-f="spd"
                onClick={(e) => e.stopPropagation()} onChange={(e) => { const to = e.target.value as SpeedType; onChange(w.id, { spd: to === "ias" ? undefined : to, kias: convertSpeed(w.spd, w.kias, to, w.altFt) }); }}>
                {SPEED_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <Num w={60} step={speedInfo(w.spd).step} min={speedInfo(w.spd).min} max={speedInfo(w.spd).max} value={w.kias} onChange={(v) => onChange(w.id, { kias: v })} />
              <button className="applyall" title={`Imposta ${fmtSpeed(w.spd, w.kias)} su tutti i waypoint`}
                onClick={(e) => { e.stopPropagation(); onApplyAll({ kias: w.kias, spd: w.spd }); }}>⇊</button>
            </td>
            <td><Num w={60} step={1} min={0} max={600} value={w.holdMin} onChange={(v) => onChange(w.id, { holdMin: v })} /></td>
            <td className="mono">{bullseyeText(bullseye, w.lat, w.lon, magVarDeg)}</td>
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
