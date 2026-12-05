import type { Flight, FuelUnit } from "../core/types";
import { AIRCRAFT, aircraftIssues, aircraftSource, hasAircraft, listAircraft } from "../core/aircraft";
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
  /** Cartelle dei velivoli (solo nell'app desktop) e azioni per aprirle / rileggerle. */
  acDirs: { bundled: string; user: string } | null;
  onReloadAircraft: () => void;
  onOpenFolder: (path: string) => void;
  /** Scostamento della temperatura dall'ISA (°C), usato dai velivoli a griglia. */
  isaDevC: number;
}

export function FlightPanel({ flights, activeId, unit, onSelect, wpTool, onWpTool, onAdd, onDuplicate, onRemove, onChange, acDirs, onReloadAircraft, onOpenFolder, isaDevC }: Props) {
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
          {!hasAircraft(f.aircraftId) && <option value={f.aircraftId}>{f.aircraftId} (non trovato)</option>}
          {listAircraft().map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {!hasAircraft(f.aircraftId) && <div className="hint warnbox">Velivolo «{f.aircraftId}» non trovato nelle cartelle: i calcoli usano l'F-16 di base. Aggiungi il suo file .json e premi Ricarica.</div>}
      {ac?.approximate && <div className="hint warnbox">Profilo con dati stimati, non ufficiali.</div>}
      <details className="acfiles" data-ac="files">
        <summary>File velivolo ({listAircraft().length}){aircraftIssues().some((i) => i.errors.length) ? " ⚠" : ""}</summary>
        {listAircraft().map((a) => <div key={a.id} className="acrow"><b>{a.id}</b> <span className="hint">{aircraftSource(a.id)}</span></div>)}
        {aircraftIssues().map((i) => (
          <div key={i.source} className={`hint ${i.errors.length ? "warnbox" : ""}`}>{i.source}: {[...i.errors, ...i.warnings].join(" · ")}</div>
        ))}
        {acDirs && <div className="hint">Cartella dell'utente: <span className="mono">{acDirs.user}</span></div>}
        <div className="btnrow">
          {acDirs && <button onClick={() => onOpenFolder(acDirs.user)} data-ac="open">Apri cartella</button>}
          <button onClick={onReloadAircraft} data-ac="reload" title="Rilegge i file .json dalle cartelle dei velivoli">Ricarica</button>
        </div>
      </details>
      <label>Armamento / carico <textarea rows={2} value={f.loadout} placeholder="es. 2× AIM-120, 2× AIM-9, 2× GBU-12, serbatoio ventrale"
        onChange={(e) => onChange({ loadout: e.target.value })} /></label>

      {ac?.grid && (
        <div className="two">
          <label>Drag index <input type="number" min={0} max={2000} step={5} value={f.dragIndex ?? 0} data-fl="di"
            onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange({ dragIndex: Math.max(0, Math.min(2000, v)) }); }} /></label>
          <div className="hint" style={{ alignSelf: "end" }}>Temperatura: ISA{isaDevC >= 0 ? "+" : "−"}{Math.abs(Math.round(isaDevC))} °C (dal meteo)</div>
        </div>
      )}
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
