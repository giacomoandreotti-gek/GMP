import { fmtClock } from "../core/timing";
import type { LabelMode, Track } from "../rehearsal/rehearsal";

export interface RehState { on: boolean; t: number; playing: boolean; speed: number; labels: LabelMode; only: string | null }
const SPEEDS = [1, 4, 16, 64];
const clockS = (min: number) => { const s = Math.round(((min % 1440) + 1440) % 1440 * 60); return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}Z`; };

interface Props { tracks: Track[]; range: [number, number] | null; reh: RehState; onReh: (p: Partial<RehState>) => void; activeId: string }

export function RehearsalPanel({ tracks, range, reh, onReh, activeId }: Props) {
  if (!range) return <div className="panel"><h3>Rehearsal</h3><div className="hint">Servono almeno un volo con due waypoint per simulare la missione.</div></div>;
  const [t0, t1] = range, span = Math.max(1, t1 - t0);
  const pct = (m: number) => `${Math.max(0, Math.min(100, ((m - t0) / span) * 100))}%`;
  return (
    <div className="panel rehearsal">
      <h3>Rehearsal</h3>
      <div className="rh-transport">
        <button className="rh-play" onClick={() => onReh({ playing: !reh.playing, on: true, t: !reh.playing && reh.t >= t1 ? t0 : reh.t })} data-rh="play" title={reh.playing ? "Pausa" : "Avvia"}>{reh.playing ? "⏸" : "▶"}</button>
        <span className="rh-time" data-rh="time">{clockS(reh.t)}</span>
        <div className="rh-speeds">{SPEEDS.map((s) => <button key={s} className={reh.speed === s ? "active" : ""} onClick={() => onReh({ speed: s })} data-speed={s}>{s}x</button>)}</div>
      </div>
      <div className="rh-scrub">
        <span>{fmtClock(t0)}</span>
        <input type="range" min={t0} max={t1} step={0.05} value={Math.min(t1, Math.max(t0, reh.t))} onChange={(e) => onReh({ t: Number(e.target.value), on: true })} data-rh="slider" />
        <span>{fmtClock(t1)}</span>
      </div>
      <div className="rh-lanes">
        {tracks.map((tr) => (
          <div key={tr.id} className={`rh-lane ${tr.id === activeId ? "act" : ""}`} onClick={() => onReh({ t: tr.startMin, on: true })} title="Clic: vai al decollo">
            <span className="rh-name" style={{ borderColor: tr.color }}>{tr.callsign}</span>
            <div className="rh-track"><i style={{ left: pct(tr.startMin), width: `calc(${pct(tr.endMin)} - ${pct(tr.startMin)})`, background: tr.color }} /><b style={{ left: pct(reh.t) }} /></div>
          </div>
        ))}
      </div>
      <div className="rh-opts">
        <label>Vai a <select value="" onChange={(e) => { const tr = tracks.find((x) => x.id === e.target.value); if (tr) onReh({ t: tr.startMin, on: true }); }} data-rh="jump">
          <option value="">— decollo di —</option>{tracks.map((tr) => <option key={tr.id} value={tr.id}>{tr.callsign}</option>)}</select></label>
        <label>Etichette <select value={reh.labels} onChange={(e) => onReh({ labels: e.target.value as LabelMode })} data-rh="labels">
          <option value="full">Complete</option><option value="name">Solo nome</option><option value="none">Nessuna</option></select></label>
        <label className="chk"><input type="checkbox" checked={reh.only === activeId && !!activeId} onChange={(e) => onReh({ only: e.target.checked ? activeId : null })} data-rh="only" /> Solo il volo attivo</label>
      </div>
      <div className="btnrow"><button onClick={() => onReh({ on: false, playing: false })} data-rh="exit">Esci dal Rehearsal (nascondi gli aerei)</button></div>
      <div className="hint">Gli aerei seguono le rotte con gli orari di decollo/TOT, le velocità, le quote e le soste impostate. Se cambi un TOT o un waypoint, la simulazione si aggiorna.</div>
    </div>
  );
}

/** Barra comandi sulla mappa mentre il Rehearsal è attivo (pannello chiuso o staccato). */
export function RehearsalBar({ range, reh, onReh }: { range: [number, number]; reh: RehState; onReh: (p: Partial<RehState>) => void }) {
  const [t0, t1] = range;
  return (
    <div className="rh-bar" data-rh="bar">
      <button onClick={() => onReh({ playing: !reh.playing, t: !reh.playing && reh.t >= t1 ? t0 : reh.t })} title={reh.playing ? "Pausa" : "Avvia"}>{reh.playing ? "⏸" : "▶"}</button>
      <b>{clockS(reh.t)}</b>
      <input type="range" min={t0} max={t1} step={0.05} value={Math.min(t1, Math.max(t0, reh.t))} onChange={(e) => onReh({ t: Number(e.target.value) })} />
      <select value={reh.speed} onChange={(e) => onReh({ speed: Number(e.target.value) })}>{SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}</select>
      <button onClick={() => onReh({ on: false, playing: false })} title="Esci dal Rehearsal">✕</button>
    </div>
  );
}
