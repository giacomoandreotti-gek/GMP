import { useState } from "react";
import { MAX_ONLINE_SOURCES, PRESETS, canAddOnline, countOnline, type MapSource } from "../map/sources";
import { isTauri, type HgtInfo } from "../platform";
import type { TerrainMode, TerrainPrefs } from "../map/terrain";

export type SourceStatus = "loading" | "ready" | { error: string };

interface Props {
  /** quale parte mostrare: le mappe o il terreno 3D (finestre separate nel dock) */
  section: "maps" | "terrain";
  terrain: TerrainPrefs;
  hgtInfo: HgtInfo | null;
  terrMsg: string | null;
  onTerrain: (t: Partial<TerrainPrefs>) => void;
  onPickHgt: () => void;
  onClearHgt: () => void;
  sources: MapSource[];
  status: Record<string, SourceStatus>;
  message: string | null;
  onAddOnline: (name: string, url: string, attribution: string, maxZoom: number) => void;
  onAddOffline: (kind: "mbtiles" | "geotiff") => void;
  onRemove: (id: string) => void;
  onMove: (id: string, d: -1 | 1) => void;
  onPatch: (id: string, patch: Partial<MapSource>) => void;
  onFit: (id: string) => void;
}

export function SourcesPanel(p: Props) {
  const [custom, setCustom] = useState({ name: "", url: "", attr: "", maxZoom: 18 });
  const [showCustom, setShowCustom] = useState(false);
  const full = !canAddOnline(p.sources);

  return (
    <div className="panel">
      {p.section === "maps" && (<>
      <h3>Mappe</h3>
      <p className="hint">Sorgenti online: {countOnline(p.sources)}/{MAX_ONLINE_SOURCES}. Le offline non hanno limite. In cima = sopra.</p>

      <ul className="srclist">
        {[...p.sources].map((s, i) => {
          const st = p.status[s.id];
          return (
            <li key={s.id} className={s.enabled ? "" : "off"}>
              <div className="row">
                <input type="checkbox" checked={s.enabled} onChange={(e) => p.onPatch(s.id, { enabled: e.target.checked })} title="Visibile" />
                <span className={`tag ${s.kind}`}>{s.kind === "online" ? "online" : s.kind}</span>
                <span className="name" title={s.kind === "online" ? s.urlTemplate : s.path}>{s.name}</span>
                <button onClick={() => p.onMove(s.id, -1)} disabled={i === 0} title="Sposta su">↑</button>
                <button onClick={() => p.onMove(s.id, 1)} disabled={i === p.sources.length - 1} title="Sposta giù">↓</button>
                {s.kind !== "online" && <button onClick={() => p.onFit(s.id)} title="Vai all'area">⌖</button>}
                <button onClick={() => p.onRemove(s.id)} title="Rimuovi">✕</button>
              </div>
              <div className="row">
                <input type="range" min={0} max={1} step={0.05} value={s.opacity}
                  onChange={(e) => p.onPatch(s.id, { opacity: Number(e.target.value) })} />
                {st === "loading" && <span className="muted">apertura…</span>}
                {typeof st === "object" && <span className="err" title={st.error}>errore: {st.error}</span>}
              </div>
            </li>
          );
        })}
        {p.sources.length === 0 && <li className="muted">Nessuna mappa. Aggiungine una qui sotto.</li>}
      </ul>

      {p.message && <div className="err">{p.message}</div>}

      <div className="btnrow">
        {PRESETS.map((pr) => (
          <button key={pr.name} disabled={full || p.sources.some((s) => s.name === pr.name)}
            onClick={() => p.onAddOnline(pr.name, pr.urlTemplate, pr.attribution, pr.maxZoom)}>+ {pr.name}</button>
        ))}
        <button disabled={full} onClick={() => setShowCustom((v) => !v)}>+ URL personalizzato</button>
      </div>
      {full && <div className="hint">Limite online raggiunto: rimuovi una sorgente online per aggiungerne un'altra.</div>}

      {showCustom && !full && (
        <div className="form">
          <input placeholder="Nome" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
          <input placeholder="https://server/{z}/{x}/{y}.png" value={custom.url} onChange={(e) => setCustom({ ...custom, url: e.target.value })} />
          <input placeholder="Attribuzione (obbligatoria per molti servizi)" value={custom.attr} onChange={(e) => setCustom({ ...custom, attr: e.target.value })} />
          <label>Zoom max <input type="number" min={1} max={22} value={custom.maxZoom} onChange={(e) => setCustom({ ...custom, maxZoom: Number(e.target.value) })} /></label>
          <button onClick={() => { p.onAddOnline(custom.name || "Online", custom.url.trim(), custom.attr, custom.maxZoom); setShowCustom(false); }}>Aggiungi</button>
        </div>
      )}

      <div className="btnrow">
        <button disabled={!isTauri} onClick={() => p.onAddOffline("mbtiles")}>+ MBTiles…</button>
        <button disabled={!isTauri} onClick={() => p.onAddOffline("geotiff")}>+ GeoTIFF…</button>
      </div>
      {!isTauri && <div className="hint">I file offline sono disponibili solo nell'applicazione installata.</div>}

      </>)}
      {p.section === "terrain" && (<>
      <h3>Terreno 3D</h3>
      <div className="row">
        <label><input type="checkbox" checked={p.terrain.view3d} disabled={p.terrain.mode === "off"}
          onChange={(e) => p.onTerrain({ view3d: e.target.checked })} /> Vista 3D</label>
        <select value={p.terrain.mode} onChange={(e) => p.onTerrain({ mode: e.target.value as TerrainMode })} title="Origine delle quote">
          <option value="off">Nessun terreno</option>
          <option value="online">Online (AWS)</option>
          <option value="hgt" disabled={!p.hgtInfo}>Solo file HGT locali</option>
          <option value="both" disabled={!p.hgtInfo}>HGT locali + online dove mancano</option>
        </select>
      </div>
      <div className="row">
        <span className="muted">Esagerazione</span>
        <input type="range" min={1} max={3} step={0.1} value={p.terrain.exag} onChange={(e) => p.onTerrain({ exag: Number(e.target.value) })} />
        <span>×{p.terrain.exag.toFixed(1)}</span>
      </div>
      <div className="btnrow">
        <button disabled={!isTauri} onClick={p.onPickHgt}>Cartella HGT…</button>
        {p.hgtInfo && <button onClick={p.onClearHgt}>Scollega</button>}
      </div>
      {p.hgtInfo && <div className="hint">HGT: {p.hgtInfo.files} file, copertura {p.hgtInfo.bounds[1]}…{p.hgtInfo.bounds[3]}°N, {p.hgtInfo.bounds[0]}…{p.hgtInfo.bounds[2]}°E ({p.hgtInfo.sizes.map((n) => (n === 3601 ? "1″" : "3″")).join("/")}).</div>}
      {p.terrMsg && <div className="err">{p.terrMsg}</div>}
      <div className="hint">Il DEM online non conta nel limite delle {MAX_ONLINE_SOURCES} sorgenti mappa. Tasto destro + trascina sulla mappa per inclinare e ruotare.</div>
      </>)}
    </div>
  );
}
