import type { Bullseye, Threat, Zone } from "../core/types";
import { DEFAULT_THREAT_OPACITY, DEFAULT_ZONE_OPACITY, THREAT_KINDS, ZONE_KINDS, type ThreatKind, type ZoneKind } from "../core/types";
import type { CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton, Num } from "./fields";
import { bullseyeText } from "./WaypointTable";
import { KindFilter, sortedRows, type SortMode } from "./KindFilter";

interface Props {
  threats: Threat[]; zones: Zone[]; coordFormat: CoordFormat; bullseye: Bullseye | null; magVarDeg: number; lockAll: boolean; selectedZoneId: string | null; onSelectZone: (id: string | null) => void;
  /** Calcolo LOS sul terreno: stato per minaccia e interruttore. */
  losOn: Record<string, boolean>; losBusy: string | null; losMsg: string | null; onLos: (id: string, on: boolean) => void;
  onThreat: (id: string, patch: Partial<Threat>) => void; onThreatRemove: (id: string) => void;
  onZone: (id: string, patch: Partial<Zone>) => void; onZoneRemove: (id: string) => void;
  hiddenThreats: string[]; hiddenZones: string[]; onToggleThreatKind: (id: string) => void; onToggleZoneKind: (id: string) => void;
  onAllThreatKinds: (show: boolean) => void; onAllZoneKinds: (show: boolean) => void;
  threatSort: SortMode; zoneSort: SortMode; onThreatSort: (m: SortMode) => void; onZoneSort: (m: SortMode) => void;
}

