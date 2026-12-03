import { useEffect, useRef, useState } from "react";
import type { ExportKind } from "../exporter";

const ITEMS: { kind: ExportKind; label: string; hint: string }[] = [
  { kind: "pdf-active", label: "Kneeboard PDF — volo attivo", hint: "Brief, rotta, minacce; pagine verticali" },
  { kind: "pdf-all", label: "Kneeboard PDF — tutti i voli", hint: "Un unico PDF con tutti i voli" },
  { kind: "png-active", label: "Immagini PNG per kneeboard DCS", hint: "Una PNG per pagina, volo attivo" },
  { kind: "miz", label: "Aggiorna copia .miz (DCS)", hint: "Rotte, carburante e meteo in una copia della missione" },
  { kind: "gpx", label: "GPX", hint: "Waypoint, rotte, zone" },
  { kind: "kml", label: "KML (Google Earth)", hint: "Rotte, minacce con raggio, zone" },
];

export function ExportMenu({ onExport, busy }: { onExport: (k: ExportKind) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} disabled={busy} className={open ? "active" : ""}>{busy ? "Esporto…" : "Esporta ▾"}</button>
      {open && (
        <div className="menulist">
          {ITEMS.map((i) => (
            <button key={i.kind} onClick={() => { setOpen(false); onExport(i.kind); }}>
              <b>{i.label}</b><span>{i.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
