import type { Holding, HoldingKind } from "../core/types";
import { HOLDING_KINDS } from "../core/types";
import type { CoordFormat } from "../core/coords";
import { CoordInput } from "./CoordInput";
import { LockButton, Num } from "./fields";
import { FIG_QUICK, pathLengthNm, holdingPath } from "../holding/holding";

export interface HoldingView { h: Holding; lat: number; lon: number; inboundDeg: number; linked: boolean; onStationMin: number }

interface Props {
  holdings: HoldingView[]; selectedId: string | null; onSelect: (id: string | null) => void; coordFormat: CoordFormat; lockAll: boolean;
  adding: boolean; onAdd: () => void; onChange: (id: string, p: Partial<Holding>) => void; onRemove: (id: string) => void; onUnlink: (id: string) => void; onFocus: (id: string) => void;
}

const dirs = ["N", "E", "S", "W", "N"];

export function HoldingPanel(p: Props) {
  const v = p.holdings.find((x) => x.h.id === p.selectedId);
  const h = v?.h;
  const lockedAll = !!v && (p.lockAll || h!.locked);
  const set = (patch: Partial<Holding>) => h && p.onChange(h.id, patch);
  const optNum = (x: number | undefined, f: (n: number | undefined) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { const n = e.target.valueAsNumber; f(Number.isFinite(n) ? Math.max(0, n) : undefined); };
  const per = v ? pathLengthNm(holdingPath({ lat: v.lat, lon: v.lon }, v.inboundDeg, h!.legNm, h!.widthNm, h!.clockwise)) : 0;
  return (
    <div className="panel hold">
      <h3>Holding</h3>
      <div className="hd-row">
        <button className={p.adding ? "active" : ""} onClick={p.onAdd} data-hd="add" title="Poi fai clic sulla mappa per posizionare il fix (oppure tasto destro su un waypoint → Aggiungi holding)">＋ Holding sulla mappa</button>
        {p.adding && <span className="hint">Clic sulla mappa per posizionare il fix…</span>}
      </div>
      {p.holdings.length === 0 && <div className="empty">Nessun holding. Usa il pulsante qui sopra, oppure fai clic destro su un waypoint della rotta e scegli <b>Aggiungi holding</b>.</div>}
      <div className="hd-list">
        {p.holdings.map((x) => (
          <div key={x.h.id} className={`hd-item ${x.h.id === p.selectedId ? "sel" : ""}`} onClick={() => p.onSelect(x.h.id === p.selectedId ? null : x.h.id)} data-hd-item={x.h.id}>
            <i style={{ background: x.h.color }} /><b>{x.h.name}</b>
            <span className="grow hint">{HOLDING_KINDS.find((k) => k.id === x.h.kind)?.label} · {x.h.legNm}×{x.h.widthNm} NM · {Math.round(x.inboundDeg).toString().padStart(3, "0")}°{x.linked ? " · su WP" : ""}</span>
            <button title="Inquadra" onClick={(e) => { e.stopPropagation(); p.onFocus(x.h.id); }}>⌖</button>
            <button title="Elimina" disabled={p.lockAll || x.h.locked} onClick={(e) => { e.stopPropagation(); p.onRemove(x.h.id); }} data-hd="remove">✕</button>
          </div>
        ))}
      </div>
      {v && h && (
        <div data-hd="editor">
          <div className="hd-sec">Proprietà base</div>
          {v.linked && <div className="hd-link">📌 Agganciato a un waypoint: fix e durata seguono il waypoint. <button onClick={() => p.onUnlink(h.id)} data-hd="unlink">Sgancia</button></div>}
          <div className="hd-row">
            <LockButton locked={h.locked} forced={p.lockAll} onToggle={() => set({ locked: !h.locked })} />
            <label>Nome<input value={h.name} onChange={(e) => set({ name: e.target.value })} data-hd="name" style={{ width: 150 }} /></label>
          </div>
          <label>Fix (ancoraggio)
            <CoordInput lat={v.lat} lon={v.lon} format={p.coordFormat} width={p.coordFormat === "mgrs" ? 170 : 230} disabled={lockedAll || v.linked} onChange={(la, lo) => set({ lat: la, lon: lo })} />
          </label>
          <label>Rotta inbound (vera) <b data-hd="course">{String(Math.round(v.inboundDeg) % 360).padStart(3, "0")}°T</b>
            {h.wpId && <span className="hint"> <label style={{ display: "inline" }}><input type="checkbox" checked={h.autoCourse !== false} disabled={lockedAll} data-hd="auto" onChange={(e) => set(e.target.checked ? { autoCourse: true } : { autoCourse: false, inboundDeg: v.inboundDeg })} /> segue la rotta</label></span>}
            <input type="range" min={0} max={359} step={1} value={Math.round(v.inboundDeg) % 360} disabled={lockedAll || (!!h.wpId && h.autoCourse !== false)} data-hd="slider"
              onChange={(e) => set({ inboundDeg: Number(e.target.value) })} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--muted)" }}>{dirs.map((d, i) => <span key={i}>{d}</span>)}</div>
          </label>
          <div className="hd-row">
            <label>Lunghezza (NM)<Num w={70} step={1} min={0.5} max={200} value={h.legNm} onChange={(n) => set({ legNm: Math.max(0.5, n) })} /></label>
            <label>Larghezza (NM)<Num w={70} step={1} min={0.5} max={100} value={h.widthNm} onChange={(n) => set({ widthNm: Math.max(0.5, n) })} /></label>
            <label className="pf-chk"><input type="checkbox" checked={h.clockwise} disabled={lockedAll} data-hd="cw" onChange={(e) => set({ clockwise: e.target.checked })} /> Virata a destra (orario)</label>
          </div>
          <div className="hd-row">
            <label>Durata in stazione (min)<Num w={80} step={1} min={0} max={600} value={v.onStationMin} onChange={(n) => set({ onStationMin: Math.max(0, n) })} /></label>
            <span className="hint">Circuito ≈ {per.toFixed(1)} NM</span>
          </div>
          <div className="hd-sec">Stile</div>
          <label>Colore <input type="color" value={h.color} onChange={(e) => set({ color: e.target.value })} data-hd="color" /></label>
          <div className="hd-sec">Altre proprietà</div>
          <div className="hd-row">
            <label>Tipo<select value={h.kind} data-hd="kind" onChange={(e) => { const k = e.target.value as HoldingKind; const was = HOLDING_KINDS.find((x) => x.id === h.kind)!.color; set({ kind: k, ...(h.color === was ? { color: HOLDING_KINDS.find((x) => x.id === k)!.color } : {}) }); }}>
              {HOLDING_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
            <label>Freq<input style={{ width: 90 }} value={h.freq ?? ""} placeholder="251.400" onChange={(e) => set({ freq: e.target.value || undefined })} /></label>
          </div>
          <div className="hd-row">
            <label>Quota min (ft)<input type="number" style={{ width: 90 }} step={1000} min={0} value={h.minAltFt ?? ""} onChange={optNum(h.minAltFt, (n) => set({ minAltFt: n }))} data-hd="minalt" /></label>
            <label>Quota max (ft)<input type="number" style={{ width: 90 }} step={1000} min={0} value={h.maxAltFt ?? ""} onChange={optNum(h.maxAltFt, (n) => set({ maxAltFt: n }))} data-hd="maxalt" /></label>
          </div>
          <div className="hd-sec">Misure rapide (lungh. × largh.)</div>
          <div className="hd-quick">
            {FIG_QUICK.map(([l, w]) => <button key={`${l}x${w}`} disabled={lockedAll} onClick={() => set({ legNm: l, widthNm: w })} data-hd-quick={`${l}x${w}`}>{l}×{w} NM</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
