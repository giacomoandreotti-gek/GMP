import type { ReactNode } from "react";

export type DockId = "bullseye" | "weather" | "aero" | "maps" | "terrain" | "pointdb";

const svg = (children: ReactNode) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
export const DOCK_ITEMS: { id: DockId; label: string; icon: ReactNode }[] = [
  { id: "bullseye", label: "Bullseye", icon: svg(<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>) },
  { id: "weather", label: "Meteo", icon: svg(<><path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9z" /><path d="M8 21l1-2M12 21l1-2M16 21l1-2" /></>) },
  { id: "aero", label: "Aeroporti", icon: svg(<><circle cx="12" cy="12" r="6" /><path d="M2.5 12h19" strokeWidth="2.6" /></>) },
  { id: "maps", label: "Mappe", icon: svg(<><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>) },
  { id: "terrain", label: "Terreno 3D", icon: svg(<><path d="M2 19l6-10 4 6 3-4 7 8z" /><path d="M8 9l1.5 2.5" /></>) },
  { id: "pointdb", label: "Punti GPX/KML", icon: svg(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>) },
];

/** Colonna di icone a destra, in stile Photoshop: un clic apre la finestra relativa, un secondo la chiude. */
export function Dock({ open, onToggle }: { open: DockId | null; onToggle: (id: DockId) => void }) {
  return (
    <nav className="dock" aria-label="Finestre">
      {DOCK_ITEMS.map((d) => (
        <button key={d.id} className={`dockbtn ${open === d.id ? "active" : ""}`} data-dock={d.id} title={d.label} onClick={() => onToggle(d.id)}>
          {d.icon}<span>{d.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function Flyout({ id, onClose, children }: { id: DockId; onClose: () => void; children: ReactNode }) {
  const item = DOCK_ITEMS.find((d) => d.id === id)!;
  return (
    <section className="flyout" data-flyout={id}>
      <div className="flyouthead"><span className="flyouticon">{item.icon}</span><b>{item.label}</b><span className="grow" /><button onClick={onClose} title="Chiudi (Esc)">✕</button></div>
      <div className="flyoutbody">{children}</div>
    </section>
  );
}
