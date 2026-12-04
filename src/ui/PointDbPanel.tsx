import { useRef, useState } from "react";
import { unzipSync, strFromU8 } from "fflate";
import { parsePointFile } from "../pointdb/gpxkml";
import { nextColor, type PointLayer } from "../pointdb/store";
import { POINT_KINDS, type PointKind } from "../core/types";

export interface DbSel { layer: string; idx: number }
interface Props {
  layers: PointLayer[];
  selected: DbSel | null;
  onAdd: (l: PointLayer) => void;
  onPatch: (id: string, patch: Partial<PointLayer>) => void;
  onRemove: (id: string) => void;
  onSelect: (s: DbSel | null) => void;
  onFit: (id: string) => void;
  onUse: (layer: string, idx: number, kind: PointKind) => void;
}

const newLayerId = () => `pl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function readText(f: File): Promise<string> {
  if (/\.kmz$/i.test(f.name)) {
    const files = unzipSync(new Uint8Array(await f.arrayBuffer()));
    const k = Object.keys(files).find((n) => /\.kml$/i.test(n));
    if (!k) throw new Error("nel KMZ non c'è nessun file .kml");
    return strFromU8(files[k]);
  }
  return f.text();
}

export function PointDbPanel(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [kind, setKind] = useState<PointKind>("nav");
  const sel = p.selected ? { layer: p.layers.find((l) => l.id === p.selected!.layer), idx: p.selected.idx } : null;
  const pt = sel?.layer?.points[sel.idx];

  const load = async (files: FileList | null) => {
    if (!files?.length) return;
    const out: string[] = [];
    let n = p.layers.length;
    for (const f of Array.from(files)) {
      try {
        const r = parsePointFile(await readText(f));
        if (!r.points.length) { out.push(`${f.name}: nessun punto trovato${r.skipped ? ` (${r.skipped} elementi non puntuali ignorati)` : ""}`); continue; }
        const layer: PointLayer = { id: newLayerId(), name: f.name.replace(/\.(gpx|kml|kmz)$/i, ""), color: nextColor(n++), visible: true, points: r.points };
        p.onAdd(layer);
        out.push(`${f.name}: ${r.points.length} punti${r.skipped ? `, ${r.skipped} ignorati` : ""}`);
      } catch (e) { out.push(`${f.name}: ${(e as Error).message}`); }
    }
    setMsg(out.join(" · "));
    if (input.current) input.current.value = "";
  };

  return (
    <div className="panel">
      <h3>Banche dati punti (GPX / KML)</h3>
      <p className="hint">Carica i file di punti che hai già: restano salvati nell'app e si vedono sulla mappa senza finire nella missione. Da un punto puoi poi aggiungerlo alla missione.</p>
      <div className="btnrow">
        <button onClick={() => input.current?.click()}>Carica GPX / KML…</button>
      </div>
      <input ref={input} type="file" multiple accept=".gpx,.kml,.kmz" style={{ display: "none" }} data-testid="pointdb-input" onChange={(e) => void load(e.target.files)} />
      {msg && <p className="hint">{msg}</p>}
      {p.layers.map((l) => (
        <div key={l.id} className="dbrow">
          <input type="checkbox" checked={l.visible} onChange={(e) => p.onPatch(l.id, { visible: e.target.checked })} title="Mostra sulla mappa" />
          <input type="color" value={l.color} onChange={(e) => p.onPatch(l.id, { color: e.target.value })} title="Colore sulla mappa" />
          <input className="dbname" value={l.name} onChange={(e) => p.onPatch(l.id, { name: e.target.value })} />
          <span className="muted">{l.points.length}</span>
          <button onClick={() => p.onFit(l.id)} title="Inquadra">⌖</button>
          <button onClick={() => p.onRemove(l.id)} title="Rimuovi la banca dati">✕</button>
        </div>
      ))}
      {pt && sel?.layer && (
        <div className="aerocard">
          <div className="row"><b>{pt.name}</b><button onClick={() => p.onSelect(null)} title="Chiudi">✕</button></div>
          <div className="muted">{sel.layer.name}{pt.group ? ` · ${pt.group}` : ""}</div>
          <div className="mono">{pt.lat.toFixed(5)}, {pt.lon.toFixed(5)}{pt.eleM !== null ? ` · ${Math.round(pt.eleM)} m` : ""}</div>
          {pt.desc && <div>{pt.desc.slice(0, 300)}</div>}
          <div className="btnrow">
            <select value={kind} onChange={(e) => setKind(e.target.value as PointKind)}>
              {POINT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
            <button onClick={() => p.onUse(sel.layer!.id, sel.idx, kind)}>Aggiungi alla missione</button>
          </div>
        </div>
      )}
    </div>
  );
}
