import { useRef, useState, type ReactNode } from "react";

export type DockId = "rehearsal" | "profile" | "aceditor" | "holding" | "draw" | "points" | "threats" | "bullseye" | "weather" | "aero" | "maps" | "terrain" | "pointdb";

const svg = (children: ReactNode) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
export const DOCK_ITEMS: { id: DockId; label: string; icon: ReactNode; tool?: boolean; left?: boolean; bottom?: boolean }[] = [
  { id: "points", label: "Punti", icon: svg(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>) },
  { id: "threats", label: "Minacce e zone", icon: svg(<><path d="M12 3l9 16H3z" /><path d="M12 10v4M12 16.5v.5" /></>) },
  { id: "bullseye", label: "Bullseye", icon: svg(<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>) },
  { id: "weather", label: "Meteo", icon: svg(<><path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9z" /><path d="M8 21l1-2M12 21l1-2M16 21l1-2" /></>) },
  { id: "aero", label: "Aeroporti", icon: svg(<><circle cx="12" cy="12" r="6" /><path d="M2.5 12h19" strokeWidth="2.6" /></>) },
  { id: "maps", label: "Mappe", icon: svg(<><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>) },
  { id: "terrain", label: "Terreno 3D", icon: svg(<><path d="M2 19l6-10 4 6 3-4 7 8z" /><path d="M8 9l1.5 2.5" /></>) },
  { id: "draw", label: "Disegno", tool: true, icon: svg(<><path d="M4 20l1-4L17 4l3 3L8 19z" /><path d="M14 7l3 3" /></>) },
  { id: "rehearsal", label: "Rehearsal", left: true, icon: svg(<><circle cx="12" cy="12" r="9" /><path d="M10 8.5l6 3.5-6 3.5z" /></>) },
  { id: "holding", label: "Holding", tool: true, icon: svg(<><rect x="4" y="7" width="16" height="10" rx="5" /><path d="M9 7l2-2.2M9 7l2 2.2" /></>) },
  { id: "profile", label: "Profilo verticale", left: true, icon: svg(<><path d="M3 19h18" /><path d="M3 19l5-7 3 3 4-8 6 12" /><path d="M3 8h18" strokeDasharray="2 2.5" /></>) },
  { id: "aceditor", label: "Editor velivoli", left: true, bottom: true, icon: svg(<><path d="M12 2.5l1.6 6.2 6.9 3.8v2l-6.9-1.6-.4 4.4 2 1.6v1.3L12 19.5 8.8 20.2v-1.3l2-1.6-.4-4.4-6.9 1.6v-2l6.9-3.8z" /><path d="M17 3l4 4-6 6h-4v-4z" strokeWidth="1.4" /></>) },
  { id: "pointdb", label: "Punti GPX/KML", icon: svg(<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>) },
];

/** Colonna di icone a destra, in stile Photoshop: un clic apre la finestra relativa, un secondo la chiude. */
export function Dock({ open, onToggle, counts, measuring, onMeasure, drawing, detached }: { open: DockId | null; onToggle: (id: DockId) => void; counts?: Partial<Record<DockId, number>>; measuring?: boolean; onMeasure?: () => void; drawing?: boolean; detached?: Partial<Record<DockId, boolean>> }) {
  const item = (d: (typeof DOCK_ITEMS)[number]) => (
    <button key={d.id} className={`dockbtn ${open === d.id || (d.id === "draw" && drawing) ? "active" : ""} ${detached?.[d.id] ? "detached" : ""}`} data-dock={d.id} title={detached?.[d.id] ? `${d.label} — in finestra separata (clic per riattaccare)` : d.label} onClick={() => onToggle(d.id)}>
      {d.icon}<span>{d.label}</span>{!!counts?.[d.id] && <i className="dockcount">{counts[d.id]}</i>}{detached?.[d.id] && <i className="dockdet">⧉</i>}
    </button>
  );
  return (
    <nav className="dock" aria-label="Finestre">
      {DOCK_ITEMS.filter((d) => !d.tool && !d.left).map((d) => item(d))}
      <span className="dockline" />
      {DOCK_ITEMS.filter((d) => d.tool).map((d) => item(d))}
      {onMeasure && (<>
        <button className={`dockbtn ${measuring ? "active" : ""}`} data-tool="measure" title="Misura distanza e rotta tra due punti (clic su due punti della mappa)" onClick={onMeasure}>
          {svg(<><path d="M3 17L17 3l4 4L7 21z" /><path d="M7 13l2 2M10 10l2 2M13 7l2 2" /></>)}<span>Misura</span>
        </button>
      </>)}
    </nav>
  );
}

export function Flyout({ id, onClose, onDetach, onAttach, children }: { id: DockId; onClose?: () => void; onDetach?: () => void; onAttach?: () => void; children: ReactNode }) {
  const item = DOCK_ITEMS.find((d) => d.id === id)!;
  const sec = useRef<HTMLElement>(null);
  const [w, setW] = useState<number | null>(() => { try { const v = Number(localStorage.getItem(`gmp.flyw.${id}`)); return v >= 300 ? v : null; } catch { return null; } });
  /** Ridimensiona trascinando il bordo sinistro; la larghezza è ricordata per ogni tool. */
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = sec.current; if (!el) return;
    e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = el.offsetWidth, max = (el.parentElement?.clientWidth ?? 1200) - 8;
    const move = (ev: PointerEvent) => setW(Math.round(Math.max(300, Math.min(max, w0 + (x0 - ev.clientX)))));
    const up = (ev: PointerEvent) => {
      (e.target as HTMLElement).releasePointerCapture?.(ev.pointerId);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      try { localStorage.setItem(`gmp.flyw.${id}`, String(Math.round(el.offsetWidth))); } catch { /* ok */ }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return (
    <section ref={sec} style={!onAttach && w ? { width: w, maxWidth: "98%" } : undefined} className={`flyout ${id === "points" || id === "threats" || id === "profile" || id === "aceditor" ? "wide" : ""} ${onAttach ? "detached" : ""}`} data-flyout={id}>
      {!onAttach && <div className="flyresize" onPointerDown={startResize} onDoubleClick={() => { setW(null); try { localStorage.removeItem(`gmp.flyw.${id}`); } catch { /* ok */ } }} title="Trascina per ridimensionare (doppio clic: larghezza originale)" data-resize={id} />}
      <div className="flyouthead"><span className="flyouticon">{item.icon}</span><b>{item.label}</b><span className="grow" />
        {onDetach && <button onClick={onDetach} title="Stacca in una finestra separata (spostabile su un altro monitor)" data-detach={id}>⧉ Stacca</button>}
        {onAttach && <button onClick={onAttach} title="Riattacca al pannello dei tool" data-attach={id}>⇲ Riattacca</button>}
        {onClose && <button onClick={onClose} title="Chiudi (Esc)">✕</button>}</div>
      <div className="flyoutbody">{children}</div>
    </section>
  );
}

/** Colonna di icone a sinistra: apre/chiude il pannello dei voli per avere la mappa a tutto schermo. */
export function LeftDock({ open, onToggle, dock, onDock, detached }: { open: boolean; onToggle: () => void; dock?: DockId | null; onDock?: (id: DockId) => void; detached?: Partial<Record<DockId, boolean>> }) {
  return (
    <nav className="dock ldock" aria-label="Pannello voli">
      <button className={`dockbtn ${open ? "active" : ""}`} data-ldock="flights" title="Voli e missione (clic per aprire/chiudere)" onClick={onToggle}>
        {svg(<path d="M21 15.5v-2L13.5 9V4.5a1.5 1.5 0 0 0-3 0V9L3 13.5v2l7.5-2.2V18l-2 1.5V21l3.5-1 3.5 1v-1.5l-2-1.5v-4.7z" />)}<span>Voli</span>
      </button>
      {onDock && DOCK_ITEMS.filter((d) => d.left).map((d) => (
        <button key={d.id} className={`dockbtn ${d.bottom ? "bottom" : ""} ${dock === d.id ? "active" : ""} ${detached?.[d.id] ? "detached" : ""}`} data-dock={d.id} title={`${d.label} (si apre a destra)`} onClick={() => onDock(d.id)}>
          {d.icon}<span>{d.label}</span>{detached?.[d.id] && <i className="dockdet">⧉</i>}
        </button>
      ))}
    </nav>
  );
}
