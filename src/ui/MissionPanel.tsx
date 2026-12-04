import type { Mission, WindLayer } from "../core/types";
import { COORD_FORMATS, type CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton } from "./fields";

interface Props {
  mission: Mission;
  coordFormat: CoordFormat;
  onFormat: (f: CoordFormat) => void;
  onChange: (patch: Partial<Mission>) => void;
  onPlaceBullseye: () => void;
  lockAll: boolean;
}

const numField = (v: number, f: (n: number) => void, min?: number, max?: number, step = 1) => (
  <input type="number" value={v} min={min} max={max} step={step} style={{ width: 70 }}
    onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) f(n); }} />
);

/** Dati generali della missione (restano nel pannello sinistro, accanto ai voli). */
export function MissionPanel({ mission, coordFormat, onFormat, onChange }: Pick<Props, "mission" | "coordFormat" | "onFormat" | "onChange">) {
  return (
    <div className="panel">
      <h3>Missione</h3>
      <label>Nome <input value={mission.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
      <div className="two">
        <label>Formato coordinate
          <select value={coordFormat} onChange={(e) => onFormat(e.target.value as CoordFormat)}>
            {COORD_FORMATS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label>Variazione magn. (°, E positiva)
          <input type="number" step={0.1} min={-90} max={90} value={mission.magVarDeg}
            onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange({ magVarDeg: v }); }} />
        </label>
      </div>
    </div>
  );
}

export function BullseyePanel({ mission, coordFormat, onChange, onPlaceBullseye, lockAll }: Pick<Props, "mission" | "coordFormat" | "onChange" | "onPlaceBullseye" | "lockAll">) {
  const be = mission.bullseye;
  return (
    <div className="panel">
      <h3>Bullseye</h3>
      {be ? (
        <div className="radiorow">
          <LockButton locked={be.locked} forced={lockAll} onToggle={() => onChange({ bullseye: { ...be, locked: !be.locked } })} />
          <input style={{ width: 80 }} value={be.name} onChange={(e) => onChange({ bullseye: { ...be, name: e.target.value } })} />
          <CoordInput lat={be.lat} lon={be.lon} format={coordFormat} width={170} disabled={lockAll || be.locked} onChange={(lat, lon) => onChange({ bullseye: { ...be, lat, lon } })} />
          <button onClick={() => onChange({ bullseye: null })}>✕</button>
        </div>
      ) : <div className="hint">Nessun bullseye. Le posizioni sono mostrate come rotta/distanza da esso.</div>}
      <button onClick={onPlaceBullseye}>{be ? "Riposiziona sulla mappa" : "Posiziona sulla mappa"}</button>
    </div>
  );
}

export function WindPanel({ mission, onChange }: Pick<Props, "mission" | "onChange">) {
  const setWind = (i: number, patch: Partial<WindLayer>) =>
    onChange({ wind: mission.wind.map((w, k) => (k === i ? { ...w, ...patch } : w)) });
  return (
    <div className="panel">
      <h3>Vento (direzione DA cui soffia)</h3>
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
      <div className="hint">Il vento è comune a tutti i voli. Direzioni vere.</div>
    </div>
  );
}
