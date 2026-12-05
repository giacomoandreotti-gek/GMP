import type { SpeedType } from "./speed";
import { DEFAULT_ZONE_OPACITY, DRAW_KINDS, DASH_STYLES, HOLDING_KINDS } from "./types";
import type { Drawing, Holding } from "./types";
import type { Bullseye, DcsLink, Flight, MapPoint, Mission, PointKind, Radio, Threat, ThreatKind, Waypoint, Weather, WpKind, Zone, ZoneKind } from "./types";
import { DEFAULT_AIRCRAFT_ID, aircraftOrDefault, getAircraft } from "./aircraft";
import { POINT_KINDS, THREAT_KINDS, WP_KINDS, ZONE_KINDS } from "./types";

let counter = 0;
export const newId = (p = "id") => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const FLIGHT_COLORS = ["#ffb020", "#4cc3ff", "#7be07b", "#ff7ad9", "#c9a0ff", "#ff8a5c"];

export function newFlight(index: number, aircraftId = DEFAULT_AIRCRAFT_ID): Flight {
  const p = aircraftOrDefault(aircraftId);
  const names = ["Viper", "Hornet", "Falcon", "Eagle", "Raven", "Cobra"];
  return {
    id: newId("fl"),
    callsign: `${names[index % names.length]} ${Math.floor(index / names.length) + 1}-1`,
    aircraftId,
    count: 2,
    color: FLIGHT_COLORS[index % FLIGHT_COLORS.length],
    startFuelLb: p.internalFuelLb,
    storesWeightLb: 0,
    startupTaxiLb: p.defaultStartupTaxiLb,
    takeoffLb: p.defaultTakeoffLb,
    bingoLb: 1500,
    jokerLb: 2200,
    loadout: "",
    radios: [{ name: "UHF", freq: "" }, { name: "VHF", freq: "" }],
    timingMode: "takeoff",
    takeoffMin: 12 * 60,
    totWaypointId: null,
    totMin: 12 * 60 + 30,
    waypoints: [],
  };
}

export function parseHoldings(raw: any): Holding[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: any, d: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  return raw.filter((h: any) => Number.isFinite(h?.lat) && Number.isFinite(h?.lon)).map((h: any, i: number): Holding => {
    const kind = oneOf(h?.kind, HOLDING_KINDS, "holding");
    return {
      id: str(h?.id, newId("hd")), name: str(h?.name, `HOLD${i + 1}`), kind, lat: h.lat, lon: h.lon,
      inboundDeg: ((num(h?.inboundDeg, 0, -720, 720) % 360) + 360) % 360, legNm: num(h?.legNm, 10, 0.5, 200), widthNm: num(h?.widthNm, 5, 0.5, 100),
      clockwise: h?.clockwise !== false, color: DRAW_COLOR.test(h?.color) ? h.color.toLowerCase() : HOLDING_KINDS.find((k) => k.id === kind)!.color,
      ...(Number.isFinite(h?.minAltFt) ? { minAltFt: Math.max(0, h.minAltFt) } : {}), ...(Number.isFinite(h?.maxAltFt) ? { maxAltFt: Math.max(0, h.maxAltFt) } : {}),
      ...(typeof h?.freq === "string" && h.freq ? { freq: h.freq.slice(0, 20) } : {}),
      onStationMin: num(h?.onStationMin, 10, 0, 600), locked: h?.locked === true,
      ...(typeof h?.wpId === "string" && h.wpId ? { wpId: h.wpId, autoCourse: h?.autoCourse !== false } : {}),
    };
  });
}

const DRAW_COLOR = /^#[0-9a-fA-F]{6}$/;
export function parseDrawings(raw: any): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((d: any): Drawing | null => {
    const kind = DRAW_KINDS.find((k) => k.id === d?.kind)?.id;
    const pts = (Array.isArray(d?.points) ? d.points : []).filter((p: any) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p: any) => [p[0], p[1]] as [number, number]);
    if (!kind || pts.length < (kind === "text" ? 1 : 2)) return null;
    return { id: str(d?.id, newId("dr")), kind, ...(d?.locked === true ? { locked: true } : {}), ...(typeof d?.name === "string" && d.name ? { name: d.name } : {}), points: kind === "text" ? pts.slice(0, 1) : pts, color: DRAW_COLOR.test(d?.color) ? d.color.toLowerCase() : "#ffffff",
      width: Math.max(1, Math.min(10, num(d?.width, 3))), ...(DASH_STYLES.some((s) => s.id === d?.dash) && d.dash !== "solid" ? { dash: d.dash } : {}),
      ...(Number.isFinite(d?.opacity) ? { opacity: Math.max(0, Math.min(1, d.opacity)) } : {}), ...(Number.isFinite(d?.fillOpacity) ? { fillOpacity: Math.max(0, Math.min(1, d.fillOpacity)) } : {}),
      ...(typeof d?.arrowStart === "boolean" ? { arrowStart: d.arrowStart } : {}), ...(typeof d?.arrowEnd === "boolean" ? { arrowEnd: d.arrowEnd } : {}),
      ...(kind === "text" ? { text: str(d?.text, "TESTO"), size: Math.max(8, Math.min(48, num(d?.size, 16))) } : {}) };
  }).filter((d): d is Drawing => d !== null);
}

