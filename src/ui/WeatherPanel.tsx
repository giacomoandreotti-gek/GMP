import type { Weather } from "../core/types";
import { defaultWeather } from "../core/mission";

const PRECIP = ["Nessuna", "Pioggia", "Temporale", "Neve", "Bufera di neve"];
const SRC = { manual: "manuale", dcs: "da DCS", real: "reale" } as const;

export function WeatherPanel({ weather, onChange }: { weather: Weather | undefined; onChange: (w: Weather | undefined) => void }) {
  if (!weather) {
    return (
      <div className="panel">
        <h3>Meteo</h3>
        <p className="hint">Nessun dato meteo. Importando un .miz arriva quello di DCS; qui puoi impostarlo a mano.</p>
        <div className="btnrow"><button onClick={() => onChange(defaultWeather())}>Imposta meteo manuale</button></div>
      </div>
    );
  }
  const set = (p: Partial<Weather>) => onChange({ ...weather, ...p, source: weather.source === "real" ? "manual" : weather.source });
  const num = (v: number, f: (n: number) => void, min: number, max: number, step = 1) => (
    <input type="number" value={Math.round(v * 100) / 100} min={min} max={max} step={step}
      onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) f(Math.max(min, Math.min(max, n))); }} />
  );
  const inHg = (weather.qnhHpa * 0.02953).toFixed(2);
  return (
    <div className="panel">
      <h3>Meteo <span className="tag">{SRC[weather.source]}</span></h3>
      <div className="two">
        <label>QNH (hPa) {num(weather.qnhHpa, (n) => set({ qnhHpa: n }), 870, 1090, 0.5)}</label>
        <label>Temperatura (°C) {num(weather.tempC, (n) => set({ tempC: n }), -80, 60)}</label>
      </div>
      <p className="hint">{inHg} inHg · {(weather.qnhHpa * 0.750062).toFixed(0)} mmHg</p>
      <div className="two">
        <label>Visibilità (km) {num(weather.visibilityM / 1000, (n) => set({ visibilityM: n * 1000 }), 0, 200, 1)}</label>
        <label>Turbolenza (DCS) {num(weather.turbulence, (n) => set({ turbulence: n }), 0, 100)}</label>
      </div>
      <div className="two">
        <label>Base nubi (ft) {num(weather.cloudBaseFt, (n) => set({ cloudBaseFt: n }), 0, 40000, 100)}</label>
        <label>Spessore nubi (ft) {num(weather.cloudThicknessFt, (n) => set({ cloudThicknessFt: n }), 0, 30000, 100)}</label>
      </div>
      <div className="two">
        <label>Preset nubi DCS <input value={weather.cloudPreset} placeholder="es. Preset2" onChange={(e) => set({ cloudPreset: e.target.value })} /></label>
        <label>Precipitazioni
          <select value={weather.precip} onChange={(e) => set({ precip: Number(e.target.value) })}>
            {PRECIP.map((p, i) => <option key={i} value={i}>{p}</option>)}
          </select>
        </label>
      </div>
      <label className="inline"><input type="checkbox" checked={weather.fogEnabled} onChange={(e) => set({ fogEnabled: e.target.checked })} /> Nebbia</label>
      {weather.fogEnabled && (
        <div className="two">
          <label>Visibilità nebbia (m) {num(weather.fogVisibilityM, (n) => set({ fogVisibilityM: n }), 0, 6000, 50)}</label>
          <label>Spessore (ft) {num(weather.fogThicknessFt, (n) => set({ fogThicknessFt: n }), 0, 6600, 50)}</label>
        </div>
      )}
      <label className="inline"><input type="checkbox" checked={weather.dustEnabled} onChange={(e) => set({ dustEnabled: e.target.checked })} /> Polvere</label>
      {weather.dustEnabled && <label>Visibilità polvere (m) {num(weather.dustVisibilityM, (n) => set({ dustVisibilityM: n }), 0, 3000, 50)}</label>}
      <p className="hint">Il vento si imposta nella sezione Missione. Le impostazioni vengono scritte nel .miz con «Aggiorna copia .miz».</p>
      <div className="btnrow"><button onClick={() => onChange(undefined)}>Rimuovi meteo</button></div>
    </div>
  );
}
