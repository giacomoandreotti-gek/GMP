import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Flight, FuelUnit, Mission, Threat, Waypoint, Zone } from "./core/types";
import { computeFuelPlan } from "./core/fuel";
import { cloneFlight, newFlight, newMission, newThreat, newWaypoint, newZone, parseMission, serializeMission } from "./core/mission";
import { flightTimes } from "./core/timing";
import { formatCoord, type CoordFormat } from "./core/coords";
import { getAircraft } from "./core/aircraft";
import { MapView, type FlightView, type Tool } from "./map/MapView";
import {
  addSource, loadSources, newSourceId, removeSource, moveSource, saveSources, updateSource, type MapSource,
} from "./map/sources";
import { attachGeoTiff, attachMbtiles, detach } from "./map/protocols";
import { SourcesPanel, type SourceStatus } from "./ui/SourcesPanel";
import { WaypointTable, bullseyeText } from "./ui/WaypointTable";
import { FuelPanel } from "./ui/FuelPanel";
import { MissionPanel } from "./ui/MissionPanel";
import { FlightPanel } from "./ui/FlightPanel";
import { TimingPanel } from "./ui/TimingPanel";
import { ThreatsZonesPanel } from "./ui/ThreatsZonesPanel";
import { isTauri, loadMissionFile, pickFile, saveMissionFile } from "./platform";

const MISSION_KEY = "gmp.mission.v1"; // contiene anche i file v2: parseMission legge entrambe le versioni
const PREFS_KEY = "gmp.prefs.v1";

function initialMission(): Mission {
  try {
    const raw = localStorage.getItem(MISSION_KEY);
    if (raw) return parseMission(raw);
  } catch { /* parte da zero */ }
  return newMission();
}
function initialPrefs(): { unit: FuelUnit; coordFormat: CoordFormat } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return {
      unit: p.unit === "kg" ? "kg" : "lb",
      coordFormat: ["dec", "dms", "ddm", "mgrs"].includes(p.coordFormat) ? p.coordFormat : "ddm",
    };
  } catch { return { unit: "lb", coordFormat: "ddm" }; }
}

const TOOL_HINT: Record<Tool, string> = {
  none: "",
  wp: "Clic sulla mappa per aggiungere un waypoint al volo attivo. Esc per uscire.",
  threat: "Clic sulla mappa per posizionare una minaccia. Esc per uscire.",
  zone: "Clic per ogni vertice della zona; Invio o «Chiudi zona» per terminare, Esc per annullare.",
  measure: "Clic su due punti per misurare rotta e distanza; un terzo clic ricomincia. Esc per uscire.",
  bullseye: "Clic sulla mappa per posizionare il bullseye.",
};