export function newMission(): Mission {
  return {
    version: 2,
    name: "Nuova missione",
    magVarDeg: 0,
    wind: [{ altFt: 0, dirFromDeg: 0, speedKt: 0 }],
    bullseye: null,
    flights: [newFlight(0)],
    threats: [],
    zones: [],
    points: [],
    drawings: [],
    holdings: [],
  };
}

/** Tipo del nuovo waypoint in base alla posizione: primo = decollo, altri = steerpoint. */
export function newWaypoint(lat: number, lon: number, index: number, prev?: Waypoint, kind?: WpKind): Waypoint {
  const k: WpKind = kind ?? (index === 0 ? "takeoff" : "steerpoint");
  const short = WP_KINDS.find((x) => x.id === k)!.short;
  return {
    id: newId("wp"),
    name: k === "steerpoint" ? `WP${index}` : index === 0 ? "DEP" : `${short}${index}`,
    kind: k, lat, lon,
    altFt: prev?.altFt ?? 0,
    kias: prev?.kias ?? 350,
    ...(prev?.spd && prev.spd !== "ias" ? { spd: prev.spd } : {}),
    holdMin: 0,
    locked: false,
  };
}

export function newThreat(lat: number, lon: number, n: number, kind: ThreatKind = "sam"): Threat {
  return { id: newId("th"), name: `THR${n}`, kind, lat, lon, rangeNm: kind === "aaa" ? 3 : 20, locked: false };
}

export function newPoint(lat: number, lon: number, n: number, kind: PointKind = "nav"): MapPoint {
  const label = POINT_KINDS.find((k) => k.id === kind)!.label;
  return { id: newId("pt"), name: `${label.split(" ")[0].slice(0, 4).toUpperCase()}${n}`, kind, lat, lon, notes: "", locked: false };
}

export function newZone(points: [number, number][], n: number, kind: ZoneKind = "restricted", open = false): Zone {
  return { id: newId("zn"), name: open ? `LINEA${n}` : `ZONE${n}`, kind, points, locked: false, opacity: DEFAULT_ZONE_OPACITY, ...(open ? { open: true } : {}), ...(kind === "roz" ? { maxAltFt: 10000 } : {}) };
}

export function defaultWeather(): Weather {
  return { source: "manual", qnhHpa: 1013.25, tempC: 15, visibilityM: 80000, cloudPreset: "", cloudBaseFt: 4000, cloudThicknessFt: 0, cloudDensity: 0,
    precip: 0, fogEnabled: false, fogVisibilityM: 0, fogThicknessFt: 0, dustEnabled: false, dustVisibilityM: 0, turbulence: 0 };
}

function parseWeather(w: any): Weather | undefined {
  if (!w || typeof w !== "object") return undefined;
  const d = defaultWeather();
  return {
    source: w.source === "dcs" || w.source === "real" ? w.source : "manual",
    qnhHpa: Math.max(870, Math.min(1090, num(w.qnhHpa, d.qnhHpa))), tempC: Math.max(-80, Math.min(60, num(w.tempC, d.tempC))),
    visibilityM: Math.max(0, num(w.visibilityM, d.visibilityM)), cloudPreset: str(w.cloudPreset, ""),
    cloudBaseFt: Math.max(0, num(w.cloudBaseFt, d.cloudBaseFt)), cloudThicknessFt: Math.max(0, num(w.cloudThicknessFt, 0)),
    cloudDensity: Math.max(0, num(w.cloudDensity, 0)), precip: Math.max(0, Math.round(num(w.precip, 0))),
    fogEnabled: w.fogEnabled === true, fogVisibilityM: Math.max(0, num(w.fogVisibilityM, 0)), fogThicknessFt: Math.max(0, num(w.fogThicknessFt, 0)),
    dustEnabled: w.dustEnabled === true, dustVisibilityM: Math.max(0, num(w.dustVisibilityM, 0)), turbulence: Math.max(0, num(w.turbulence, 0)),
    ...(typeof w.note === "string" ? { note: w.note } : {}),
  };
}

