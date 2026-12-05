import type { CoordFormat } from "../core/coords";
import { toMagnetic } from "../core/geo";
import { SPEED_TYPES, convertSpeed, fmtSpeed, speedInfo, speedOfSoundKt, tasToKias, type SpeedType } from "../core/speed";
import { windAt } from "../core/wind";
import { WP_KINDS, type LegResult, type WindLayer, type Waypoint, type WpKind } from "../core/types";
import { fmtClock } from "../core/timing";
import { CoordInput } from "./CoordInput";
import { LockButton, Num } from "./fields";

interface Props {
  waypoints: Waypoint[]; selectedId: string | null; leg?: LegResult; clockMin?: number; groundM?: number;
  coordFormat: CoordFormat; magVarDeg: number; wind: WindLayer[]; lockAll: boolean;
  onSelect: (id: string) => void; onChange: (id: string, patch: Partial<Waypoint>) => void; onApplyAll: (patch: Partial<Waypoint>) => void;
}

const deg3 = (v: number) => String(Math.round(v) % 360).padStart(3, "0") + "°M";
const hms = (min: number) => { const s = Math.round(min * 60); return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/** Scheda del waypoint selezionato: tutte le proprietà modificabili e i dati di navigazione calcolati. */
export function WaypointInspector(p: Props) {
  const idx = p.waypoints.findIndex((w) => w.id === p.selectedId);
  const w = idx >= 0 ? p.waypoints[idx] : null;
  return (
    <div className="panel wpinsp" data-insp="root">
      <h3>Waypoint {w && <span className="wpnav">
        <button onClick={() => p.onSelect(p.waypoints[Math.max(0, idx - 1)].id)} disabled={idx <= 0} title="Waypoint precedente">◀</button>
        <b>{idx + 1}/{p.waypoints.length}</b>
        <button onClick={() => p.onSelect(p.waypoints[Math.min(p.waypoints.length - 1, idx + 1)].id)} disabled={idx >= p.waypoints.length - 1} title="Waypoint successivo">▶</button>
      </span>}</h3>
      {!w ? <div className="hint">Seleziona un waypoint (sulla mappa o nella tabella) per modificarne ogni proprietà.</div> : (<WpBody {...p} w={w} idx={idx} />)}
    </div>
  );
}

function WpBody({ w, idx, leg, clockMin, groundM, coordFormat, magVarDeg, wind, lockAll, onChange, onApplyAll }: Props & { w: Waypoint; idx: number }) {
  const locked = lockAll || w.locked;
  const sp = speedInfo(w.spd);
  const tas = leg?.tasKt, wd = windAt(wind, w.altFt);
  return (<>
    <div className="insp-row"><label>Nome</label><input value={w.name} onChange={(e) => onChange(w.id, { name: e.target.value })} data-insp="name" />
      <LockButton locked={w.locked} forced={lockAll} onToggle={() => onChange(w.id, { locked: !w.locked })} /></div>
    <div className="insp-row"><label>Tipo</label>
      <select value={w.kind} onChange={(e) => onChange(w.id, { kind: e.target.value as WpKind })}>{WP_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></div>
    <div className="insp-row"><label>Coord.</label><CoordInput lat={w.lat} lon={w.lon} format={coordFormat} width={coordFormat === "mgrs" ? 190 : 230} disabled={locked} onChange={(la, lo) => onChange(w.id, { lat: la, lon: lo })} /></div>
    <div className="insp-row"><label>Quota</label>
      <Num step={500} min={0} max={60000} w={80} value={w.altFt} onChange={(v) => onChange(w.id, { altFt: v })} /> <span className="u">ft</span>
      <select className="altref" value={w.altRef ?? "msl"} onChange={(e) => onChange(w.id, { altRef: e.target.value === "agl" ? "agl" : undefined })} data-insp="altref"><option value="msl">MSL</option><option value="agl">AGL</option></select>
      <button className="applyall" title={`Imposta ${w.altFt} ft ${w.altRef === "agl" ? "AGL" : "MSL"} su tutti i waypoint`} onClick={() => onApplyAll({ altFt: w.altFt, altRef: w.altRef === "agl" ? "agl" : undefined })}>⇊</button></div>
    <div className="insp-row"><label>Velocità</label>
      <select className="spdtype" value={w.spd ?? "ias"} data-insp="spd" onChange={(e) => { const to = e.target.value as SpeedType; onChange(w.id, { spd: to === "ias" ? undefined : to, kias: convertSpeed(w.spd, w.kias, to, w.altFt) }); }}>
        {SPEED_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
      <Num step={sp.step} min={sp.min} max={sp.max} w={72} value={w.kias} onChange={(v) => onChange(w.id, { kias: v })} /> <span className="u">{sp.unit}</span>
      <button className="applyall" title={`Imposta ${fmtSpeed(w.spd, w.kias)} su tutti i waypoint`} onClick={() => onApplyAll({ kias: w.kias, spd: w.spd })}>⇊</button></div>
    <div className="insp-row"><label>Attesa</label><Num step={1} min={0} max={600} w={72} value={w.holdMin} onChange={(v) => onChange(w.id, { holdMin: v })} /> <span className="u">min</span></div>

    <h4>Dati di navigazione</h4>
    <dl className="navinfo" data-insp="nav">
      <dt>Distanza</dt><dd>{leg ? `${Math.round(leg.distNm * 10) / 10} NM` : "—"}</dd>
      <dt>GS</dt><dd>{leg ? `${Math.round(leg.gsKt)} kt` : "—"}</dd>
      <dt>TAS</dt><dd>{tas ? `${Math.round(tas)} kt` : "—"}</dd>
      <dt>CAS</dt><dd>{tas ? `${Math.round(tasToKias(tas, w.altFt))} kt` : "—"}</dd>
      <dt>Mach</dt><dd>{tas ? (tas / speedOfSoundKt(w.altFt)).toFixed(2) : "—"}</dd>
      <dt>HDG</dt><dd>{leg ? deg3(toMagnetic(leg.headingTrue, magVarDeg)) : "—"}</dd>
      <dt>TRK</dt><dd>{leg ? deg3(toMagnetic(leg.courseTrue, magVarDeg)) : "—"}</dd>
      <dt>ETE</dt><dd>{leg ? hms(leg.timeMin + leg.holdMin) : "—"}</dd>
      <dt>ETA</dt><dd>{clockMin !== undefined ? fmtClock(clockMin) : "—"}</dd>
      <dt>Elevazione</dt><dd>{groundM !== undefined ? `${Math.round(groundM * 3.28084)} ft` : "—"}</dd>
      <dt>Declinazione</dt><dd>{Math.abs(magVarDeg).toFixed(1)}° {magVarDeg >= 0 ? "E" : "W"}</dd>
      <dt>Vento</dt><dd>{`${String(Math.round(wd.dirFromDeg) % 360).padStart(3, "0")}° / ${Math.round(wd.speedKt)} kt`}</dd>
    </dl>
    {idx === 0 && <div className="hint">Il primo waypoint è il decollo: i dati di tratta compaiono dal secondo.</div>}
  </>);
}
