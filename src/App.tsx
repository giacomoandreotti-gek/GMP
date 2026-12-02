import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FuelUnit, Mission, Waypoint } from "./core/types";
import { computeFuelPlan } from "./core/fuel";
import { newMission, newWaypoint, parseMission, serializeMission } from "./core/mission";
import { MapView } from "./map/MapView";
import {
  addSource, loadSources, newSourceId, removeSource, moveSource, saveSources, updateSource, type MapSource,
} from "./map/sources";
import { attachGeoTiff, attachMbtiles, detach } from "./map/protocols";
import { SourcesPanel, type SourceStatus } from "./ui/SourcesPanel";
import { WaypointTable } from "./ui/WaypointTable";
import { FuelPanel } from "./ui/FuelPanel";
import { MissionPanel } from "./ui/MissionPanel";
import { fmtLatLon } from "./ui/format";
import { isTauri, loadMissionFile, pickFile, saveMissionFile } from "./platform";

const MISSION_KEY = "gmp.mission.v1";

function initialMission(): Mission {
  try {
    const raw = localStorage.getItem(MISSION_KEY);
    if (raw) return parseMission(raw);
  } catch { /* parte da zero */ }
  return newMission();
}

export default function App() {
  const [mission, setMission] = useState<Mission>(initialMission);
  const [unit, setUnit] = useState<FuelUnit>("lb");
  const [sources, setSources] = useState<MapSource[]>(loadSources);
  const [status, setStatus] = useState<Record<string, SourceStatus>>({});
  const [srcMsg, setSrcMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [tab, setTab] = useState<"wp" | "fuel">("wp");
  const [fit, setFit] = useState<{ bounds: [number, number, number, number]; nonce: number } | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);

  const plan = useMemo(() => computeFuelPlan(mission), [mission]);

  // Salvataggio automatico
  useEffect(() => { try { localStorage.setItem(MISSION_KEY, serializeMission(mission)); } catch { /* ignora */ } }, [mission]);
  useEffect(() => saveSources(sources), [sources]);

  const patchMission = useCallback((p: Partial<Mission>) => setMission((m) => ({ ...m, ...p })), []);
  const fitTo = useCallback((b: [number, number, number, number]) => setFit({ bounds: b, nonce: Date.now() }), []);

  // ---- Waypoint ----
  const addWp = useCallback((lat: number, lon: number) => {
    setMission((m) => {
      const wp = newWaypoint(lat, lon, m.waypoints.length, m.waypoints.at(-1));
      setSelectedId(wp.id);
      return { ...m, waypoints: [...m.waypoints, wp] };
    });
  }, []);
  const changeWp = useCallback((id: string, p: Partial<Waypoint>) =>
    setMission((m) => ({ ...m, waypoints: m.waypoints.map((w) => (w.id === id ? { ...w, ...p } : w)) })), []);
  const moveWp = useCallback((id: string, lat: number, lon: number) => changeWp(id, { lat, lon }), [changeWp]);
  const reorderWp = useCallback((id: string, d: -1 | 1) => setMission((m) => {
    const i = m.waypoints.findIndex((w) => w.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= m.waypoints.length) return m;
    const w = [...m.waypoints]; [w[i], w[j]] = [w[j], w[i]];
    return { ...m, waypoints: w };
  }), []);
  const removeWp = useCallback((id: string) => {
    setMission((m) => ({ ...m, waypoints: m.waypoints.filter((w) => w.id !== id) }));
    setSelectedId((s) => (s === id ? null : s));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "Escape") setAddMode(false);
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) removeWp(selectedId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, removeWp]);

  // ---- Sorgenti mappa ----
  const attached = useRef(new Set<string>());
  const attachOffline = useCallback(async (s: MapSource, fitAfter: boolean) => {
    if (s.kind === "online") return;
    setStatus((st) => ({ ...st, [s.id]: "loading" }));
    try {
      let bounds = s.boundsLonLat, minZoom = s.minZoom, maxZoom = s.maxZoom;
      if (s.kind === "mbtiles") {
        const info = await attachMbtiles(s.id, s.path);
        bounds = info.bounds ?? undefined; minZoom = info.min_zoom; maxZoom = info.max_zoom;
      } else {
        bounds = (await attachGeoTiff(s.id, s.path)).boundsLonLat; maxZoom = 19;
      }
      setSources((l) => updateSource(l, s.id, { boundsLonLat: bounds, minZoom, maxZoom } as Partial<MapSource>));
      setStatus((st) => ({ ...st, [s.id]: "ready" }));
      if (fitAfter && bounds) fitTo(bounds);
    } catch (e) {
      attached.current.delete(s.id);
      setStatus((st) => ({ ...st, [s.id]: { error: String((e as Error)?.message ?? e) } }));
    }
  }, [fitTo]);

  useEffect(() => {
    if (!isTauri) return;
    for (const s of sources) {
      if (s.kind !== "online" && !attached.current.has(s.id)) {
        attached.current.add(s.id);
        void attachOffline(s, false);
      }
    }
  }, [sources, attachOffline]);

  const onAddOnline = (name: string, url: string, attribution: string, maxZoom: number) => {
    try {
      setSources((l) => addSource(l, { id: newSourceId(), kind: "online", name, urlTemplate: url, attribution, maxZoom, enabled: true, opacity: 1 }));
      setSrcMsg(null);
    } catch (e) { setSrcMsg((e as Error).message); }
  };
  const onAddOffline = async (kind: "mbtiles" | "geotiff") => {
    try {
      const path = await pickFile(kind === "mbtiles" ? "MBTiles" : "GeoTIFF",
        kind === "mbtiles" ? ["mbtiles"] : ["tif", "tiff", "gtiff"]);
      if (!path) return;
      const s: MapSource = { id: newSourceId(), kind, name: path.split(/[\\/]/).pop() ?? path, path, enabled: true, opacity: 1 };
      attached.current.add(s.id);
      setSources((l) => [s, ...l]);
      setSrcMsg(null);
      void attachOffline(s, true);
    } catch (e) { setSrcMsg(String((e as Error)?.message ?? e)); }
  };
  const onRemoveSource = (id: string) => {
    const s = sources.find((x) => x.id === id);
    if (s && s.kind !== "online") void detach(id, s.kind);
    attached.current.delete(id);
    setSources((l) => removeSource(l, id));
    setStatus((st) => { const { [id]: _drop, ...rest } = st; return rest; });
  };
  const onFitSource = (id: string) => {
    const s = sources.find((x) => x.id === id);
    if (s && s.kind !== "online" && s.boundsLonLat) fitTo(s.boundsLonLat);
  };
  const readySources = sources.filter((s) => s.kind === "online" || status[s.id] === "ready");

  // ---- File missione ----
  const fileInput = useRef<HTMLInputElement>(null);
  const applyMissionText = (text: string) => {
    try {
      const m = parseMission(text);
      setMission(m); setSelectedId(null); setFileMsg(null);
      if (m.waypoints.length) {
        const lats = m.waypoints.map((w) => w.lat), lons = m.waypoints.map((w) => w.lon);
        fitTo([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]);
      }
    } catch (e) { setFileMsg(`Impossibile aprire il file: ${(e as Error).message}`); }
  };
  const openMission = async () => {
    if (isTauri) { const f = await loadMissionFile(); if (f) applyMissionText(f.text); }
    else fileInput.current?.click();
  };
  const saveMission = async () => {
    const name = `${mission.name.replace(/[^\w\- ]+/g, "_") || "missione"}.gmp`;
    const text = serializeMission(mission);
    if (isTauri) { try { await saveMissionFile(name, text); } catch (e) { setFileMsg(String(e)); } }
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = name; a.click(); URL.revokeObjectURL(a.href);
    }
  };
  const fitRoute = () => {
    const w = mission.waypoints;
    if (!w.length) return;
    const lats = w.map((x) => x.lat), lons = w.map((x) => x.lon);
    fitTo([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]);
  };

  return (
    <div className="app">
      <header>
        <b className="logo" title="Gek Mission Planner">GMP</b>
        <button onClick={() => { if (!mission.waypoints.length || confirm("Scartare la missione corrente?")) { setMission(newMission()); setSelectedId(null); } }}>Nuova</button>
        <button onClick={openMission}>Apri…</button>
        <button onClick={saveMission}>Salva…</button>
        <span className="sep" />
        <button className={addMode ? "active" : ""} onClick={() => setAddMode((v) => !v)}>＋ Waypoint{addMode ? " (clic sulla mappa, Esc per uscire)" : ""}</button>
        <button onClick={fitRoute} disabled={!mission.waypoints.length}>Inquadra rotta</button>
        <button onClick={() => { if (confirm("Cancellare tutti i waypoint?")) { patchMission({ waypoints: [] }); setSelectedId(null); } }} disabled={!mission.waypoints.length}>Svuota</button>
        <span className="grow" />
        <label className="unit">Unità <select value={unit} onChange={(e) => setUnit(e.target.value as FuelUnit)}><option value="lb">lb</option><option value="kg">kg</option></select></label>
      </header>
      {fileMsg && <div className="err banner">{fileMsg}</div>}
      <input ref={fileInput} type="file" accept=".gmp,.json" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) applyMissionText(await f.text()); e.target.value = ""; }} />

      <aside>
        <MissionPanel mission={mission} unit={unit} onChange={patchMission} />
        <SourcesPanel sources={sources} status={status} message={srcMsg}
          onAddOnline={onAddOnline} onAddOffline={onAddOffline} onRemove={onRemoveSource}
          onMove={(id, d) => setSources((l) => moveSource(l, id, d))}
          onPatch={(id, p) => setSources((l) => updateSource(l, id, p))} onFit={onFitSource} />
      </aside>

      <main>
        <MapView sources={readySources} mission={mission} plan={plan} unit={unit} selectedId={selectedId}
          addMode={addMode} fitBounds={fit} onAdd={addWp} onMove={moveWp} onSelect={setSelectedId}
          onCursor={(la, lo) => setCursor([la, lo])} />
        <div className="cursor">{cursor ? fmtLatLon(cursor[0], cursor[1]) : "—"}</div>
      </main>

      <section className="bottom">
        <div className="tabs">
          <button className={tab === "wp" ? "active" : ""} onClick={() => setTab("wp")}>Waypoint ({mission.waypoints.length})</button>
          <button className={tab === "fuel" ? "active" : ""} onClick={() => setTab("fuel")}>Carburante e tempi</button>
          {plan.warnings.length > 0 && <span className="badge warn">⚠ {plan.warnings.length}</span>}
        </div>
        <div className="tabbody">
          {tab === "wp"
            ? <WaypointTable waypoints={mission.waypoints} selectedId={selectedId} onSelect={setSelectedId}
                onChange={changeWp} onMove={reorderWp} onRemove={removeWp} />
            : <FuelPanel mission={mission} plan={plan} unit={unit} />}
        </div>
      </section>
    </div>
  );
}
