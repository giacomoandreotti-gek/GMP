import type { Bullseye, Threat, Zone } from "../core/types";
import { THREAT_KINDS, ZONE_KINDS, type ThreatKind, type ZoneKind } from "../core/types";
import type { CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton, Num } from "./fields";
import { bullseyeText } from "./WaypointTable";

interface Props {
  threats: Threat[]; zones: Zone[]; coordFormat: CoordFormat; bullseye: Bullseye | null; magVarDeg: number; lockAll: boolean; selectedZoneId: string | null; onSelectZone: (id: string | null) => void;
  onThreat: (id: string, patch: Partial<Threat>) => void; onThreatRemove: (id: string) => void;
  onZone: (id: string, patch: Partial<Zone>) => void; onZoneRemove: (id: string) => void;
}

export function ThreatsZonesPanel(p: Props) {
  return (
    <div className="timing">
      <div>
        <h4>Minacce ({p.threats.length})</h4>
        {p.threats.length === 0 ? <div className="empty">Nessuna minaccia. Usa <b>＋ Minaccia</b> nella barra e fai clic sulla mappa.</div> : (
          <table className="grid">
            <thead><tr><th></th><th>Nome</th><th>Tipo</th><th>Coordinate</th><th>Raggio nm</th><th>{p.bullseye?.name ?? "Bullseye"}</th><th></th></tr></thead>
            <tbody>
              {p.threats.map((t) => (
                <tr key={t.id}>
                  <td><LockButton locked={t.locked} forced={p.lockAll} onToggle={() => p.onThreat(t.id, { locked: !t.locked })} /></td>
                  <td><input style={{ width: 90 }} value={t.name} onChange={(e) => p.onThreat(t.id, { name: e.target.value })} /></td>
                  <td><select value={t.kind} onChange={(e) => p.onThreat(t.id, { kind: e.target.value as ThreatKind })}>
                    {THREAT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
                  <td><CoordInput lat={t.lat} lon={t.lon} format={p.coordFormat} width={p.coordFormat === "mgrs" ? 170 : 215} disabled={p.lockAll || t.locked} onChange={(la, lo) => p.onThreat(t.id, { lat: la, lon: lo })} /></td>
                  <td><Num w={60} step={1} min={0} max={500} value={t.rangeNm} onChange={(v) => p.onThreat(t.id, { rangeNm: Math.max(0, v) })} /></td>
                  <td className="mono">{bullseyeText(p.bullseye, t.lat, t.lon, p.magVarDeg)}</td>
                  <td><button onClick={() => p.onThreatRemove(t.id)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div>
        <h4>Zone ({p.zones.length})</h4>
        {p.zones.length === 0 ? <div className="empty">Nessuna zona. Usa <b>＋ Zona</b>, fai clic per ogni vertice e premi Invio (o il pulsante) per chiudere.</div> : null}
        {p.zones.length > 0 && <div className="hint">Seleziona una zona (clic sulla mappa o sulla riga) per modificarla: trascina i quadrati dei vertici, clic sui «+» per aggiungerne, tasto destro su un vertice per toglierlo, ✥ per spostarla tutta.</div>}
        {p.zones.length > 0 && (
          <table className="grid">
            <thead><tr><th></th><th>Nome</th><th>Tipo</th><th>Vertici</th><th></th></tr></thead>
            <tbody>
              {p.zones.map((z) => (
                <tr key={z.id} className={z.id === p.selectedZoneId ? "selzone" : ""} onClick={() => p.onSelectZone(z.id === p.selectedZoneId ? null : z.id)}>
                  <td><LockButton locked={z.locked} forced={p.lockAll} onToggle={() => p.onZone(z.id, { locked: !z.locked })} /></td>
                  <td><input style={{ width: 110 }} value={z.name} onChange={(e) => p.onZone(z.id, { name: e.target.value })} /></td>
                  <td><select value={z.kind} onChange={(e) => p.onZone(z.id, { kind: e.target.value as ZoneKind })}>
                    {ZONE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
                  <td>{z.points.length}</td>
                  <td><button onClick={(e) => { e.stopPropagation(); p.onZoneRemove(z.id); }}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
