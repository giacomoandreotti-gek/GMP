import type { Bullseye, MapPoint, PointKind } from "../core/types";
import { POINT_KINDS } from "../core/types";
import type { CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton } from "./fields";
import { KindFilter, sortedRows, type SortMode } from "./KindFilter";
import { bullseyeText } from "./WaypointTable";
import { pointColor, pointSvg } from "../map/pointIcon";

interface Props {
  points: MapPoint[]; coordFormat: CoordFormat; bullseye: Bullseye | null; magVarDeg: number; lockAll: boolean; selectedId: string | null;
  onSelect: (id: string | null) => void; onChange: (id: string, patch: Partial<MapPoint>) => void; onRemove: (id: string) => void;
  hidden: string[]; onToggleKind: (id: string) => void; onAllKinds: (show: boolean) => void; sort: SortMode; onSort: (m: SortMode) => void;
}

export function PointsPanel(p: Props) {
  if (p.points.length === 0)
    return <div className="empty">Nessun punto. Scegli la categoria accanto a <b>＋ Punto</b> nella barra e fai clic sulla mappa: navigazione, target, intelligence, rifornimento, base, pericolo.</div>;
  return (
    <>
    <KindFilter items={POINT_KINDS.map((k) => ({ id: k.id, label: k.label, color: k.color, count: p.points.filter((x) => x.kind === k.id).length }))}
      hidden={p.hidden} onToggle={p.onToggleKind} onAll={p.onAllKinds} sort={p.sort} onSort={p.onSort} />
    <table className="grid">
      <thead><tr><th></th><th></th><th>Nome</th><th>Categoria</th><th>Colore</th><th>Coordinate</th><th>{p.bullseye?.name ?? "Bullseye"}</th><th>Note</th><th></th></tr></thead>
      <tbody>
        {sortedRows(p.points, p.sort, (t) => t.name, (t) => t.kind, (k) => POINT_KINDS.find((x) => x.id === k)?.label ?? k, POINT_KINDS.map((k) => k.id), 9, (t) => (
          <tr key={t.id} className={`${t.id === p.selectedId ? "selrow" : ""} ${p.hidden.includes(t.kind) ? "dim" : ""}`} onClick={() => p.onSelect(t.id === p.selectedId ? null : t.id)}>
            <td><LockButton locked={t.locked} forced={p.lockAll} onToggle={() => p.onChange(t.id, { locked: !t.locked })} /></td>
            <td className="symcell" dangerouslySetInnerHTML={{ __html: pointSvg(t.kind, pointColor(t)) }} />
            <td><input style={{ width: 100 }} value={t.name} onChange={(e) => p.onChange(t.id, { name: e.target.value })} /></td>
            <td><select value={t.kind} onChange={(e) => p.onChange(t.id, { kind: e.target.value as PointKind })}>
              {POINT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
            <td style={{ whiteSpace: "nowrap" }}>
              <input type="color" value={pointColor(t)} onChange={(e) => p.onChange(t.id, { color: e.target.value })} title="Colore del simbolo" />
              {t.color && <button title="Ripristina il colore della categoria" onClick={(e) => { e.stopPropagation(); p.onChange(t.id, { color: undefined }); }}>↺</button>}
            </td>
            <td><CoordInput lat={t.lat} lon={t.lon} format={p.coordFormat} width={p.coordFormat === "mgrs" ? 170 : 215} disabled={p.lockAll || t.locked} onChange={(la, lo) => p.onChange(t.id, { lat: la, lon: lo })} /></td>
            <td className="mono">{bullseyeText(p.bullseye, t.lat, t.lon, p.magVarDeg)}</td>
            <td><input style={{ width: 160 }} value={t.notes} placeholder="note" onChange={(e) => p.onChange(t.id, { notes: e.target.value })} /></td>
            <td><button onClick={(e) => { e.stopPropagation(); p.onRemove(t.id); }}>✕</button></td>
          </tr>
        ))}
      </tbody>
    </table>
    </>
  );
}
