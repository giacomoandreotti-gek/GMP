import type { Flight, FuelUnit } from "../core/types";
import { AIRCRAFT } from "../core/aircraft";
import { ClockInput, FuelInput } from "./fields";

interface Props {
  flights: Flight[];
  activeId: string;
  unit: FuelUnit;
  onSelect: (id: string) => void;
  /** strumento «aggiungi waypoint sulla mappa» */
  wpTool: boolean;
  onWpTool: () => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onChange: (patch: Partial<Flight>) => void;
}

export function FlightPanel({ flights, activeId, unit, onSelect, wpTool, onWpTool, onAdd, onDuplicate, onRemove, onChange }: Props) {
  const f = flights.find((x) => x.id === activeId)!;
  const ac = AIRCRAFT[f.aircraftId];
  return (
    <div className="panel">
      <h3>Voli</h3>
      <div className="chips">
        {flights.map((x) => (
          <button key={x.id} className={`chip ${x.id === activeId ? "active" : ""}`} style={{ borderColor: x.color }} onClick={() => onSelect(x.id)}>
            <span className="swatch" style={{ background: x.color }} />{x.callsign}
          </button>
        ))}
      </div>
      <div className="btnrow">
        <button className={wpTool ? "active" : ""} onClick={onWpTool} title="Clic sulla mappa per aggiungere waypoint al volo attivo (Esc per uscire)">＋ Waypoint</button>
      </div>
      <div className="btnrow">
        <button onClick={onAdd}>+ Nuovo volo</button>
        <button onClick={onDuplicate}>Duplica</button>
        <button onClick={onRemove} disabled={flights.length <= 1}>Elimina</button>
      </div>

      <div className="two">
        <label>Callsign <input value={f.callsign} onChange={(e) => onChange({ callsign: e.target.value })} /></label>
        <label>N. velivoli <input type="number" min={1} max={8} value={f.count} onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange({ count: Math.max(1, Math.min(8, Math.round(v))) }); }} /></label>
      </div>
      <label>Velivolo
        <select value={f.aircraftId} onChange={(e) => onChange({ aircraftId: e.target.value })}>
          {Object.values(AIRCRAFT).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {ac?.approximate && <div className="hint warnbox">Profilo con dati stimati, non ufficiali.</div>}
      <label>Armamento / carico <textarea rows={2} value={f.loadout} placeholder="es. 2× AIM-120, 2× AIM-9, 2× GBU-12, serbatoio ventrale"
        onChange={(e) => onChange({ loadout: e.target.value })} /></label>

      <h4>Carburante (per velivolo)</h4>
      <div className="two">
        <FuelInput label="Iniziale" lb={f.startFuelLb} unit={unit} onChange={(v) => onChange({ startFuelLb: v })} />
        <FuelInput label="Pesi esterni" lb={f.storesWeightLb} unit={unit} onChange={(v) => onChange({ storesWeightLb: v })} />
        <FuelInput label="Avviam. + rullaggio" lb={f.startupTaxiLb} unit={unit} onChange={(v) => onChange({ startupTaxiLb: v })} />
        <FuelInput label="Decollo" lb={f.takeoffLb} unit={unit} onChange={(v) => onChange({ takeoffLb: v })} />
        <FuelInput label="JOKER" lb={f.jokerLb} unit={unit} onChange={(v) => onChange({ jokerLb: v })} />
        <FuelInput label="BINGO" lb={f.bingoLb} unit={unit} onChange={(v) => onChange({ bingoLb: v })} />
      </div>

      <h4>Tempi (Zulu)</h4>
      <div className="radiorow">
        <label className="inline"><input type="radio" checked={f.timingMode === "takeoff"} onChange={() => onChange({ timingMode: "takeoff" })} /> Ora di decollo</label>
        <ClockInput min={f.takeoffMin} onChange={(v) => onChange({ takeoffMin: v })} />
      </div>
      <div className="radiorow">
        <label className="inline"><input type="radio" checked={f.timingMode === "tot"} disabled={!f.totWaypointId}
          onChange={() => onChange({ timingMode: "tot" })} /> TOT su</label>
        <select value={f.totWaypointId ?? ""} onChange={(e) => onChange({ totWaypointId: e.target.value || null, timingMode: e.target.value ? f.timingMode : "takeoff" })}>
          <option value="">— nessuno —</option>
          {f.waypoints.map((w, i) => <option key={w.id} value={w.id}>{i + 1}. {w.name}</option>)}
        </select>
        <ClockInput min={f.totMin} onChange={(v) => onChange({ totMin: v })} />
      </div>
      <div className="hint">In modalità TOT l'ora di decollo si ricava dal piano di volo.</div>

      <h4>Radio</h4>
      {f.radios.map((r, i) => (
        <div className="radiorow" key={i}>
          <input style={{ width: 70 }} value={r.name} placeholder="Nome" onChange={(e) => onChange({ radios: f.radios.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />
          <input style={{ flex: 1 }} value={r.freq} placeholder="Frequenza" onChange={(e) => onChange({ radios: f.radios.map((x, k) => (k === i ? { ...x, freq: e.target.value } : x)) })} />
          <button onClick={() => onChange({ radios: f.radios.filter((_, k) => k !== i) })}>✕</button>
        </div>
      ))}
      <button onClick={() => onChange({ radios: [...f.radios, { name: "", freq: "" }] })}>+ Radio</button>
    </div>
  );
}