export default function App() {
  const [mission, setMission] = useState<Mission>(initialMission);
  const [prefs, setPrefs] = useState(initialPrefs);
  const { unit, coordFormat } = prefs;
  const [activeId, setActiveId] = useState<string>(() => mission.flights[0].id);
  const [sources, setSources] = useState<MapSource[]>(loadSources);
  const [status, setStatus] = useState<Record<string, SourceStatus>>({});
  const [srcMsg, setSrcMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("none");
  const [zoneDraft, setZoneDraft] = useState<[number, number][]>([]);
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const [tab, setTab] = useState<"wp" | "fuel" | "time" | "thz">("wp");
  const [fit, setFit] = useState<{ bounds: [number, number, number, number]; nonce: number } | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);

  const active: Flight = mission.flights.find((f) => f.id === activeId) ?? mission.flights[0];

  const views: FlightView[] = useMemo(
    () => mission.flights.map((f) => ({ flight: f, plan: computeFuelPlan(f, mission.wind) })),
    [mission.flights, mission.wind]);
  const timed = useMemo(() => views.map((v) => ({ ...v, times: flightTimes(v.flight, v.plan) })), [views]);
  const activeView = views.find((v) => v.flight.id === active.id)!;

  useEffect(() => { try { localStorage.setItem(MISSION_KEY, serializeMission(mission)); } catch { /* ignora */ } }, [mission]);
  useEffect(() => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignora */ } }, [prefs]);
  useEffect(() => saveSources(sources), [sources]);

  const patchMission = useCallback((p: Partial<Mission>) => setMission((m) => ({ ...m, ...p })), []);
  const patchFlight = useCallback((id: string, p: Partial<Flight>) =>
    setMission((m) => ({ ...m, flights: m.flights.map((f) => (f.id === id ? { ...f, ...p } : f)) })), []);
  const fitTo = useCallback((b: [number, number, number, number]) => setFit({ bounds: b, nonce: Date.now() }), []);

  // ---- Voli ----
  const onFlightChange = (p: Partial<Flight>) => {
    if (p.aircraftId && p.aircraftId !== active.aircraftId) {
      const ac = getAircraft(p.aircraftId);
      p = { ...p, startFuelLb: ac.internalFuelLb, startupTaxiLb: ac.defaultStartupTaxiLb, takeoffLb: ac.defaultTakeoffLb };
    }
    patchFlight(active.id, p);
  };
  const addFlight = () => {
    const f = newFlight(mission.flights.length, active.aircraftId);
    setMission((m) => ({ ...m, flights: [...m.flights, f] })); setActiveId(f.id); setSelectedId(null);
  };
  const duplicateFlight = () => {
    const f = cloneFlight(active, mission.flights.length);
    setMission((m) => ({ ...m, flights: [...m.flights, f] })); setActiveId(f.id); setSelectedId(null);
  };
  const removeFlight = () => {
    if (mission.flights.length <= 1) return;
    if (!confirm(`Eliminare il volo ${active.callsign}?`)) return;
    const rest = mission.flights.filter((f) => f.id !== active.id);
    setMission((m) => ({ ...m, flights: rest })); setActiveId(rest[0].id); setSelectedId(null);
  };

  // ---- Waypoint (volo attivo) ----
  const setWps = useCallback((fn: (w: Waypoint[]) => Waypoint[]) =>
    setMission((m) => ({ ...m, flights: m.flights.map((f) => (f.id === active.id ? { ...f, waypoints: fn(f.waypoints) } : f)) })), [active.id]);
  const changeWp = useCallback((id: string, p: Partial<Waypoint>) => setWps((w) => w.map((x) => (x.id === id ? { ...x, ...p } : x))), [setWps]);
  const reorderWp = (id: string, d: -1 | 1) => setWps((w) => {
    const i = w.findIndex((x) => x.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= w.length) return w;
    const o = [...w]; [o[i], o[j]] = [o[j], o[i]]; return o;
  });
  const removeWp = useCallback((id: string) => {
    setMission((m) => ({ ...m, flights: m.flights.map((f) => f.id !== active.id ? f : {
      ...f, waypoints: f.waypoints.filter((x) => x.id !== id),
      totWaypointId: f.totWaypointId === id ? null : f.totWaypointId,
      timingMode: f.totWaypointId === id ? "takeoff" : f.timingMode } as Flight) }));
    setSelectedId((s) => (s === id ? null : s));
  }, [active.id]);

  // ---- Minacce / zone / bullseye ----
  const changeThreat = (id: string, p: Partial<Threat>) => setMission((m) => ({ ...m, threats: m.threats.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
  const changeZone = (id: string, p: Partial<Zone>) => setMission((m) => ({ ...m, zones: m.zones.map((z) => (z.id === id ? { ...z, ...p } : z)) }));
  const finishZone = useCallback(() => {
    if (zoneDraft.length < 3) return;
    setMission((m) => ({ ...m, zones: [...m.zones, newZone(zoneDraft, m.zones.length + 1)] }));
    setZoneDraft([]); setTool("none"); setTab("thz");
  }, [zoneDraft]);

  const chooseTool = (t: Tool) => { setTool((cur) => (cur === t ? "none" : t)); setZoneDraft([]); setMeasure([]); };

  const onMapClick = (lat: number, lon: number) => {
    switch (tool) {
      case "wp": {
        const wp = newWaypoint(lat, lon, active.waypoints.length, active.waypoints.at(-1));
        setWps((w) => [...w, wp]); setSelectedId(wp.id); break;
      }
      case "threat": setMission((m) => ({ ...m, threats: [...m.threats, newThreat(lat, lon, m.threats.length + 1)] })); setTab("thz"); break;
      case "zone": setZoneDraft((d) => [...d, [lat, lon]]); break;
      case "measure": setMeasure((m) => (m.length >= 2 ? [[lat, lon]] : [...m, [lat, lon]])); break;
      case "bullseye": patchMission({ bullseye: { name: "BULLSEYE", lat, lon } }); setTool("none"); break;
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "Escape") { setTool("none"); setZoneDraft([]); setMeasure([]); }
      if (e.key === "Enter" && tool === "zone") finishZone();
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) removeWp(selectedId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, removeWp, tool, finishZone]);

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
      if (s.kind !== "online" && !attached.current.has(s.id)) { attached.current.add(s.id); void attachOffline(s, false); }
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
      const path = await pickFile(kind === "mbtiles" ? "MBTiles" : "GeoTIFF", kind === "mbtiles" ? ["mbtiles"] : ["tif", "tiff", "gtiff"]);
      if (!path) return;
      const s: MapSource = { id: newSourceId(), kind, name: path.split(/[\\/]/).pop() ?? path, path, enabled: true, opacity: 1 };
      attached.current.add(s.id);
      setSources((l) => [s, ...l]); setSrcMsg(null);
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
  const fitAll = useCallback((m: Mission) => {
    const pts: [number, number][] = [...m.flights.flatMap((f) => f.waypoints.map((w) => [w.lat, w.lon] as [number, number])),
      ...m.threats.map((t) => [t.lat, t.lon] as [number, number]), ...m.zones.flatMap((z) => z.points)];
    if (!pts.length) return;
    fitTo([Math.min(...pts.map((p) => p[1])), Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0]))]);
  }, [fitTo]);
  const applyMissionText = (text: string) => {
    try {
      const m = parseMission(text);
      setMission(m); setActiveId(m.flights[0].id); setSelectedId(null); setFileMsg(null); fitAll(m);
    } catch (e) { setFileMsg(`Impossibile aprire il file: ${(e as Error).message}`); }
  };
  const openMission = async () => {
    if (isTauri) { const f = await loadMissionFile(); if (f) applyMissionText(f.text); } else fileInput.current?.click();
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

  const curLabel = cursor
    ? `${formatCoord(cursor[0], cursor[1], coordFormat)}${mission.bullseye ? `   ${mission.bullseye.name} ${bullseyeText(mission.bullseye, cursor[0], cursor[1], mission.magVarDeg)}` : ""}`
    : "—";
  const warnCount = views.reduce((n, v) => n + v.plan.warnings.length, 0);

  return (
    <div className="app">
      <header>
        <b className="logo" title="Gek Mission Planner">GMP</b>
        <button onClick={() => { if (confirm("Scartare la missione corrente?")) { const m = newMission(); setMission(m); setActiveId(m.flights[0].id); setSelectedId(null); } }}>Nuova</button>
        <button onClick={openMission}>Apri…</button>
        <button onClick={saveMission}>Salva…</button>
        <span className="sep" />
        <button className={tool === "wp" ? "active" : ""} onClick={() => chooseTool("wp")}>＋ Waypoint</button>
        <button className={tool === "threat" ? "active" : ""} onClick={() => chooseTool("threat")}>＋ Minaccia</button>
        <button className={tool === "zone" ? "active" : ""} onClick={() => chooseTool("zone")}>＋ Zona</button>
        <button className={tool === "measure" ? "active" : ""} onClick={() => chooseTool("measure")}>Misura</button>
        <span className="sep" />
        <button onClick={() => fitAll(mission)}>Inquadra tutto</button>
        <button onClick={() => { if (confirm(`Cancellare i waypoint di ${active.callsign}?`)) { setWps(() => []); patchFlight(active.id, { totWaypointId: null, timingMode: "takeoff" }); setSelectedId(null); } }}
          disabled={!active.waypoints.length}>Svuota volo</button>
        <span className="grow" />
        <label className="unit">Unità <select value={unit} onChange={(e) => setPrefs((p) => ({ ...p, unit: e.target.value as FuelUnit }))}><option value="lb">lb</option><option value="kg">kg</option></select></label>
      </header>
      {(tool !== "none" || fileMsg) && (
        <div className={`banner ${fileMsg ? "err" : "toolhint"}`}>
          {fileMsg ?? TOOL_HINT[tool]}
          {tool === "zone" && zoneDraft.length >= 3 && <button onClick={finishZone}>Chiudi zona ({zoneDraft.length} vertici)</button>}
          {tool === "zone" && zoneDraft.length > 0 && <button onClick={() => setZoneDraft([])}>Annulla</button>}
        </div>
      )}
      <input ref={fileInput} type="file" accept=".gmp,.json" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) applyMissionText(await f.text()); e.target.value = ""; }} />

      <aside>
        <FlightPanel flights={mission.flights} activeId={active.id} unit={unit} onSelect={(id) => { setActiveId(id); setSelectedId(null); }}
          onAdd={addFlight} onDuplicate={duplicateFlight} onRemove={removeFlight} onChange={onFlightChange} />
        <MissionPanel mission={mission} coordFormat={coordFormat} onFormat={(f) => setPrefs((p) => ({ ...p, coordFormat: f }))}
          onChange={patchMission} onPlaceBullseye={() => chooseTool("bullseye")} />
        <SourcesPanel sources={sources} status={status} message={srcMsg}
          onAddOnline={onAddOnline} onAddOffline={onAddOffline} onRemove={onRemoveSource}
          onMove={(id, d) => setSources((l) => moveSource(l, id, d))}
          onPatch={(id, p) => setSources((l) => updateSource(l, id, p))} onFit={onFitSource} />
      </aside>

      <main>
        <MapView sources={readySources} flights={views} activeId={active.id} threats={mission.threats} zones={mission.zones}
          bullseye={mission.bullseye} unit={unit} magVarDeg={mission.magVarDeg} selectedId={selectedId} tool={tool}
          zoneDraft={zoneDraft} measure={measure} fitBounds={fit} onClick={onMapClick}
          onMoveWp={(id, la, lo) => changeWp(id, { lat: la, lon: lo })} onMoveThreat={(id, la, lo) => changeThreat(id, { lat: la, lon: lo })}
          onMoveBullseye={(la, lo) => setMission((m) => (m.bullseye ? { ...m, bullseye: { ...m.bullseye, lat: la, lon: lo } } : m))}
          onSelectWp={setSelectedId} onCursor={(la, lo) => setCursor([la, lo])} />
        <div className="cursor">{curLabel}</div>
      </main>

      <section className="bottom">
        <div className="tabs">
          <button className={tab === "wp" ? "active" : ""} onClick={() => setTab("wp")}>Waypoint ({active.waypoints.length})</button>
          <button className={tab === "fuel" ? "active" : ""} onClick={() => setTab("fuel")}>Carburante</button>
          <button className={tab === "time" ? "active" : ""} onClick={() => setTab("time")}>Tempi</button>
          <button className={tab === "thz" ? "active" : ""} onClick={() => setTab("thz")}>Minacce e zone ({mission.threats.length + mission.zones.length})</button>
          {warnCount > 0 && <span className="badge warn" title="Avvisi sul carburante">⚠ {warnCount}</span>}
          <span className="grow" />
          <span className="tabinfo"><span className="swatch" style={{ background: active.color }} />{active.callsign}</span>
        </div>
        <div className="tabbody">
          {tab === "wp" && <WaypointTable waypoints={active.waypoints} selectedId={selectedId} coordFormat={coordFormat} bullseye={mission.bullseye}
            magVarDeg={mission.magVarDeg} onSelect={setSelectedId} onChange={changeWp} onMove={reorderWp} onRemove={removeWp} />}
          {tab === "fuel" && <FuelPanel waypoints={active.waypoints} plan={activeView.plan} unit={unit} magVarDeg={mission.magVarDeg} />}
          {tab === "time" && <TimingPanel rows={timed} activeId={active.id} />}
          {tab === "thz" && <ThreatsZonesPanel threats={mission.threats} zones={mission.zones} coordFormat={coordFormat} bullseye={mission.bullseye}
            magVarDeg={mission.magVarDeg} onThreat={changeThreat}
            onThreatRemove={(id) => setMission((m) => ({ ...m, threats: m.threats.filter((t) => t.id !== id) }))}
            onZone={changeZone} onZoneRemove={(id) => setMission((m) => ({ ...m, zones: m.zones.filter((z) => z.id !== id) }))} />}
        </div>
      </section>
    </div>
  );
}
