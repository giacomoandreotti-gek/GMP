import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DrawKind, Drawing, Holding, Flight, FuelUnit, MapPoint, Mission, PointKind, Threat, ThreatKind, ZoneKind, Waypoint, Zone } from "./core/types";
import { POINT_KINDS, THREAT_KINDS, ZONE_KINDS } from "./core/types";
import { computeFuelPlan } from "./core/fuel";
import { withMslAltitudes } from "./core/altref";
import { cloneFlight, newFlight, newMission, newPoint, newThreat, newWaypoint, newZone, parseMission, serializeMission } from "./core/mission";
import { flightTimes } from "./core/timing";
import { formatCoord, type CoordFormat } from "./core/coords";
import { aircraftOrDefault, aircraftIssues, reloadAircraft } from "./core/aircraft";
import { MapView, type FlightView, type Tool } from "./map/MapView";
import {
  addSource, loadSources, newSourceId, removeSource, moveSource, saveSources, updateSource, type MapSource,
} from "./map/sources";
import { attachGeoTiff, attachMbtiles, detach } from "./map/protocols";
import { DEFAULT_TERRAIN, effectiveMode, type TerrainMode, type TerrainPrefs } from "./map/terrain";
import { hgtClose, hgtOpenDir, pickFolder, type HgtInfo } from "./platform";
import { ImportMizDialog } from "./ui/ImportMizDialog";
import { WeatherPanel } from "./ui/WeatherPanel";
import { importFromMiz, readMiz, type ImportOptions, type MizFile } from "./dcs/miz";
import { readFileBytes } from "./platform";
import { AeroPanel } from "./ui/AeroPanel";
import { DrawPanel, type DrawStyle } from "./ui/DrawPanel";
import { PointDbPanel, type DbSel } from "./ui/PointDbPanel";
import { deleteLayer, layerGeoJson, listLayers, saveLayer, type PointLayer } from "./pointdb/store";
import { navIcon } from "./aero/icons";
import { DemSampler, bboxAround } from "./los/dem";
import { computeLos, NM, type LosModel } from "./los/los";
import { domeCellFeatures, domeRingFeatures, losAreaFeature, losKey, rozFeature, zoneCentroid } from "./los/volumes";
import { airportsGeoJson, navaidsGeoJson, type AeroDb, type Airport } from "./aero/db";
import { downloadOurAirports, loadCached, loadFromFolder } from "./aero/load";
import { ExportMenu } from "./ui/ExportMenu";
import { runExport, type ExportKind } from "./exporter";
import { DOCK_ITEMS, Dock, Flyout, LeftDock, type DockId } from "./ui/Dock";
import { SourcesPanel, type SourceStatus } from "./ui/SourcesPanel";
import { WaypointTable, bullseyeText } from "./ui/WaypointTable";
import { FuelPanel } from "./ui/FuelPanel";
import { BullseyePanel, MissionPanel, WindPanel } from "./ui/MissionPanel";
import { FlightPanel } from "./ui/FlightPanel";
import { TimingPanel } from "./ui/TimingPanel";
import { AircraftEditor } from "./ui/AircraftEditor";
import { HoldingPanel } from "./ui/HoldingPanel";
import { holdingPath, inboundCourse, newHolding, resolveHolding } from "./holding/holding";
import { ProfilePanel } from "./ui/ProfilePanel";
import { RehearsalPanel, RehearsalBar, type RehState } from "./ui/RehearsalPanel";
import { buildTrack, firstTakeoff, rehearsalFeatures, trackRange } from "./rehearsal/rehearsal";
import { WaypointInspector } from "./ui/WaypointInspector";
import { PopupWindow } from "./ui/PopupWindow";
import { MapMenu, ContextMenu, type CtxInfo } from "./ui/ContextMenu";
import type { SortMode } from "./ui/KindFilter";
import { PointsPanel } from "./ui/PointsPanel";
import { ThreatsZonesPanel } from "./ui/ThreatsZonesPanel";
import { aircraftDirs, aircraftReadDir, openFolder, isTauri, loadMissionFile, pickFile, saveMissionFile } from "./platform";

const MISSION_KEY = "gmp.mission.v1"; // contiene anche i file v2: parseMission legge entrambe le versioni
const PREFS_KEY = "gmp.prefs.v1";

function initialMission(): Mission {
  try {
    const raw = localStorage.getItem(MISSION_KEY);
    if (raw) return parseMission(raw);
  } catch { /* parte da zero */ }
  return newMission();
}
interface Prefs { unit: FuelUnit; coordFormat: CoordFormat; lockAll: boolean; asideW: number; asideOpen: boolean; bottomH: number; bottomMin: boolean; terrain: TerrainPrefs; hidden: HiddenKinds; sort: Record<"points" | "threats" | "zones", SortMode> }
type HiddenKinds = Record<"points" | "threats" | "zones", string[]>;
const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
const sortOf = (v: unknown): SortMode => (v === "name" || v === "kind" ? v : "order");
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function initialPrefs(): Prefs {
  const d: Prefs = { unit: "lb", coordFormat: "ddm", lockAll: false, asideW: 340, asideOpen: true, bottomH: 280, bottomMin: false, terrain: DEFAULT_TERRAIN, hidden: { points: [], threats: [], zones: [] }, sort: { points: "order", threats: "order", zones: "order" } };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return {
      unit: p.unit === "kg" ? "kg" : "lb",
      coordFormat: ["dec", "dms", "ddm", "mgrs"].includes(p.coordFormat) ? p.coordFormat : "ddm",
      lockAll: p.lockAll === true,
      asideOpen: p.asideOpen !== false,
      bottomMin: p.bottomMin === true,
      asideW: typeof p.asideW === "number" ? clamp(p.asideW, 240, 1000) : d.asideW,
      bottomH: typeof p.bottomH === "number" ? clamp(p.bottomH, 110, 700) : d.bottomH,
      hidden: { points: strArr(p.hidden?.points), threats: strArr(p.hidden?.threats), zones: strArr(p.hidden?.zones) },
      sort: { points: sortOf(p.sort?.points), threats: sortOf(p.sort?.threats), zones: sortOf(p.sort?.zones) },
      terrain: {
        mode: ["off", "online", "hgt", "both"].includes(p.terrain?.mode) ? p.terrain.mode : "off",
        hgtDir: typeof p.terrain?.hgtDir === "string" ? p.terrain.hgtDir : null,
        exag: typeof p.terrain?.exag === "number" ? clamp(p.terrain.exag, 1, 3) : DEFAULT_TERRAIN.exag,
        view3d: p.terrain?.view3d === true,
      },
    };
  } catch { return d; }
}

const TOOL_HINT: Record<Tool, string> = {
  none: "",
  holding: "Holding: clic sulla mappa per posizionare il fix (Esc per annullare).",
  wp: "Clic sulla mappa per aggiungere un waypoint al volo attivo. Esc per uscire.",
  threat: "Clic sulla mappa per posizionare una minaccia. Esc per uscire.",
  point: "Clic sulla mappa per aggiungere un punto della categoria scelta. Esc per uscire.",
  zone: "Clic per ogni vertice; Invio o «Chiudi zona» per un poligono, «Termina come linea» per una linea aperta (es. FLOT). Esc per annullare.",
  draw: "Disegno: clic sulla mappa secondo lo strumento scelto (freccia/cerchio/rettangolo: due clic; linea: più clic e Invio). Esc per uscire.",
  measure: "Clic su due punti per misurare rotta e distanza; un terzo clic ricomincia. Esc per uscire.",
  bullseye: "Clic sulla mappa per posizionare il bullseye.",
};

