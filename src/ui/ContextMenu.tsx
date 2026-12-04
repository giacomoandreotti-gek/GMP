import { useEffect, useRef, useState } from "react";

export interface CtxWp { altFt: number; altRef?: "msl" | "agl"; kias: number }
export interface CtxInfo { title: string; name: string; locked: boolean; lockedByAll: boolean }

/** Menu a tendina del tasto destro: blocco ON/OFF e rinomina, senza aprire i pannelli. */
export function ContextMenu({ x, y, info, wp, onWp, onLock, onRename, onClose }: {
  wp?: CtxWp; onWp?: (p: Partial<CtxWp>) => void; x: number; y: number; info: CtxInfo; onLock: () => void; onRename: (name: string) => void; onClose: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [val, setVal] = useState(info.name);
  const [alt, setAlt] = useState(String(wp?.altFt ?? ""));
  const [kias, setKias] = useState(String(wp?.kias ?? ""));
  const num = (s: string) => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) && s.trim() !== "" ? n : null; };
  const commitAlt = () => { const n = num(alt); if (n !== null && n >= 0 && n !== wp?.altFt) onWp?.({ altFt: Math.round(n) }); };
  const commitKias = () => { const n = num(kias); if (n !== null && n > 0 && n !== wp?.kias) onWp?.({ kias: Math.round(n) }); };
  const enter = (f: () => void) => (e: React.KeyboardEvent) => { e.stopPropagation(); if (e.key === "Enter") { f(); (e.target as HTMLElement).blur(); } if (e.key === "Escape") onClose(); };
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", down, true); window.addEventListener("keydown", key, true); window.addEventListener("blur", onClose);
    return () => { window.removeEventListener("mousedown", down, true); window.removeEventListener("keydown", key, true); window.removeEventListener("blur", onClose); };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 230), top = Math.min(y, window.innerHeight - (wp ? 240 : 140));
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
        {wp && onWp && (
          <div className="ctx-fields">
            <label>Quota <input value={alt} inputMode="numeric" onChange={(e) => setAlt(e.target.value)} onBlur={commitAlt} onKeyDown={enter(commitAlt)} data-ctx="alt" /> ft
              <select value={wp.altRef === "agl" ? "agl" : "msl"} onChange={(e) => onWp({ altRef: e.target.value === "agl" ? "agl" : undefined })} data-ctx="altref"><option value="msl">MSL</option><option value="agl">AGL</option></select></label>
            <label>Velocità <input value={kias} inputMode="numeric" onChange={(e) => setKias(e.target.value)} onBlur={commitKias} onKeyDown={enter(commitKias)} data-ctx="kias" /> KIAS</label>
          </div>
        )}
        <button role="menuitem" data-ctx="rename" onClick={() => setRenaming(true)}>✎ Rinomina…</button>
      </>)}
    </div>
  );
}