function parseDcsLink(l: any): DcsLink | undefined {
  if (!l || typeof l !== "object" || typeof l.theatre !== "string") return undefined;
  return { theatre: l.theatre, fileName: str(l.fileName, ""), year: num(l.year, 2000), month: num(l.month, 1), day: num(l.day, 1), startTimeSec: num(l.startTimeSec, 0) };
}

export const serializeMission = (m: Mission) => JSON.stringify(m, null, 2);

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
const oneOf = <T extends string>(v: unknown, all: readonly { id: T }[], d: T): T =>
  all.some((a) => a.id === v) ? (v as T) : d;

function parseWaypoint(w: any, i: number, total: number): Waypoint {
  const defKind: WpKind = i === 0 ? "takeoff" : i === total - 1 ? "landing" : "steerpoint";
  return {
    id: str(w?.id, newId("wp")), name: str(w?.name, `WP${i}`),
    kind: oneOf(w?.kind, WP_KINDS, defKind),
    lat: num(w?.lat, 0), lon: num(w?.lon, 0),
    altFt: num(w?.altFt, 0), kias: num(w?.kias, 350), holdMin: num(w?.holdMin, 0),
    locked: w?.locked === true,
    ...(w?.spd === "tas" || w?.spd === "gs" || w?.spd === "mach" ? { spd: w.spd as SpeedType } : {}),
    ...(w?.altRef === "agl" ? { altRef: "agl" as const } : {}),
    ...(Number.isInteger(w?.dcsIdx) ? { dcsIdx: w.dcsIdx } : {}),
  };
}

function parseFlight(raw: any, idx: number): Flight {
  const d = newFlight(idx, str(raw?.aircraftId, DEFAULT_AIRCRAFT_ID));
  const wps: Waypoint[] = (Array.isArray(raw?.waypoints) ? raw.waypoints : []).map((w: any, i: number, a: any[]) => parseWaypoint(w, i, a.length));
  const tot = typeof raw?.totWaypointId === "string" && wps.some((w) => w.id === raw.totWaypointId) ? raw.totWaypointId : null;
  return {
    ...d,
    id: str(raw?.id, d.id), callsign: str(raw?.callsign, d.callsign), count: Math.max(1, Math.round(num(raw?.count, d.count))),
    color: str(raw?.color, d.color),
    startFuelLb: num(raw?.startFuelLb, d.startFuelLb), storesWeightLb: num(raw?.storesWeightLb, 0),
    startupTaxiLb: num(raw?.startupTaxiLb, d.startupTaxiLb), takeoffLb: num(raw?.takeoffLb, d.takeoffLb),
    bingoLb: num(raw?.bingoLb, d.bingoLb), jokerLb: num(raw?.jokerLb, d.jokerLb),
    loadout: str(raw?.loadout, ""),
    ...(Number.isFinite(raw?.dragIndex) && raw.dragIndex >= 0 ? { dragIndex: Math.min(2000, raw.dragIndex) } : {}),
    radios: Array.isArray(raw?.radios) ? raw.radios.map((r: any): Radio => ({ name: str(r?.name, ""), freq: str(r?.freq, "") })) : d.radios,
    timingMode: raw?.timingMode === "tot" && tot ? "tot" : "takeoff",
    takeoffMin: num(raw?.takeoffMin, d.takeoffMin),
    totWaypointId: tot, totMin: num(raw?.totMin, d.totMin),
    waypoints: wps,
    ...(typeof raw?.dcsType === "string" ? { dcsType: raw.dcsType } : {}),
    ...(Number.isInteger(raw?.dcsGroupId) ? { dcsGroupId: raw.dcsGroupId } : {}),
    ...(typeof raw?.dcsCoalition === "string" ? { dcsCoalition: raw.dcsCoalition } : {}),
  };
}