export default function App() {
  const [mission, setMission] = useState<Mission>(initialMission);
  const [prefs, setPrefs] = useState(initialPrefs);
  const { unit, coordFormat, lockAll } = prefs;
  const [activeId, setActiveId] = useState<string>(() => mission.flights[0].id);
  const [sources, setSources] = useState<MapSource[]>(loadSources);
  const [status, setStatus] = useState<Record<string, SourceStatus>>({});
  const [srcMsg, setSrcMsg] = useState<string | null>(null);
  const [hgtInfo, setHgtInfo] = useState<HgtInfo | null>(null);
  const [terrMsg, setTerrMsg] = useState<string | null>(null);
  const terrain = prefs.terrain;
  const patchTerrain = (t: Partial<TerrainPrefs>) => setPrefs((p) => ({ ...p, terrain: { ...p.terrain, ...t } }));
  const openHgt = async (dir: string) => {
    try { setHgtInfo(await hgtOpenDir(dir)); setTerrMsg(null); return true; }
    catch (e) { setHgtInfo(null); setTerrMsg(String((e as Error)?.message ?? e)); return false; }
  };
  const onPickHgt = async () => {
    const dir = await pickFolder();
    if (dir && (await openHgt(dir))) patchTerrain({ hgtDir: dir, mode: terrain.mode === "off" || terrain.mode === "online" ? "both" : terrain.mode });
  };
  const onClearHgt = async () => { await hgtClose().catch(() => {}); setHgtInfo(null); patchTerrain({ hgtDir: null, mode: terrain.mode === "hgt" || terrain.mode === "both" ? "online" : terrain.mode }); };
  useEffect(() => { if (isTauri && terrain.hgtDir) void openHgt(terrain.hgtDir); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const effTerrain = { mode: effectiveMode(terrain.mode, !!hgtInfo), exag: terrain.exag, view3d: terrain.view3d };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("none");
  const [zoneDraft, setZoneDraft] = useState<[number, number][]>([]);
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const [tab, setTab] = useState<"wp" | "fuel" | "time">("wp");
  const [fit, setFit] = useState<{ bounds: [number, number, number, number]; nonce: number } | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);

  const active: Flight = mission.flights.find((f) => f.id === activeId) ?? mission.flights[0];

  // quota del suolo sotto i waypoint AGL (letta dal DEM): serve a trasformare la quota AGL in MSL per i calcoli
  /** Velivoli letti dalle cartelle (programma + utente): `acRev` cambia a ogni ricarica per ricalcolare carburante e tempi. */
  const [acRev, setAcRev] = useState(0);
  const [acInfo, setAcInfo] = useState<{ bundled: string; user: string } | null>(null);
  const loadAircraftFolders = useCallback(async () => {
    if (!isTauri) { setAcRev((r) => r + 1); return; }
    try {
      const d = await aircraftDirs();
      const read = async (dir: string, tag: string) => (await aircraftReadDir(dir)).map((f) => ({ source: `${tag}/${f.name}`, text: f.text }));
      reloadAircraft([...(await read(d.bundled, "programma")), ...(await read(d.user, "utente"))]);
      setAcInfo(d);
    } catch (e) { console.error("velivoli:", e); }
    setAcRev((r) => r + 1);
  }, []);
  useEffect(() => { void loadAircraftFolders(); }, [loadAircraftFolders]);
  /** Scostamento dalla temperatura standard (ISA 15 °C al livello del mare), dal meteo della missione. */
  const isaDev = mission.weather && Number.isFinite(mission.weather.tempC) ? mission.weather.tempC - 15 : 0;
  const [wpGround, setWpGround] = useState<Record<string, number>>({});
  const views: FlightView[] = useMemo(
    () => mission.flights.map((f) => ({ flight: f, plan: computeFuelPlan(withMslAltitudes(f, wpGround), mission.wind, isaDev) })),
    [mission.flights, mission.wind, wpGround, acRev, isaDev]); // eslint-disable-line react-hooks/exhaustive-deps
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
      const ac = aircraftOrDefault(p.aircraftId);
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
  const [pointKind, setPointKind] = useState<PointKind>("nav");
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const changePoint = (id: string, p: Partial<MapPoint>) => setMission((m) => ({ ...m, points: m.points.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
  const changeThreat = (id: string, p: Partial<Threat>) => setMission((m) => ({ ...m, threats: m.threats.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
  const changeZone = (id: string, p: Partial<Zone>) => setMission((m) => ({ ...m, zones: m.zones.map((z) => (z.id === id ? { ...z, ...p } : z)) }));
  const mapZone = (id: string, fn: (pts: [number, number][]) => [number, number][]) =>
    setMission((m) => ({ ...m, zones: m.zones.map((z) => (z.id === id ? { ...z, points: fn(z.points) } : z)) }));
  const moveZoneVertex = (id: string, i: number, lat: number, lon: number) => mapZone(id, (p) => p.map((x, k) => (k === i ? [lat, lon] : x)));
  const insertZoneVertex = (id: string, i: number, lat: number, lon: number) => mapZone(id, (p) => [...p.slice(0, i), [lat, lon], ...p.slice(i)]);
  const removeZoneVertex = (id: string, i: number) => setMission((m) => ({ ...m, zones: m.zones.map((z) => (z.id === id && z.points.length > (z.open ? 2 : 3) ? { ...z, points: z.points.filter((_, k) => k !== i) } : z)) }));
  const moveZone = (id: string, dLat: number, dLon: number) => mapZone(id, (p) => p.map(([la, lo]) => [la + dLat, lo + dLon] as [number, number]));
  const [zoneKindNext, setZoneKindNext] = useState<ZoneKind | undefined>(undefined);
  const finishZone = useCallback((asLine = false) => {
    if (zoneDraft.length < (asLine ? 2 : 3)) return;
    setMission((m) => ({ ...m, zones: [...m.zones, asLine ? newZone(zoneDraft, m.zones.length + 1, "flot", true) : newZone(zoneDraft, m.zones.length + 1, zoneKindNext)] }));
    setZoneDraft([]); setTool("none");
  }, [zoneDraft, zoneKindNext]);
  // ---- Disegni liberi ----
  const [drawKind, setDrawKind] = useState<DrawKind>("arrow");
  const [drawStyle, setDrawStyle] = useState<DrawStyle>({ color: "#ffffff", width: 3, size: 16, dash: "solid", opacity: 1, fillOpacity: 0.15, arrowStart: false, arrowEnd: false });
  const [drawPts, setDrawPts] = useState<[number, number][]>([]);
  const drawings = mission.drawings ?? [];
  const setDrawings = (fn: (d: Drawing[]) => Drawing[]) => setMission((m) => ({ ...m, drawings: fn(m.drawings ?? []) }));
  // Rehearsal: simulazione dei voli lungo le rotte, in base a decolli/TOT
  const [reh, setReh] = useState<RehState>({ on: false, t: 0, playing: false, speed: 16, labels: "full", only: null });
  const patchReh = (p: Partial<RehState>) => setReh((r) => ({ ...r, ...p }));
  const holdings = mission.holdings ?? [];
  const setHoldings = (fn: (d: Holding[]) => Holding[]) => setMission((m) => ({ ...m, holdings: fn(m.holdings ?? []) }));
  const [selHolding, setSelHolding] = useState<string | null>(null);
  useEffect(() => { if (selHolding && !holdings.some((h) => h.id === selHolding)) setSelHolding(null); }, [holdings, selHolding]);
  /** Modifica un holding; se è agganciato a un waypoint, durata e posizione vivono nel waypoint. */
  const changeHolding = (id: string, p: Partial<Holding>) => {
    const h = holdings.find((x) => x.id === id); if (!h) return;
    const r = resolveHolding(h, mission.flights);
    const { onStationMin, lat, lon, ...rest } = p;
    setMission((m) => {
      let flights = m.flights;
      if (r.wp && onStationMin !== undefined) flights = flights.map((f) => ({ ...f, waypoints: f.waypoints.map((w) => (w.id === r.wp!.id ? { ...w, holdMin: Math.max(0, onStationMin) } : w)) }));
      const own: Partial<Holding> = { ...rest, ...(r.wp ? {} : { ...(onStationMin !== undefined ? { onStationMin } : {}), ...(lat !== undefined ? { lat, lon } : {}) }) };
      if (rest.inboundDeg !== undefined && h.wpId) own.autoCourse = false;
      return { ...m, flights, holdings: (m.holdings ?? []).map((x) => (x.id === id ? { ...x, ...own } : x)) };
    });
  };
  /** Crea (o riapre) l'holding agganciato a un waypoint: fix = waypoint, rotta inbound = tratta che vi arriva. */
  const addHoldingAtWp = (wpId: string) => {
    const ex = holdings.find((h) => h.wpId === wpId);
    if (ex) { openElem("holding", ex.id); return; }
    const f = mission.flights.find((x) => x.waypoints.some((w) => w.id === wpId)); if (!f) return;
    const i = f.waypoints.findIndex((w) => w.id === wpId), w = f.waypoints[i];
    const h: Holding = { ...newHolding(w.lat, w.lon, inboundCourse(f.waypoints, i), "holding", `HOLD ${w.name}`.slice(0, 20)), wpId, autoCourse: true, onStationMin: w.holdMin > 0 ? w.holdMin : 10 };
    setMission((m) => ({ ...m, holdings: [...(m.holdings ?? []), h], flights: w.holdMin > 0 ? m.flights : m.flights.map((fl) => ({ ...fl, waypoints: fl.waypoints.map((x) => (x.id === wpId ? { ...x, holdMin: h.onStationMin } : x)) })) }));
    openElem("holding", h.id);
  };
  const holdViews = useMemo(() => holdings.map((h) => { const r = resolveHolding(h, mission.flights); return { h, lat: r.lat, lon: r.lon, inboundDeg: r.inboundDeg, linked: !!r.wp, onStationMin: r.onStationMin }; }), [holdings, mission.flights]);
  const [selDrawing, setSelDrawing] = useState<string | null>(null);
  const [selThreat, setSelThreat] = useState<string | null>(null);
  const [selBe, setSelBe] = useState(false);
  type SelKind = "wp" | "threat" | "zone" | "point" | "bullseye" | "drawing" | "holding";
  /** Seleziona un solo elemento alla volta (gli altri vengono deselezionati). */
  const pick = (k: SelKind | null, id: string | null = null) => {
    setSelectedId(k === "wp" ? id : null); setSelThreat(k === "threat" ? id : null); setSelectedZoneId(k === "zone" ? id : null);
    setSelectedPointId(k === "point" ? id : null); setSelBe(k === "bullseye"); setSelDrawing(k === "drawing" ? id : null); setSelHolding(k === "holding" ? id : null);
  };
  const mapDrawing = (id: string, f: (pts: [number, number][]) => [number, number][]) => setDrawings((d) => d.map((x) => (x.id === id ? { ...x, points: f(x.points) } : x)));
  const moveDrawingVertex = (id: string, i: number, lat: number, lon: number) => mapDrawing(id, (p) => p.map((x, k) => (k === i ? [lat, lon] : x)));
  const moveDrawing = (id: string, dLat: number, dLon: number) => mapDrawing(id, (p) => p.map(([la, lo]) => [la + dLat, lo + dLon] as [number, number]));
  const insertDrawingVertex = (id: string, i: number, lat: number, lon: number) => mapDrawing(id, (p) => [...p.slice(0, i), [lat, lon], ...p.slice(i)]);
  const removeDrawingVertex = (id: string, i: number) => setDrawings((d) => d.map((x) => (x.id === id && x.kind === "line" && x.points.length > 2 ? { ...x, points: x.points.filter((_, k) => k !== i) } : x)));
  useEffect(() => { if (selDrawing && !drawings.some((d) => d.id === selDrawing)) setSelDrawing(null); }, [drawings, selDrawing]);
  const startDraw = (k: DrawKind) => { setDrawKind(k); setTool("draw"); setDrawPts([]); setZoneDraft([]); setMeasure([]); setDock(null); };
  const styleOf = (kind: DrawKind): Partial<Drawing> => ({ color: drawStyle.color, width: drawStyle.width, opacity: drawStyle.opacity,
    ...(drawStyle.dash !== "solid" ? { dash: drawStyle.dash } : {}), ...(kind === "circle" || kind === "rect" ? { fillOpacity: drawStyle.fillOpacity } : {}),
    ...(kind === "arrow" ? { arrowEnd: true } : kind === "line" ? { arrowStart: drawStyle.arrowStart, arrowEnd: drawStyle.arrowEnd } : {}) });
  const finishLine = () => {
    if (drawPts.length < 2) return;
    setDrawings((d) => [...d, { id: `dr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind: "line", points: drawPts, ...styleOf("line") } as Drawing]);
    setDrawPts([]);
  };
  const drawDraft = useMemo<Drawing | null>(() => {
    if (tool !== "draw" || drawPts.length === 0 || drawKind === "text") return null;
    const base = { id: "draft", color: drawStyle.color, width: drawStyle.width, opacity: drawStyle.opacity, dash: drawStyle.dash, fillOpacity: drawStyle.fillOpacity, arrowStart: drawStyle.arrowStart, arrowEnd: drawKind === "arrow" ? true : drawStyle.arrowEnd };
    return drawPts.length === 1 ? { ...base, kind: "line", points: [drawPts[0], drawPts[0]] } : { ...base, kind: drawKind, points: drawPts };
  }, [tool, drawPts, drawKind, drawStyle]);
  const insertWp = (idx: number, lat: number, lon: number) => {
    const prev = active.waypoints[idx - 1];
    const wp = newWaypoint(lat, lon, active.waypoints.length, prev);
    setWps((w) => [...w.slice(0, idx), wp, ...w.slice(idx)]); setSelectedId(wp.id);
  };
  useEffect(() => { if (selectedZoneId && !mission.zones.some((z) => z.id === selectedZoneId)) setSelectedZoneId(null); }, [mission.zones, selectedZoneId]);

  const startDrag = (kind: "v" | "h") => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setPrefs((p) => kind === "v"
      ? { ...p, asideW: clamp(ev.clientX - 68, 240, Math.min(1000, window.innerWidth - 460)) }
      : { ...p, bottomH: clamp(window.innerHeight - ev.clientY, 110, Math.round(window.innerHeight * 0.75)) });
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };

  const chooseTool = (t: Tool) => { if (t === "zone") setZoneKindNext(undefined); setTool((cur) => (cur === t ? "none" : t)); setZoneDraft([]); setMeasure([]); setDrawPts([]); };

  const onMapClick = (lat: number, lon: number) => {
    switch (tool) {
      case "wp": {
        const wp = newWaypoint(lat, lon, active.waypoints.length, active.waypoints.at(-1));
        setWps((w) => [...w, wp]); setSelectedId(wp.id); break;
      }
      case "threat": setMission((m) => ({ ...m, threats: [...m.threats, newThreat(lat, lon, m.threats.length + 1)] })); break;
      case "point": { const pt = newPoint(lat, lon, mission.points.length + 1, pointKind); setMission((m) => ({ ...m, points: [...m.points, pt] })); setSelectedPointId(pt.id); break; }
      case "zone": setZoneDraft((d) => [...d, [lat, lon]]); break;
      case "draw": {
        const mk = (kind: DrawKind, points: [number, number][], extra: Partial<Drawing> = {}): Drawing =>
          ({ id: `dr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind, points, ...styleOf(kind), ...extra } as Drawing);
        if (drawKind === "text") { setDrawings((d) => [...d, mk("text", [[lat, lon]], { text: "TESTO", size: drawStyle.size })]); setTool("none"); setDock("draw"); break; }
        if (drawKind === "line") { setDrawPts((d) => [...d, [lat, lon]]); break; }
        if (drawPts.length === 0) { setDrawPts([[lat, lon]]); break; }
        setDrawings((d) => [...d, mk(drawKind, [drawPts[0], [lat, lon]])]); setDrawPts([]); break;
      }
      case "measure": setMeasure((m) => (m.length >= 2 ? [[lat, lon]] : [...m, [lat, lon]])); break;
      case "bullseye": patchMission({ bullseye: { name: "BULLSEYE", lat, lon, locked: false } }); setTool("none"); break;
      case "holding": { const h = newHolding(lat, lon, 0, "holding", `HOLD${holdings.length + 1}`); setHoldings((hs) => [...hs, h]); pick("holding", h.id); setTool("none"); setDock("holding"); break; }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "Escape") { setTool("none"); setZoneDraft([]); setMeasure([]); setDrawPts([]); }
      if (e.key === "Enter" && tool === "draw" && drawKind === "line") finishLine();
      if (e.key === "Enter" && tool === "zone") finishZone(zoneDraft.length < 3);
      if (e.key === "Delete" || e.key === "Backspace") {
        const free = (l?: boolean) => !(lockAll || l);
        if (selectedId) { const w = active.waypoints.find((x) => x.id === selectedId); if (w && free(w.locked)) removeWp(selectedId); }
        else if (selThreat) { const t = mission.threats.find((x) => x.id === selThreat); if (t && free(t.locked)) setMission((m) => ({ ...m, threats: m.threats.filter((x) => x.id !== selThreat) })); }
        else if (selectedZoneId) { const z = mission.zones.find((x) => x.id === selectedZoneId); if (z && free(z.locked)) setMission((m) => ({ ...m, zones: m.zones.filter((x) => x.id !== selectedZoneId) })); }
        else if (selectedPointId) { const t = mission.points.find((x) => x.id === selectedPointId); if (t && free(t.locked)) setMission((m) => ({ ...m, points: m.points.filter((x) => x.id !== selectedPointId) })); }
        else if (selBe) { if (mission.bullseye && free(mission.bullseye.locked)) patchMission({ bullseye: null }); }
        else if (selHolding) { const h = holdings.find((x) => x.id === selHolding); if (h && free(h.locked || !!h.wpId)) setHoldings((hs) => hs.filter((x) => x.id !== selHolding)); }
        else if (selDrawing) { const d = drawings.find((x) => x.id === selDrawing); if (d && free(d.locked)) setDrawings((ds) => ds.filter((x) => x.id !== selDrawing)); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, selThreat, selectedZoneId, selectedPointId, selBe, selDrawing, selHolding, holdings, mission, drawings, patchMission, removeWp, tool, finishZone, active, lockAll, drawKind, drawPts, drawStyle, zoneDraft]);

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
      ...m.threats.map((t) => [t.lat, t.lon] as [number, number]), ...m.points.map((t) => [t.lat, t.lon] as [number, number]), ...m.zones.flatMap((z) => z.points)];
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
  const [miz, setMiz] = useState<MizFile | null>(null);
  const [mizPending, setMizPending] = useState<MizFile | null>(null);
  const mizInput = useRef<HTMLInputElement>(null);
  const loadMizBytes = (bytes: Uint8Array, name: string) => {
    try { setMizPending(readMiz(bytes, name)); setFileMsg(null); } catch (e) { setFileMsg(`Impossibile aprire il .miz: ${(e as Error).message}`); }
  };
  const importMiz = async () => {
    if (!isTauri) { mizInput.current?.click(); return; }
    const path = await pickFile("Missione DCS", ["miz"]);
    if (path) loadMizBytes(await readFileBytes(path), path.split(/[\\/]/).pop() ?? "missione.miz");
  };
  const confirmImport = (o: ImportOptions) => {
    if (!mizPending) return;
    try {
      const r = importFromMiz(mizPending, o);
      setMission(r.mission); setActiveId(r.mission.flights[0].id); setSelectedId(null); setSelectedZoneId(null);
      setMiz(mizPending); setMizPending(null); fitAll(r.mission);
      setInfoMsg(r.notes.join(" "));
    } catch (e) { setFileMsg(`Importazione non riuscita: ${(e as Error).message}`); setMizPending(null); }
  };
  // --- LOS delle minacce sul terreno, cupole e cilindri 3D ---
  const [dock, setDock] = useState<DockId | null>(null);
  /** Doppio clic su un elemento della mappa: lo seleziona e apre la finestra corrispondente. */
  const [mapCtx, setMapCtx] = useState<{ lat: number; lon: number; x: number; y: number } | null>(null);
  const [ctx, setCtx] = useState<{ kind: SelKind; id: string; x: number; y: number } | null>(null);
  const ctxElem = (k: SelKind, id: string): { title: string; name: string; locked: boolean } | null | undefined => {
    switch (k) {
      case "wp": { const w = active.waypoints.find((x) => x.id === id); return w && { title: "Waypoint", name: w.name, locked: !!w.locked }; }
      case "threat": { const t = mission.threats.find((x) => x.id === id); return t && { title: "Minaccia", name: t.name, locked: t.locked }; }
      case "zone": { const z = mission.zones.find((x) => x.id === id); return z && { title: "Zona", name: z.name, locked: z.locked }; }
      case "point": { const t = mission.points.find((x) => x.id === id); return t && { title: "Punto", name: t.name, locked: t.locked }; }
      case "bullseye": return mission.bullseye && { title: "Bullseye", name: mission.bullseye.name, locked: mission.bullseye.locked };
      case "holding": { const h = holdings.find((x) => x.id === id); return h && { title: "Holding", name: h.name, locked: h.locked }; }
      case "drawing": { const d = drawings.find((x) => x.id === id); return d && { title: "Disegno", name: d.kind === "text" ? d.text ?? "" : d.name ?? "", locked: !!d.locked }; }
    }
  };
  const ctxApply = (k: SelKind, id: string, p: { name?: string; locked?: boolean }) => {
    switch (k) {
      case "wp": changeWp(id, p); break;
      case "threat": changeThreat(id, p); break;
      case "zone": changeZone(id, p); break;
      case "point": changePoint(id, p); break;
      case "bullseye": setMission((m) => (m.bullseye ? { ...m, bullseye: { ...m.bullseye, ...p } } : m)); break;
      case "holding": changeHolding(id, p); break;
      case "drawing": setDrawings((ds) => ds.map((d) => (d.id !== id ? d : { ...d, ...(p.locked !== undefined ? { locked: p.locked } : {}), ...(p.name !== undefined ? (d.kind === "text" ? { text: p.name } : { name: p.name }) : {}) }))); break;
    }
  };
  const openElem = (k: SelKind, id: string) => {
    pick(k, id);
    if (k === "wp") { setPrefs((p) => ({ ...p, asideOpen: true })); setDock(null); }
    else setDock(({ threat: "threats", zone: "threats", point: "points", bullseye: "bullseye", drawing: "draw", holding: "holding" } as const)[k]);
  };
  /** Finestre di sistema separate (una per tool staccato). */
  const [wins, setWins] = useState<Partial<Record<DockId, Window>>>({});
  const detachPanel = (id: DockId) => {
    const wide = id === "points" || id === "threats";
    const w = window.open("", `gmps-panel-${id}`, `popup=yes,width=${wide ? 1000 : 440},height=${wide ? 640 : 760},left=${Math.max(0, window.screenX + 80)},top=${Math.max(0, window.screenY + 80)}`);
    if (!w) { setFileMsg("Impossibile aprire la finestra separata (bloccata dal sistema)."); return; }
    w.focus();
    setWins((p) => ({ ...p, [id]: w })); setDock((d) => (d === id ? null : d));
  };
  const forgetWin = (id: DockId) => setWins((p) => { const n = { ...p }; delete n[id]; return n; });
  const attach = (id: DockId) => { try { wins[id]?.close(); } catch { /* già chiusa */ } forgetWin(id); setDock(id); };
  useEffect(() => { const close = () => Object.values(wins).forEach((w) => { try { w?.close(); } catch { /* ok */ } }); window.addEventListener("beforeunload", close); return () => window.removeEventListener("beforeunload", close); }, [wins]);
  const tracks = useMemo(() => { const s0 = firstTakeoff(views); const loops: Record<string, [number, number][]> = {}; for (const x of holdViews) if (x.h.wpId && x.linked) loops[x.h.wpId] = holdingPath({ lat: x.lat, lon: x.lon }, x.inboundDeg, x.h.legNm, x.h.widthNm, x.h.clockwise); return views.map((v) => buildTrack(v.flight, v.plan, s0, loops)).filter((t): t is NonNullable<typeof t> => !!t); }, [views, holdViews]);
  const rehRange = useMemo(() => trackRange(tracks), [tracks]);
  const rehLow = rehRange?.[0], rehHigh = rehRange?.[1];
  // all'apertura del tool: attiva il Rehearsal; tiene il tempo dentro l'intervallo dei voli
  const rehOpen = dock === "rehearsal" || !!wins.rehearsal;
  useEffect(() => { if (rehOpen && !reh.on) setReh((r) => ({ ...r, on: true })); }, [rehOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (rehLow !== undefined && rehHigh !== undefined && (reh.t < rehLow || reh.t > rehHigh)) setReh((r) => ({ ...r, t: Math.min(rehHigh, Math.max(rehLow, r.t)) })); }, [rehLow, rehHigh, reh.t]);
  useEffect(() => {
    if (!reh.playing || rehHigh === undefined) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 60000; last = now;
      setReh((r) => { const t = r.t + dt * r.speed; return t >= rehHigh ? { ...r, t: rehHigh, playing: false } : { ...r, t }; });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [reh.playing, rehHigh]);
  const rehFeatures = useMemo(() => (reh.on && tracks.length ? rehearsalFeatures(tracks, reh.t, reh.labels, reh.only) : null), [reh.on, reh.t, reh.labels, reh.only, tracks]);
  const toggleDock = (id: DockId) => { if (wins[id]) attach(id); else setDock((d) => (d === id ? null : id)); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) setDock(null); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  const [losOn, setLosOn] = useState<Record<string, boolean>>({});
  const [losModels, setLosModels] = useState<Record<string, { key: string; model: LosModel }>>({});
  const [losBusy, setLosBusy] = useState<string | null>(null);
  const [losMsg, setLosMsg] = useState<string | null>(null);
  const [rozGround, setRozGround] = useState<Record<string, number>>({});
  const sampler = useRef<{ mode: string; s: DemSampler } | null>(null);
  const demMode = (effTerrain.mode === "off" ? "online" : effTerrain.mode) as "online" | "hgt" | "both";
  const getSampler = () => { if (!sampler.current || sampler.current.mode !== demMode) sampler.current = { mode: demMode, s: new DemSampler(demMode) }; return sampler.current.s; };
  const aglKey = mission.flights.flatMap((f) => f.waypoints.filter((w) => w.altRef === "agl").map((w) => `${w.id}:${w.lat.toFixed(5)}:${w.lon.toFixed(5)}`)).join("|");
  useEffect(() => {
    if (!aglKey) { setWpGround((g) => (Object.keys(g).length ? {} : g)); return; }
    let dead = false;
    void (async () => {
      const s = getSampler(), out: Record<string, number> = {};
      const w = mission.flights.flatMap((f) => f.waypoints.filter((x) => x.altRef === "agl"));
      const bb = { minLat: Math.min(...w.map((x) => x.lat)) - 0.01, maxLat: Math.max(...w.map((x) => x.lat)) + 0.01, minLon: Math.min(...w.map((x) => x.lon)) - 0.01, maxLon: Math.max(...w.map((x) => x.lon)) + 0.01 };
      const r = await s.ensure(bb);
      if (r.missing === r.total) { if (!dead) setLosMsg("Quote AGL: dati del terreno non disponibili (rete assente o niente HGT); per i calcoli il suolo vale 0 m."); return; }
      for (const x of w) out[x.id] = s.elev(x.lat, x.lon);
      if (!dead) setWpGround(out);
    })();
    return () => { dead = true; };
  }, [aglKey, demMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const computeThreatLos = async (t: Threat) => {
    setLosBusy(t.id); setLosMsg(null);
    try {
      const s = getSampler(), R = t.rangeNm * NM;
      const r = await s.ensure(bboxAround(t.lat, t.lon, R * 1.02));
      if (r.missing === r.total) { setLosMsg("Dati del terreno non disponibili (rete assente o nessun file HGT per quest'area): calcolo non eseguito."); setLosOn((o) => ({ ...o, [t.id]: false })); return; }
      if (r.missing > 0) setLosMsg(`Attenzione: ${r.missing} tile di terreno su ${r.total} mancanti, in quelle zone il terreno vale 0 m.`);
      else if (effTerrain.mode === "off") setLosMsg("Terreno: DEM online (la modalità terreno è spenta nelle impostazioni).");
      const model = computeLos({ lat: t.lat, lon: t.lon, rangeM: R, elev: s.elev });
      setLosModels((m) => ({ ...m, [t.id]: { key: losKey(t, demMode), model } }));
    } catch (e) { setLosMsg(`Calcolo LOS non riuscito: ${(e as Error).message}`); setLosOn((o) => ({ ...o, [t.id]: false })); }
    finally { setLosBusy(null); }
  };
  const toggleLos = (id: string, on: boolean) => {
    setLosOn((o) => ({ ...o, [id]: on }));
    if (!on) setLosMsg(null);
  };
  // ricalcolo automatico quando una minaccia con LOS attivo viene spostata o cambiata
  const losStale = mission.threats.filter((t) => losOn[t.id] && t.rangeNm > 0 && losModels[t.id]?.key !== losKey(t, demMode));
  const losStaleSig = losStale.map((t) => t.id + losKey(t, demMode)).join(",");
  useEffect(() => {
    if (!losStale.length || losBusy) return;
    const h = setTimeout(() => { void computeThreatLos(losStale[0]); }, 450);
    return () => clearTimeout(h);
  }, [losStaleSig, losBusy]); // eslint-disable-line react-hooks/exhaustive-deps
  const hid = prefs.hidden;
  const visPoints = useMemo(() => mission.points.filter((x) => !hid.points.includes(x.kind)), [mission.points, hid.points]);
  const visThreats = useMemo(() => mission.threats.filter((x) => !hid.threats.includes(x.kind)), [mission.threats, hid.threats]);
  const visZones = useMemo(() => mission.zones.filter((x) => !hid.zones.includes(x.kind)), [mission.zones, hid.zones]);
  const toggleKind = (g: keyof HiddenKinds) => (id: string) => setPrefs((p) => ({ ...p, hidden: { ...p.hidden, [g]: p.hidden[g].includes(id) ? p.hidden[g].filter((x) => x !== id) : [...p.hidden[g], id] } }));
  const allKinds = (g: keyof HiddenKinds, ids: string[]) => (show: boolean) => setPrefs((p) => ({ ...p, hidden: { ...p.hidden, [g]: show ? [] : ids } }));
  const setSort = (g: keyof HiddenKinds) => (m: SortMode) => setPrefs((p) => ({ ...p, sort: { ...p.sort, [g]: m } }));
  const losAreas = useMemo<GeoJSON.FeatureCollection>(() => ({ type: "FeatureCollection", features: visThreats
    .filter((t) => losOn[t.id] && losModels[t.id]?.key === losKey(t, demMode)).map((t) => losAreaFeature(t, losModels[t.id].model)) }), [visThreats, losOn, losModels, demMode]);
  const show3d = terrain.view3d && effTerrain.mode !== "off";
  const rozKey = mission.zones.filter((z) => z.kind === "roz").map((z) => z.id + z.points.join(";")).join("|");
  useEffect(() => {
    if (!show3d) return;
    const roz = mission.zones.filter((z) => z.kind === "roz" && z.points.length >= 3);
    if (!roz.length) return;
    let dead = false;
    void (async () => {
      const s = getSampler(), out: Record<string, number> = {};
      for (const z of roz) { const [la, lo] = zoneCentroid(z); await s.ensure(bboxAround(la, lo, 500)); out[z.id] = s.elev(la, lo); }
      if (!dead) setRozGround(out);
    })();
    return () => { dead = true; };
  }, [show3d, rozKey, demMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const volumes = useMemo(() => {
    const none = { type: "FeatureCollection" as const, features: [] as GeoJSON.Feature[] };
    if (!show3d) return { domes: none, rozs: none };
    const ex = effTerrain.exag;
    const domes = visThreats.flatMap((t) => {
      const m = losOn[t.id] && losModels[t.id]?.key === losKey(t, demMode) ? losModels[t.id].model : null;
      return m ? domeCellFeatures(t, m, ex) : domeRingFeatures(t, ex);
    });
    const rozs = visZones.map((z) => rozFeature(z, rozGround[z.id] ?? 0, ex)).filter((f): f is GeoJSON.Feature => !!f);
    return { domes: { type: "FeatureCollection" as const, features: domes }, rozs: { type: "FeatureCollection" as const, features: rozs } };
  }, [show3d, effTerrain.exag, visThreats, visZones, losOn, losModels, rozGround, demMode]);

  const [aero, setAero] = useState<AeroDb | null>(null);
  const [aeroBusy, setAeroBusy] = useState<string | null>(null);
  const [aeroErr, setAeroErr] = useState<string | null>(null);
  const [airport, setAirport] = useState<Airport | null>(null);
  const aeroGeo = useMemo(() => (aero ? airportsGeoJson(aero) : null), [aero]);
  const navGeo = useMemo(() => (aero ? navaidsGeoJson(aero, navIcon) : null), [aero]);
  const [aeroShow, setAeroShow] = useState({ apt: true, nav: true });
  // banche dati punti GPX/KML (persistenti, separate dalla missione)
  const [dbLayers, setDbLayers] = useState<PointLayer[]>([]);
  const [dbSel, setDbSel] = useState<DbSel | null>(null);
  useEffect(() => { void listLayers().then(setDbLayers); }, []);
  const dbGeo = useMemo(() => layerGeoJson(dbLayers), [dbLayers]);
  const dbSelPos = useMemo(() => { const pt = dbSel ? dbLayers.find((l) => l.id === dbSel.layer)?.points[dbSel.idx] : null; return pt ? { lat: pt.lat, lon: pt.lon } : null; }, [dbSel, dbLayers]);
  const dbAdd = (l: PointLayer) => { setDbLayers((a) => [...a, l]); void saveLayer(l); fitTo(bboxOf(l)); };
  const bboxOf = (l: PointLayer): [number, number, number, number] => {
    let w = 180, s = 90, e = -180, n = -90;
    for (const p of l.points) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
    const pad = Math.max(0.02, (e - w) * 0.05, (n - s) * 0.05);
    return [w - pad, s - pad, e + pad, n + pad];
  };
  const dbPatch = (id: string, patch: Partial<PointLayer>) => setDbLayers((a) => a.map((l) => {
    if (l.id !== id) return l;
    const u = { ...l, ...patch }; void saveLayer(u); return u;
  }));
  const dbRemove = (id: string) => { setDbLayers((a) => a.filter((l) => l.id !== id)); void deleteLayer(id); setDbSel((s) => (s?.layer === id ? null : s)); };
  const dbUse = (layer: string, idx: number, kind: PointKind) => {
    const src = dbLayers.find((l) => l.id === layer)?.points[idx];
    if (!src) return;
    const pt = { ...newPoint(src.lat, src.lon, mission.points.length + 1, kind), name: src.name.slice(0, 24), notes: src.desc.slice(0, 120) };
    setMission((m) => ({ ...m, points: [...m.points, pt] })); setSelectedPointId(pt.id); setDock("points");
  };
  useEffect(() => { void loadCached().then((d) => { if (d) setAero(d); }); }, []);
  const runAero = async (job: () => Promise<AeroDb | null>) => {
    setAeroErr(null); setAeroBusy("Attendere…");
    try { const d = await job(); if (d) setAero(d); } catch (e) { setAeroErr(String((e as Error)?.message ?? e)); }
    finally { setAeroBusy(null); }
  };
  const selectAirport = (a: Airport | null) => { setAirport(a); if (a) fitTo([a.lon - 0.15, a.lat - 0.1, a.lon + 0.15, a.lat + 0.1]); };
  const useAirport = (a: Airport, as: "dep" | "arr") => setWps((w) => {
    const wp = (base: Waypoint, kind: "takeoff" | "landing"): Waypoint => ({ ...base, name: a.ident, kind, lat: a.lat, lon: a.lon, altFt: a.elevFt });
    if (as === "dep") return w.length && w[0].kind === "takeoff" ? [wp(w[0], "takeoff"), ...w.slice(1)] : [wp(newWaypoint(a.lat, a.lon, 0, undefined, "takeoff"), "takeoff"), ...w];
    const last = w[w.length - 1];
    return last && last.kind === "landing" ? [...w.slice(0, -1), wp(last, "landing")] : [...w, wp(newWaypoint(a.lat, a.lon, w.length, last, "landing"), "landing")];
  });
  const weatherAnchor = useMemo(() => {
    const w = active.waypoints[0];
    const t = timed.find((v) => v.flight.id === active.id)?.times.takeoffMin ?? active.takeoffMin;
    if (w) return { lat: w.lat, lon: w.lon, label: `${active.callsign} · ${w.name}`, takeoffMin: t };
    if (mission.bullseye) return { lat: mission.bullseye.lat, lon: mission.bullseye.lon, label: "bullseye", takeoffMin: t };
    return null;
  }, [active, timed, mission.bullseye]);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const doExport = async (kind: ExportKind) => {
    setExporting(true); setFileMsg(null);
    try {
      const msg = await runExport(kind, { miz, mission, timed, activeId: active.id, unit, coordFormat });
      if (msg) { setInfoMsg(msg); setTimeout(() => setInfoMsg((m) => (m === msg ? null : m)), 8000); }
    } catch (e) { setFileMsg(`Esportazione non riuscita: ${String((e as Error)?.message ?? e)}`); }
    finally { setExporting(false); }
  };
  const warnCount = views.reduce((n, v) => n + v.plan.warnings.length, 0);

  const sourcesProps = { terrain, hgtInfo, terrMsg, onTerrain: patchTerrain, onPickHgt, onClearHgt, sources, status, message: srcMsg,
    onAddOnline, onAddOffline, onRemove: onRemoveSource, onMove: (id: string, d: -1 | 1) => setSources((l) => moveSource(l, id, d)),
    onPatch: (id: string, p: Partial<MapSource>) => setSources((l) => updateSource(l, id, p)), onFit: onFitSource };
  const panelFor = (id: DockId) => (<>
            {id === "rehearsal" && <RehearsalPanel tracks={tracks} range={rehRange} reh={reh} onReh={patchReh} activeId={active.id} />}
            {id === "aceditor" && <AircraftEditor dirs={acInfo} onSaved={() => void loadAircraftFolders()} onOpenFolder={(p) => void openFolder(p).catch(() => {})} />}
            {id === "holding" && <HoldingPanel holdings={holdViews} selectedId={selHolding} onSelect={(id) => (id ? pick("holding", id) : setSelHolding(null))} coordFormat={coordFormat} lockAll={lockAll}
              adding={tool === "holding"} onAdd={() => { setTool("holding"); setDock(null); }} onChange={changeHolding} onRemove={(id) => setHoldings((hs) => hs.filter((x) => x.id !== id))}
              onUnlink={(id) => { const v = holdViews.find((x) => x.h.id === id); if (v) setHoldings((hs) => hs.map((x) => (x.id === id ? { ...x, wpId: undefined, autoCourse: undefined, lat: v.lat, lon: v.lon, inboundDeg: v.inboundDeg, onStationMin: v.onStationMin } : x))); }}
              onFocus={(id) => { const v = holdViews.find((x) => x.h.id === id); if (v) { const p = holdingPath({ lat: v.lat, lon: v.lon }, v.inboundDeg, v.h.legNm, v.h.widthNm, v.h.clockwise); const la = p.map((x) => x[0]), lo = p.map((x) => x[1]); const pad = 0.03; fitTo([Math.min(...lo) - pad, Math.min(...la) - pad, Math.max(...lo) + pad, Math.max(...la) + pad]); } }} />}
            {id === "profile" && <ProfilePanel flights={mission.flights} activeId={active.id} getSampler={getSampler} demKey={demMode} />}
            {id === "draw" && <DrawPanel selectedId={selDrawing} onSelect={setSelDrawing} drawings={drawings} activeKind={tool === "draw" ? drawKind : null} style={drawStyle} onStart={startDraw}
              onStyle={(p) => setDrawStyle((s) => ({ ...s, ...p }))} onChange={(id, p) => setDrawings((d) => d.map((x) => (x.id === id ? { ...x, ...p } : x)))}
              onRemove={(id) => setDrawings((d) => d.filter((x) => x.id !== id))} onClear={() => setDrawings(() => [])}
              onFocus={(d) => { const la = d.points.map((x) => x[0]), lo = d.points.map((x) => x[1]); const pad = 0.05; fitTo([Math.min(...lo) - pad, Math.min(...la) - pad, Math.max(...lo) + pad, Math.max(...la) + pad]); }} />}
            {id === "points" && <PointsPanel points={mission.points} coordFormat={coordFormat} bullseye={mission.bullseye} magVarDeg={mission.magVarDeg} lockAll={lockAll}
            selectedId={selectedPointId} onSelect={setSelectedPointId} onChange={changePoint}
            hidden={hid.points} onToggleKind={toggleKind("points")} onAllKinds={allKinds("points", POINT_KINDS.map((k) => k.id))} sort={prefs.sort.points} onSort={setSort("points")}
            onRemove={(id) => setMission((m) => ({ ...m, points: m.points.filter((t) => t.id !== id) }))} />}
            {id === "threats" && <ThreatsZonesPanel hiddenThreats={hid.threats} hiddenZones={hid.zones} onToggleThreatKind={toggleKind("threats")} onToggleZoneKind={toggleKind("zones")}
            onAllThreatKinds={allKinds("threats", THREAT_KINDS.map((k) => k.id))} onAllZoneKinds={allKinds("zones", ZONE_KINDS.map((k) => k.id))}
            threatSort={prefs.sort.threats} zoneSort={prefs.sort.zones} onThreatSort={setSort("threats")} onZoneSort={setSort("zones")} losOn={losOn} losBusy={losBusy} losMsg={losMsg} onLos={toggleLos} threats={mission.threats} zones={mission.zones} coordFormat={coordFormat} bullseye={mission.bullseye}
            magVarDeg={mission.magVarDeg} lockAll={lockAll} selectedZoneId={selectedZoneId} onSelectZone={setSelectedZoneId} onThreat={changeThreat}
            onThreatRemove={(id) => setMission((m) => ({ ...m, threats: m.threats.filter((t) => t.id !== id) }))}
            onZone={changeZone} onZoneRemove={(id) => setMission((m) => ({ ...m, zones: m.zones.filter((z) => z.id !== id) }))} />}
            {id === "bullseye" && <BullseyePanel mission={mission} coordFormat={coordFormat} onChange={patchMission} lockAll={lockAll}
              onPlaceBullseye={() => { chooseTool("bullseye"); setDock(null); }} />}
            {id === "weather" && (<>
              <WeatherPanel weather={mission.weather} onChange={(w) => patchMission({ weather: w })}
                anchor={weatherAnchor} onReal={(r) => { patchMission({ weather: r.weather, wind: r.wind }); setInfoMsg(`Meteo reale applicato: ${r.note}. Vento a ${r.wind.length} livelli.`); }} />
              <WindPanel mission={mission} onChange={patchMission} />
            </>)}
            {id === "aero" && <AeroPanel db={aero} busy={aeroBusy} error={aeroErr} selected={airport} isTauri={isTauri}
              onDownload={() => runAero(() => { setAeroBusy("Scarico…"); return downloadOurAirports((m) => setAeroBusy(m)); })}
              onFolder={() => runAero(loadFromFolder)} onSelect={selectAirport} onUseAs={useAirport} onClear={() => { setAero(null); setAirport(null); }} show={aeroShow} onShow={setAeroShow} />}
            {id === "maps" && <SourcesPanel section="maps" {...sourcesProps} />}
            {id === "terrain" && <SourcesPanel section="terrain" {...sourcesProps} />}
            {id === "pointdb" && <PointDbPanel layers={dbLayers} selected={dbSel} onAdd={dbAdd} onPatch={dbPatch} onRemove={dbRemove} onSelect={setDbSel}
              onFit={(id) => { const l = dbLayers.find((x) => x.id === id); if (l) fitTo(bboxOf(l)); }} onUse={dbUse} />}
          
  </>);

  return (
    <div className="app" style={{ "--aside-w": `${prefs.asideOpen ? prefs.asideW : 0}px`, "--vs-w": prefs.asideOpen ? "6px" : "0px", "--bottom-h": `${prefs.asideOpen ? (prefs.bottomMin ? 36 : prefs.bottomH) : 0}px`, "--hs-h": prefs.asideOpen && !prefs.bottomMin ? "6px" : "0px" } as React.CSSProperties}>
      <header>
        <b className="logo" title="Gek Mission Planning Station">GMPS</b>
        <button onClick={() => { if (confirm("Scartare la missione corrente?")) { const m = newMission(); setMission(m); setActiveId(m.flights[0].id); setSelectedId(null); } }}>Nuova</button>
        <button onClick={openMission}>Apri…</button>
        <button onClick={importMiz} title="Importa una missione DCS (.miz)">Importa .miz…</button>
        <button onClick={saveMission}>Salva…</button>
        <ExportMenu onExport={doExport} busy={exporting} />
        <span className="sep" />
        <button className={tool === "threat" ? "active" : ""} onClick={() => chooseTool("threat")}>＋ Minaccia</button>
        <button className={tool === "zone" ? "active" : ""} onClick={() => chooseTool("zone")}>＋ Zona</button>
        <button className={tool === "point" ? "active" : ""} onClick={() => chooseTool("point")}>＋ Punto</button>
        <select className="ptsel" value={pointKind} onChange={(e) => { setPointKind(e.target.value as PointKind); if (tool !== "point") chooseTool("point"); }} title="Categoria del punto da inserire">
          {POINT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <span className="sep" />
        <button className={`lockall ${lockAll ? "active" : ""}`} onClick={() => setPrefs((p) => ({ ...p, lockAll: !p.lockAll }))}
          title="Blocca tutti gli elementi della mappa: nessuno si sposta col mouse">{lockAll ? "🔒 Tutto bloccato" : "🔓 Blocca tutto"}</button>
        <button onClick={() => fitAll(mission)}>Inquadra tutto</button>
        <button onClick={() => { if (confirm(`Cancellare i waypoint di ${active.callsign}?`)) { setWps(() => []); patchFlight(active.id, { totWaypointId: null, timingMode: "takeoff" }); setSelectedId(null); } }}
          disabled={!active.waypoints.length}>Svuota volo</button>
        <span className="grow" />
        <label className="unit">Unità <select value={unit} onChange={(e) => setPrefs((p) => ({ ...p, unit: e.target.value as FuelUnit }))}><option value="lb">lb</option><option value="kg">kg</option></select></label>
      </header>
      {(tool !== "none" || fileMsg || infoMsg) && (
        <div className={`banner ${fileMsg ? "err" : "toolhint"}`}>
          {fileMsg ?? (tool !== "none" ? TOOL_HINT[tool] : infoMsg)}
          {tool === "zone" && zoneDraft.length >= 3 && <button onClick={() => finishZone(false)}>Chiudi zona ({zoneDraft.length} vertici)</button>}
          {tool === "zone" && zoneDraft.length >= 2 && <button onClick={() => finishZone(true)}>Termina come linea ({zoneDraft.length} punti)</button>}
          {tool === "draw" && drawKind === "line" && drawPts.length >= 2 && <button onClick={finishLine}>Termina linea ({drawPts.length} punti)</button>}
          {tool === "draw" && drawPts.length > 0 && <button onClick={() => setDrawPts([])}>Annulla</button>}
          {tool === "zone" && zoneDraft.length > 0 && <button onClick={() => setZoneDraft([])}>Annulla</button>}
        </div>
      )}
      <input ref={mizInput} type="file" accept=".miz" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) loadMizBytes(new Uint8Array(await f.arrayBuffer()), f.name); e.target.value = ""; }} />
      {mizPending && <ImportMizDialog miz={mizPending} onCancel={() => setMizPending(null)} onImport={confirmImport} />}
      <input ref={fileInput} type="file" accept=".gmp,.json" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) applyMissionText(await f.text()); e.target.value = ""; }} />

      {mapCtx && <MapMenu x={mapCtx.x} y={mapCtx.y} pointKinds={POINT_KINDS} threatKinds={THREAT_KINDS} zoneKinds={ZONE_KINDS.filter((z) => z.id !== "flot")} defaultPoint={pointKind} onClose={() => setMapCtx(null)}
        onWaypoint={() => { const wp = newWaypoint(mapCtx.lat, mapCtx.lon, active.waypoints.length, active.waypoints.at(-1)); setWps((w) => [...w, wp]); pick("wp", wp.id); }}
        onPoint={(k) => { const pt = newPoint(mapCtx.lat, mapCtx.lon, mission.points.length + 1, k as PointKind); setMission((m) => ({ ...m, points: [...m.points, pt] })); pick("point", pt.id); }}
        onThreat={(k) => { const t = newThreat(mapCtx.lat, mapCtx.lon, mission.threats.length + 1, k as ThreatKind); setMission((m) => ({ ...m, threats: [...m.threats, t] })); pick("threat", t.id); }}
        onZone={(k) => { setZoneKindNext(k as ZoneKind); setZoneDraft([[mapCtx.lat, mapCtx.lon]]); setTool("zone"); }}
        onHolding={() => { const h = newHolding(mapCtx.lat, mapCtx.lon, 0, "holding", `HOLD${holdings.length + 1}`); setHoldings((hs) => [...hs, h]); pick("holding", h.id); setDock("holding"); }} />}
      {ctx && (() => { const e = ctxElem(ctx.kind, ctx.id); return e ? (
        <ContextMenu x={ctx.x} y={ctx.y} key={`${ctx.kind}:${ctx.id}`}
          wp={ctx.kind === "wp" ? (() => { const w = active.waypoints.find((x) => x.id === ctx.id); return w ? { altFt: w.altFt, altRef: w.altRef, kias: w.kias, spd: w.spd } : undefined; })() : undefined}
          onWp={(patch) => changeWp(ctx.id, patch)} kinds={ctx.kind === "point" ? (() => { const t = mission.points.find((x) => x.id === ctx.id); return t ? { value: t.kind, options: POINT_KINDS, onChange: (k: string) => changePoint(ctx.id, { kind: k as PointKind }) } : undefined; })()
            : ctx.kind === "threat" ? (() => { const t = mission.threats.find((x) => x.id === ctx.id); return t ? { value: t.kind, options: THREAT_KINDS, onChange: (k: string) => changeThreat(ctx.id, { kind: k as ThreatKind }) } : undefined; })()
            : ctx.kind === "zone" ? (() => { const z = mission.zones.find((x) => x.id === ctx.id); return z ? { value: z.kind, options: ZONE_KINDS, onChange: (k: string) => changeZone(ctx.id, { kind: k as ZoneKind }) } : undefined; })() : undefined}
          hasHolding={ctx.kind === "wp" && holdings.some((h) => h.wpId === ctx.id)} onAddHolding={ctx.kind === "wp" ? () => addHoldingAtWp(ctx.id) : undefined} info={{ ...e, lockedByAll: lockAll } as CtxInfo} onClose={() => setCtx(null)}
          onLock={() => ctxApply(ctx.kind, ctx.id, { locked: !e.locked })} onRename={(name) => ctxApply(ctx.kind, ctx.id, { name })} />) : null; })()}
      <LeftDock open={prefs.asideOpen} onToggle={() => setPrefs((p) => ({ ...p, asideOpen: !p.asideOpen }))} dock={dock} onDock={toggleDock} detached={Object.fromEntries(Object.keys(wins).map((k) => [k, true]))} />

      <aside hidden={!prefs.asideOpen}>
        <MissionPanel mission={mission} coordFormat={coordFormat} onFormat={(f) => setPrefs((p) => ({ ...p, coordFormat: f }))} onChange={patchMission} />
        <FlightPanel isaDevC={isaDev} acDirs={acInfo} onReloadAircraft={() => void loadAircraftFolders()} onOpenFolder={(p) => void openFolder(p).catch(() => {})} flights={mission.flights} activeId={active.id} unit={unit} onSelect={(id) => { setActiveId(id); setSelectedId(null); }}
          wpTool={tool === "wp"} onWpTool={() => chooseTool("wp")} onAdd={addFlight} onDuplicate={duplicateFlight} onRemove={removeFlight} onChange={onFlightChange} />
        <WaypointInspector waypoints={active.waypoints} selectedId={selectedId} leg={activeView.plan.legs.find((l) => l.toId === selectedId)}
          clockMin={timed.find((t) => t.flight.id === active.id)?.times.clock.get(selectedId ?? "")} groundM={selectedId ? wpGround[selectedId] : undefined}
          coordFormat={coordFormat} magVarDeg={mission.magVarDeg} wind={mission.wind} lockAll={lockAll} onSelect={(id) => pick("wp", id)} onChange={changeWp}
          onApplyAll={(patch) => setWps((w) => w.map((x) => ({ ...x, ...patch })))} />
      </aside>

      <div className="vsplit" hidden={!prefs.asideOpen} onPointerDown={startDrag("v")} title="Trascina per allargare o restringere il pannello" />

      <main>
        <MapView rehearsal={rehFeatures} drawings={drawings} holdings={holdViews} selectedHoldingId={selHolding} onSelectHolding={(id) => pick("holding", id)} onMoveHolding={(id, la, lo) => changeHolding(id, { lat: la, lon: lo })} drawDraft={drawDraft} onInsertWp={insertWp}
          selectedDrawingId={selDrawing} onSelectDrawing={(id) => (id ? pick("drawing", id) : setSelDrawing(null))} onMoveDrawingVertex={moveDrawingVertex} onMoveDrawing={moveDrawing} onInsertDrawingVertex={insertDrawingVertex} onRemoveDrawingVertex={removeDrawingVertex}
          onMoveDrawingText={(id, la, lo) => setDrawings((d) => d.map((x) => (x.id === id ? { ...x, points: [[la, lo]] } : x)))} losAreas={losAreas} volumes={volumes} airports={aeroGeo} navaids={navGeo} aeroShow={aeroShow} userPoints={dbGeo} userPointSel={dbSelPos} onSelectUserPoint={(layer, idx) => { setDbSel({ layer, idx }); setDock("pointdb"); }} airportSel={airport ? { lat: airport.lat, lon: airport.lon } : null}
          onSelectAirport={(id) => { setAirport(aero?.airports.find((a) => a.id === id) ?? null); if (id !== null) setDock("aero"); }} terrain={effTerrain} sources={readySources} flights={views} activeId={active.id} threats={visThreats} zones={visZones}
          points={visPoints} selectedPointId={selectedPointId} onMovePoint={(id, la, lo) => changePoint(id, { lat: la, lon: lo })} onSelectPoint={(id) => pick("point", id)}
          bullseye={mission.bullseye} unit={unit} magVarDeg={mission.magVarDeg} selectedId={selectedId} selectedZoneId={selectedZoneId} lockAll={lockAll} tool={tool}
          zoneDraft={zoneDraft} measure={measure} fitBounds={fit} onClick={onMapClick}
          onMoveWp={(id, la, lo) => changeWp(id, { lat: la, lon: lo })} onMoveThreat={(id, la, lo) => changeThreat(id, { lat: la, lon: lo })}
          onMoveBullseye={(la, lo) => setMission((m) => (m.bullseye ? { ...m, bullseye: { ...m.bullseye, lat: la, lon: lo } } : m))}
          onSelectWp={(id) => pick("wp", id)} onSelectZone={(id) => (id ? pick("zone", id) : setSelectedZoneId(null))}
          onOpen={openElem} onSelectFlight={(id) => { setActiveId(id); pick(null); }} onMapContext={(lat, lon, x, y) => { setCtx(null); setMapCtx({ lat, lon, x, y }); }} onContextMenu={(k, id, x, y) => { setMapCtx(null); pick(k, id); setCtx({ kind: k, id, x, y }); }} onDeselectAll={() => pick(null)} selectedThreatId={selThreat} onSelectThreat={(id) => pick("threat", id)} bullseyeSelected={selBe} onSelectBullseye={() => pick("bullseye")} onMoveZoneVertex={moveZoneVertex} onMoveZone={moveZone}
          onInsertZoneVertex={insertZoneVertex} onRemoveZoneVertex={removeZoneVertex} onCursor={(la, lo) => setCursor([la, lo])} />
        <div className="cursor">{curLabel}</div>
        {reh.on && rehRange && dock !== "rehearsal" && <RehearsalBar range={rehRange} reh={reh} onReh={patchReh} />}
        {(Object.keys(wins) as DockId[]).map((id) => (
          <PopupWindow key={id} win={wins[id]!} title={`GMPS — ${DOCK_ITEMS.find((d) => d.id === id)?.label ?? id}`} onClosed={() => forgetWin(id)}>
            <Flyout id={id} onAttach={() => attach(id)}>{panelFor(id)}</Flyout>
          </PopupWindow>
        ))}
        {dock && !wins[dock] && (
          <Flyout id={dock} onClose={() => setDock(null)} onDetach={() => detachPanel(dock)}>
            {panelFor(dock)}
          </Flyout>
        )}
      </main>
      <Dock open={dock} detached={Object.fromEntries(Object.keys(wins).map((k) => [k, true]))} onToggle={toggleDock} drawing={tool === "draw"} measuring={tool === "measure"} onMeasure={() => chooseTool("measure")} counts={{ points: mission.points.length, threats: mission.threats.length + mission.zones.length }} />

      <div className="hsplit" hidden={!prefs.asideOpen || prefs.bottomMin} onPointerDown={startDrag("h")} title="Trascina per ridimensionare la tabella in basso" />

      <section className="bottom" hidden={!prefs.asideOpen}>
        <div className="tabs" data-tabs onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest("button")) setPrefs((p) => ({ ...p, bottomMin: !p.bottomMin })); }}
          title="Doppio clic sulla barra: riduci / ripristina la tabella">
          {([["wp", `Waypoint (${active.waypoints.length})`], ["fuel", "Carburante"], ["time", "Tempi"]] as const).map(([id, label]) => (
            <button key={id} className={tab === id && !prefs.bottomMin ? "active" : ""} onClick={() => { setTab(id); if (prefs.bottomMin) setPrefs((p) => ({ ...p, bottomMin: false })); }}>{label}</button>
          ))}
          {warnCount > 0 && <span className="badge warn" title="Avvisi sul carburante">⚠ {warnCount}</span>}
          <span className="grow" />
          <span className="tabinfo"><span className="swatch" style={{ background: active.color }} />{active.callsign}</span>
          <button data-bottom-toggle onClick={() => setPrefs((p) => ({ ...p, bottomMin: !p.bottomMin }))} title={prefs.bottomMin ? "Ripristina la tabella (o doppio clic sulla barra)" : "Riduci la tabella e libera la mappa (o doppio clic sulla barra)"}>{prefs.bottomMin ? "▲" : "▼"}</button>
        </div>
        <div className="tabbody" hidden={prefs.bottomMin}>
          {tab === "wp" && <WaypointTable waypoints={active.waypoints} selectedId={selectedId} coordFormat={coordFormat} bullseye={mission.bullseye}
            magVarDeg={mission.magVarDeg} lockAll={lockAll} onSelect={setSelectedId} onChange={changeWp} onMove={reorderWp} onRemove={removeWp}
            onApplyAll={(patch) => setWps((w) => w.map((x) => ({ ...x, ...patch })))} />}
          {tab === "fuel" && <FuelPanel waypoints={active.waypoints} plan={activeView.plan} unit={unit} magVarDeg={mission.magVarDeg} />}
          {tab === "time" && <TimingPanel rows={timed} activeId={active.id} />}
        </div>
      </section>
    </div>
  );
}