function Opacity({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (<>
    <input className="opa" type="range" min={5} max={100} step={5} value={Math.round(value * 100)} title="Opacità del riempimento sulla mappa"
      onChange={(e) => onChange(Number(e.target.value) / 100)} />
    <span className="opav">{Math.round(value * 100)}%</span>
  </>);
}

export function ThreatsZonesPanel(p: Props) {
  return (
    <div className="timing">
      <div>
        <h4>Minacce ({p.threats.length})</h4>
        {p.losMsg && <div className="hint">{p.losMsg}</div>}
        {p.threats.length > 0 && <KindFilter items={THREAT_KINDS.map((k) => ({ id: k.id, label: k.label, color: k.color, count: p.threats.filter((x) => x.kind === k.id).length }))}
          hidden={p.hiddenThreats} onToggle={p.onToggleThreatKind} onAll={p.onAllThreatKinds} sort={p.threatSort} onSort={p.onThreatSort} />}
        {p.threats.length === 0 ? <div className="empty">Nessuna minaccia. Usa <b>＋ Minaccia</b> nella barra e fai clic sulla mappa.</div> : (
          <table className="grid">
            <thead><tr><th></th><th>Nome</th><th>Tipo</th><th>Coordinate</th><th>Raggio nm</th><th title="Quota del bersaglio per il calcolo del terreno (ft sopra il suolo)">LOS ft AGL</th><th title="Tetto della cupola 3D; vuoto = pari al raggio, max 90.000 ft">Tetto ft</th><th>Terreno</th><th>Opacità</th><th>{p.bullseye?.name ?? "Bullseye"}</th><th></th></tr></thead>
            <tbody>
              {sortedRows(p.threats, p.threatSort, (t) => t.name, (t) => t.kind, (k) => THREAT_KINDS.find((x) => x.id === k)?.label ?? k, THREAT_KINDS.map((k) => k.id), 11, (t) => (
                <tr key={t.id} className={p.hiddenThreats.includes(t.kind) ? "dim" : ""}>
                  <td><LockButton locked={t.locked} forced={p.lockAll} onToggle={() => p.onThreat(t.id, { locked: !t.locked })} /></td>
                  <td><input style={{ width: 90 }} value={t.name} onChange={(e) => p.onThreat(t.id, { name: e.target.value })} /></td>
                  <td><select value={t.kind} onChange={(e) => p.onThreat(t.id, { kind: e.target.value as ThreatKind })}>
                    {THREAT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
                  <td><CoordInput lat={t.lat} lon={t.lon} format={p.coordFormat} width={p.coordFormat === "mgrs" ? 170 : 215} disabled={p.lockAll || t.locked} onChange={(la, lo) => p.onThreat(t.id, { lat: la, lon: lo })} /></td>
                  <td><Num w={60} step={1} min={0} max={500} value={t.rangeNm} onChange={(v) => p.onThreat(t.id, { rangeNm: Math.max(0, v) })} /></td>
                  <td><Num w={64} step={100} min={0} max={90000} value={t.losAglFt ?? 1000} onChange={(v) => p.onThreat(t.id, { losAglFt: Math.max(0, v) })} /></td>
                  <td><Num w={70} step={1000} min={0} max={90000} value={t.ceilingFt ?? 0} onChange={(v) => p.onThreat(t.id, { ceilingFt: v > 0 ? Math.min(90000, v) : undefined })} /></td>
                  <td><button className={p.losOn[t.id] ? "active" : ""} disabled={!!p.losBusy} title="Calcola il raggio reale tenendo conto dell'ostruzione del terreno (LOS); di nuovo per tornare al cerchio completo"
                    onClick={() => p.onLos(t.id, !p.losOn[t.id])}>{p.losBusy === t.id ? "…" : p.losOn[t.id] ? "⛰ LOS ✓" : "⛰ LOS"}</button></td>
                  <td style={{ whiteSpace: "nowrap" }}><Opacity value={t.opacity ?? DEFAULT_THREAT_OPACITY} onChange={(v) => p.onThreat(t.id, { opacity: v })} /></td>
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
        {p.zones.length > 0 && <KindFilter items={ZONE_KINDS.map((k) => ({ id: k.id, label: k.label, color: k.color, count: p.zones.filter((x) => x.kind === k.id).length }))}
          hidden={p.hiddenZones} onToggle={p.onToggleZoneKind} onAll={p.onAllZoneKinds} sort={p.zoneSort} onSort={p.onZoneSort} />}
        {p.zones.length > 0 && (
          <table className="grid">
            <thead><tr><th></th><th>Nome</th><th>Tipo</th><th>Vertici</th><th title="Altezza massima del cilindro 3D (ft MSL), solo ROZ">Quota max ft</th><th>Opacità</th><th></th></tr></thead>
            <tbody>
              {sortedRows(p.zones, p.zoneSort, (z) => z.name, (z) => z.kind, (k) => ZONE_KINDS.find((x) => x.id === k)?.label ?? k, ZONE_KINDS.map((k) => k.id), 7, (z) => (
                <tr key={z.id} className={`${z.id === p.selectedZoneId ? "selzone" : ""} ${p.hiddenZones.includes(z.kind) ? "dim" : ""}`} onClick={() => p.onSelectZone(z.id === p.selectedZoneId ? null : z.id)}>
                  <td><LockButton locked={z.locked} forced={p.lockAll} onToggle={() => p.onZone(z.id, { locked: !z.locked })} /></td>
                  <td><input style={{ width: 110 }} value={z.name} onChange={(e) => p.onZone(z.id, { name: e.target.value })} /></td>
                  <td><select value={z.kind} onChange={(e) => p.onZone(z.id, { kind: e.target.value as ZoneKind })}>
                    {ZONE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
                  <td>{z.points.length}</td>
                  <td onClick={(e) => e.stopPropagation()}>{z.kind === "roz" ? <Num w={70} step={500} min={0} max={90000} value={z.maxAltFt ?? 10000} onChange={(v) => p.onZone(z.id, { maxAltFt: Math.max(0, v) })} /> : <span className="muted">—</span>}</td>
                  <td style={{ whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}><Opacity value={z.opacity ?? DEFAULT_ZONE_OPACITY} onChange={(v) => p.onZone(z.id, { opacity: v })} /></td>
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