/** Valida e normalizza un file di missione (v1 o v2). Lancia Error se non valido. */
export function parseMission(json: string): Mission {
  const raw = JSON.parse(json);
  if (!raw || typeof raw !== "object") throw new Error("File di missione non valido");
  const base = newMission();

  // v1: un solo volo con i parametri a livello di missione
  if (raw.version === 1) {
    if (!Array.isArray(raw.waypoints)) throw new Error("File di missione non valido");
    getAircraft(raw.aircraftId);
    return {
      ...base,
      name: str(raw.name, base.name),
      wind: Array.isArray(raw.wind) && raw.wind.length ? raw.wind : base.wind,
      flights: [parseFlight({ ...raw, callsign: undefined }, 0)],
    };
  }
  if (raw.version !== 2 || !Array.isArray(raw.flights)) throw new Error("File di missione non valido o di versione non supportata");

  const be: Bullseye | null = raw.bullseye && Number.isFinite(raw.bullseye.lat) && Number.isFinite(raw.bullseye.lon)
    ? { name: str(raw.bullseye.name, "BULLSEYE"), lat: raw.bullseye.lat, lon: raw.bullseye.lon, locked: raw.bullseye.locked === true } : null;
  const flights: Flight[] = raw.flights.map((f: any, i: number) => parseFlight(f, i));
  return {
    version: 2,
    name: str(raw.name, base.name),
    magVarDeg: Math.max(-90, Math.min(90, num(raw.magVarDeg, 0))),
    wind: Array.isArray(raw.wind) && raw.wind.length ? raw.wind : base.wind,
    bullseye: be,
    flights: flights.length ? flights : base.flights,
    threats: (Array.isArray(raw.threats) ? raw.threats : []).map((t: any, i: number): Threat => ({
      id: str(t?.id, newId("th")), name: str(t?.name, `THR${i + 1}`), kind: oneOf(t?.kind, THREAT_KINDS, "sam"),
      lat: num(t?.lat, 0), lon: num(t?.lon, 0), rangeNm: Math.max(0, num(t?.rangeNm, 20)), locked: t?.locked === true,
      ...(Number.isFinite(t?.opacity) ? { opacity: Math.max(0.05, Math.min(1, t.opacity)) } : {}),
      ...(Number.isFinite(t?.losAglFt) ? { losAglFt: Math.max(0, Math.min(90000, t.losAglFt)) } : {}),
      ...(Number.isFinite(t?.ceilingFt) && t.ceilingFt > 0 ? { ceilingFt: Math.min(90000, t.ceilingFt) } : {}),
    })),
    zones: (Array.isArray(raw.zones) ? raw.zones : []).map((z: any, i: number): Zone => ({
      id: str(z?.id, newId("zn")), name: str(z?.name, `ZONE${i + 1}`), kind: oneOf(z?.kind, ZONE_KINDS, "restricted"),
      points: (Array.isArray(z?.points) ? z.points : []).filter((p: any) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p: any) => [p[0], p[1]] as [number, number]),
      locked: z?.locked === true,
      ...(z?.open === true ? { open: true } : {}),
      opacity: Number.isFinite(z?.opacity) ? Math.max(0.05, Math.min(1, z.opacity)) : DEFAULT_ZONE_OPACITY,
      ...(Number.isFinite(z?.maxAltFt) && z.maxAltFt > 0 ? { maxAltFt: Math.min(90000, z.maxAltFt) } : {}),
    })).filter((z: Zone) => z.points.length >= (z.open ? 2 : 3)),
    drawings: parseDrawings(raw.drawings),
    holdings: parseHoldings(raw.holdings),
    points: (Array.isArray(raw.points) ? raw.points : []).filter((t: any) => Number.isFinite(t?.lat) && Number.isFinite(t?.lon)).map((t: any, i: number): MapPoint => ({
      id: str(t?.id, newId("pt")), name: str(t?.name, `PT${i + 1}`), kind: oneOf(t?.kind, POINT_KINDS, "other"), lat: t.lat, lon: t.lon,
      notes: str(t?.notes, ""), locked: t?.locked === true,
      ...(typeof t?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(t.color) ? { color: t.color.toLowerCase() } : {}),
    })),
    ...(parseWeather(raw.weather) ? { weather: parseWeather(raw.weather) } : {}),
    ...(parseDcsLink(raw.dcs) ? { dcs: parseDcsLink(raw.dcs) } : {}),
  };
}

/** Copia di un volo con nuovi identificatori (waypoint compresi). */
export function cloneFlight(f: Flight, index: number): Flight {
  const map = new Map<string, string>();
  const waypoints = f.waypoints.map((w) => { const id = newId("wp"); map.set(w.id, id); return { ...w, id }; });
  return {
    ...f, id: newId("fl"), callsign: `${f.callsign} (copia)`, color: FLIGHT_COLORS[index % FLIGHT_COLORS.length],
    radios: f.radios.map((r) => ({ ...r })), waypoints,
    totWaypointId: f.totWaypointId ? map.get(f.totWaypointId) ?? null : null,
  };
}
