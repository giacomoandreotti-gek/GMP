import type { FuelUnit, Mission, WindLayer } from "../core/types";
import { AIRCRAFT, getAircraft } from "../core/aircraft";
import { fromUnit, toUnit } from "./format";

interface Props { mission: Mission; unit: FuelUnit; onChange: (patch: Partial<Mission>) => void }

function FuelInput({ label, lb, unit, onChange }: { label: string; lb: number; unit: FuelUnit; onChange: (lb: number) => void }) {
  return (
    <label>{label} ({unit})
      <input type="number" step={unit === "kg" ? 50 : 100} min={0} value={Math.round(toUnit(lb, unit))}
        onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(fromUnit(v, unit)); }} />
    </label>
  );
}

export function MissionPanel({ mission, unit, onChange }: Props) {
  const ac = getAircraft(mission.aircraftId);
  const setWind = (i: number, patch: Partial<WindLayer>) =>
    onChange({ wind: mission.wind.map((w, k) => (k === i ? { ...w, ...patch } : w)) });
  const numField = (v: number, f: (n: number) => void, min?: number, max?: number, step = 1) => (
    <input type="number" value={v} min={min} max={max} step={step} style={{ width: 70 }}
      onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) f(n); }} />
  );
  return (
    <div className="panel">
      <h3>Missione</h3>
      <label>Nome <input value={mission.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
      <label>Velivolo
        <select value={mission.aircraftId} onChange={(e) => onChange({ aircraftId: e.target.value })}>
          {Object.values(AIRCRAFT).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {ac.approximate && <div className="hint warnbox">Profilo con dati stimati, non ufficiali.</div>}
      <div className="two">
        <FuelInput label="Carburante iniziale" lb={mission.startFuelLb} unit={unit} onChange={(v) => onChange({ startFuelLb: v })} />
        <FuelInput label="Pesi esterni" lb={mission.storesWeightLb} unit={unit} onChange={(v) => onChange({ storesWeightLb: v })} />
        <FuelInput label="Avviam. + rullaggio" lb={mission.startupTaxiLb} unit={unit} onChange={(v) => onChange({ startupTaxiLb: v })} />
        <FuelInput label="Decollo" lb={mission.takeoffLb} unit={unit} onChange={(v) => onChange({ takeoffLb: v })} />
        <FuelInput label="JOKER" lb={mission.jokerLb} unit={unit} onChange={(v) => onChange({ jokerLb: v })} />
        <FuelInput label="BINGO" lb={mission.bingoLb} unit={unit} onChange={(v) => onChange({ bingoLb: v })} />
      </div>
      <h4>Vento (direzione DA cui soffia)</h4>
      <table className="grid small">
        <thead><tr><th>Quota ft</th><th>Dir °</th><th>Vel kt</th><th></th></tr></thead>
        <tbody>
          {mission.wind.map((w, i) => (
            <tr key={i}>
              <td>{numField(w.altFt, (v) => setWind(i, { altFt: v }), 0, 60000, 1000)}</td>
              <td>{numField(w.dirFromDeg, (v) => setWind(i, { dirFromDeg: ((v % 360) + 360) % 360 }), 0, 360)}</td>
              <td>{numField(w.speedKt, (v) => setWind(i, { speedKt: Math.max(0, v) }), 0, 300)}</td>
              <td><button disabled={mission.wind.length <= 1} onClick={() => onChange({ wind: mission.wind.filter((_, k) => k !== i) })}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => onChange({ wind: [...mission.wind, { altFt: (mission.wind.at(-1)?.altFt ?? 0) + 10000, dirFromDeg: mission.wind.at(-1)?.dirFromDeg ?? 0, speedKt: mission.wind.at(-1)?.speedKt ?? 0 }] })}>+ Strato di vento</button>
    </div>
  );
}
