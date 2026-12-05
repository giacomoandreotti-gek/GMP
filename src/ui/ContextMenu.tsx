import { useEffect, useRef, useState } from "react";
import { SPEED_TYPES, convertSpeed, speedInfo, type SpeedType } from "../core/speed";

export interface CtxWp { altFt: number; altRef?: "msl" | "agl"; kias: number; spd?: SpeedType }
export interface CtxInfo { title: string; name: string; locked: boolean; lockedByAll: boolean }

/** Menu a tendina del tasto destro: blocco ON/OFF e rinomina, senza aprire i pannelli. */
export function ContextMenu({ x, y, info, wp, onWp, onLock, onRename, onClose, onAddHolding, hasHolding, kinds }: {
  /** Cambio di categoria (punti, minacce, zone). */
  kinds?: { value: string; options: readonly { id: string; label: string }[]; onChange: (id: string) => void };
  onAddHolding?: () => void; hasHolding?: boolean; wp?: CtxWp; onWp?: (p: Partial<CtxWp>) => void; x: number; y: number; info: CtxInfo; onLock: () => void; onRename: (name: string) => void; onClose: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [val, setVal] = useState(info.name);
  const [alt, setAlt] = useState(String(wp?.altFt ?? ""));
  const [kias, setKias] = useState(String(wp?.kias ?? ""));
  const num = (s: string) => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) && s.trim() !== "" ? n : null; };
  const commitAlt = () => { const n = num(alt); if (n !== null && n >= 0 && n !== wp?.altFt) onWp?.({ altFt: Math.round(n) }); };
  const commitKias = () => { const n = num(kias); if (n !== null && n > 0 && n !== wp?.kias) onWp?.({ kias: wp?.spd === "mach" ? Math.round(n * 100) / 100 : Math.round(n) }); };
  const enter = (f: () => void) => (e: React.KeyboardEvent) => { e.stopPropagation(); if (e.key === "Enter") { f(); (e.target as HTMLElement).blur(); } if (e.key === "Escape") onClose(); };
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", down, true); window.addEventListener("keydown", key, true); window.addEventListener("blur", onClose);
    return () => { window.removeEventListener("mousedown", down, true); window.removeEventListener("keydown", key, true); window.removeEventListener("blur", onClose); };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 230), top = Math.min(y, window.innerHeight - (wp ? 280 : kinds ? 190 : 140));
  const commit = () => { const v = val.trim(); if (v) onRename(v); onClose(); };
  return (
    <div className="ctxmenu" ref={box} style={{ left, top }} onContextMenu={(e) => e.preventDefault()} role="menu">
      <div className="ctx-title">{info.title}: <b>{info.name || "—"}</b></div>
      {renaming ? (
        <div className="ctx-rename">
          <input autoFocus value={val} onChange={(e) => setVal(e.target.value)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commit(); if (e.key === "Escape") onClose(); }} data-ctx="input" />
          <button onClick={commit} data-ctx="ok">OK</button>
        </div>
      ) : (<>
        <button role="menuitem" data-ctx="lock" disabled={info.lockedByAll} onClick={() => { onLock(); onClose(); }}
          title={info.lockedByAll ? "Tutto è bloccato (interruttore «Blocca tutto»)" : ""}>
          {info.locked ? "🔓 Sblocca" : "🔒 Blocca"} <span className="ctx-state">{info.locked ? "ON" : "OFF"}</span>
        </button>
        {kinds && (
          <div className="ctx-fields">
            <label>Tipo <select value={kinds.value} data-ctx="kind" onChange={(e) => { kinds.onChange(e.target.value); onClose(); }}>
              {kinds.options.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
          </div>
        )}
        {wp && onWp && (
          <div className="ctx-fields">
            <label>Quota <input value={alt} inputMode="numeric" onChange={(e) => setAlt(e.target.value)} onBlur={commitAlt} onKeyDown={enter(commitAlt)} data-ctx="alt" /> ft
              <select value={wp.altRef === "agl" ? "agl" : "msl"} onChange={(e) => onWp({ altRef: e.target.value === "agl" ? "agl" : undefined })} data-ctx="altref"><option value="msl">MSL</option><option value="agl">AGL</option></select></label>
            <label>Velocità <input value={kias} inputMode="decimal" onChange={(e) => setKias(e.target.value)} onBlur={commitKias} onKeyDown={enter(commitKias)} data-ctx="kias" />
              <select value={wp.spd ?? "ias"} data-ctx="spd" onChange={(e) => { const to = e.target.value as SpeedType; const v = convertSpeed(wp.spd, wp.kias, to, wp.altFt); setKias(String(v)); onWp({ spd: to === "ias" ? undefined : to, kias: v }); }}>
                {SPEED_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>{speedInfo(wp.spd).unit}</label>
          </div>
        )}
        {onAddHolding && <button role="menuitem" data-ctx="holding" onClick={() => { onAddHolding(); onClose(); }}>{hasHolding ? "⭕ Apri holding" : "⭕ Aggiungi holding"}</button>}
        <button role="menuitem" data-ctx="rename" onClick={() => setRenaming(true)}>✎ Rinomina…</button>
      </>)}
    </div>
  );
}

export interface KindOpt { id: string; label: string }
/** Menu del tasto destro su un punto vuoto della mappa: crea rapidamente elementi in quel punto. */
export function MapMenu({ x, y, pointKinds, threatKinds, zoneKinds, defaultPoint, onWaypoint, onPoint, onThreat, onZone, onHolding, onClose }: {
  x: number; y: number; pointKinds: readonly KindOpt[]; threatKinds: readonly KindOpt[]; zoneKinds: readonly KindOpt[]; defaultPoint: string;
  onWaypoint: () => void; onPoint: (k: string) => void; onThreat: (k: string) => void; onZone: (k: string) => void; onHolding: () => void; onClose: () => void;
}) {
  const [pk, setPk] = useState(defaultPoint), [tk, setTk] = useState(threatKinds[0]?.id ?? ""), [zk, setZk] = useState(zoneKinds[0]?.id ?? "");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", down, true); window.addEventListener("keydown", key, true); window.addEventListener("blur", onClose);
    return () => { window.removeEventListener("mousedown", down, true); window.removeEventListener("keydown", key, true); window.removeEventListener("blur", onClose); };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 300), top = Math.min(y, window.innerHeight - 250);
  const row = (key: string, label: string, kinds: readonly KindOpt[] | null, val: string, set: (v: string) => void, go: () => void) => (
    <div className="ctx-addrow">
      <button role="menuitem" data-map-add={key} onClick={() => { go(); onClose(); }}>＋ {label}</button>
      {kinds && <select value={val} onChange={(e) => set(e.target.value)} data-map-kind={key}>{kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>}
    </div>
  );
  return (
    <div className="ctxmenu" ref={box} style={{ left, top }} onContextMenu={(e) => e.preventDefault()} role="menu" data-ctx="map">
      <div className="ctx-title">Aggiungi qui</div>
      {row("wp", "Waypoint", null, "", () => {}, onWaypoint)}
      {row("threat", "Minaccia", threatKinds, tk, setTk, () => onThreat(tk))}
      {row("zone", "Zona", zoneKinds, zk, setZk, () => onZone(zk))}
      {row("point", "Punto", pointKinds, pk, setPk, () => onPoint(pk))}
      {row("holding", "Holding", null, "", () => {}, onHolding)}
    </div>
  );
}
