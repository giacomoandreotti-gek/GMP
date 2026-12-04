import { strFromU8, unzipSync, zipSync, type Zippable } from "fflate";
import type { Bullseye, Flight, Mission, Threat, ThreatKind, Waypoint, WpKind, Weather, WindLayer } from "../core/types";
import { DEFAULT_AIRCRAFT_ID } from "../core/aircraft";
import { FLIGHT_COLORS, defaultWeather, newId, newMission } from "../core/mission";
import { kiasToTas } from "../core/atmosphere";
import { windAt } from "../core/wind";
import { asTable, bytesOfLatin1, fromBytes, latin1, listOf, numOf, parseLua, serializeLua, strOf, toBytes, type LuaTable, type LuaValue } from "./lua";
import { dcsToLatLon, findTheatre, latLonToDcs, type Theatre } from "./theatres";

const FT_PER_M = 3.280839895;
const KT_PER_MS = 1.943844492;
const LB_PER_KG = 2.2046226218;
const MMHG_PER_HPA = 0.750061683;

export type Side = "blue" | "red" | "neutrals";
export interface MizAirGroup {
  groupId: number;
  name: string;
  side: Side;
  country: string;
  category: "plane" | "helicopter";
  type: string;
  units: number;
  /** Unità con slot giocatore (Client/Player). */
  players: number;
  points: number;
}

export interface MizFile {
  fileName: string;
  theatre: Theatre;
  files: Record<string, Uint8Array>;
  mission: LuaTable;
  dictionary: LuaTable | null;
  groups: MizAirGroup[];
  name: string;
}

export class MizError extends Error {}

/** Valore di una chiave del dizionario locale (DictKey_...), altrimenti il testo stesso. */
function tr(miz: { dictionary: LuaTable | null }, v: LuaValue | undefined): string {
  const s = strOf(v);
  if (s.startsWith("DictKey_") && miz.dictionary) return fromBytes(strOf(miz.dictionary[s], ""));
  return fromBytes(s);
}

function forEachAirGroup(mission: LuaTable, f: (g: LuaTable, side: Side, country: string, cat: "plane" | "helicopter") => void) {
  const coal = asTable(mission.coalition);
  if (!coal) return;
  for (const side of ["blue", "red", "neutrals"] as const) {
    const c = asTable(coal[side]);
    if (!c) continue;
    for (const cn of listOf(c.country)) for (const cat of ["plane", "helicopter"] as const) {
      const cc = asTable(cn[cat]);
      if (cc) for (const g of listOf(cc.group)) f(g, side, strOf(cn.name), cat);
    }
  }
}

export function readMiz(bytes: Uint8Array, fileName: string): MizFile {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new MizError("Il file non è un archivio .miz valido (zip)."); }
  if (!files["mission"]) throw new MizError("Nel .miz manca il file «mission».");
  let mission: LuaTable;
  try {
    const p = parseLua(latin1(files["mission"]));
    const t = asTable(p.value);
    if (p.name !== "mission" || !t) throw new Error("tabella mission assente");
    mission = t;
  } catch (e) { throw new MizError(`Impossibile leggere la missione: ${(e as Error).message}`); }

  let dictionary: LuaTable | null = null;
  const dictFile = files["l10n/DEFAULT/dictionary"];
  if (dictFile) { try { dictionary = asTable(parseLua(latin1(dictFile)).value); } catch { dictionary = null; } }

  const theatreName = files["theatre"] ? strFromU8(files["theatre"]).trim() : strOf(mission.theatre);
  const theatre = findTheatre(theatreName);
  if (!theatre) throw new MizError(`Teatro «${theatreName}» non ancora supportato: servono i suoi parametri di proiezione.`);

  const groups: MizAirGroup[] = [];
  forEachAirGroup(mission, (g, side, country, cat) => {
    const us = listOf(g.units);
    if (!us.length) return;
    groups.push({
      groupId: numOf(g.groupId), name: fromBytes(strOf(g.name)), side, country, category: cat, type: strOf(us[0].type),
      units: us.length, players: us.filter((u) => u.skill === "Client" || u.skill === "Player").length,
      points: listOf(asTable(g.route)?.points).length,
    });
  });
  const probe = { dictionary };
  const name = tr(probe, mission.sortie) || fileName.replace(/\.miz$/i, "");
  return { fileName, theatre, files, mission, dictionary, groups, name };
}

// ------------------------------------------------------------ conversioni

/** KTAS → KIAS (inverso di kiasToTas, per bisezione). */
export function tasToKias(tas: number, altFt: number): number {
  let lo = 0, hi = tas + 1;
  while (kiasToTas(hi, altFt) < tas) hi *= 2;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (kiasToTas(mid, altFt) < tas) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

const zuluMin = (localSec: number, tz: number) => (((localSec / 60 - tz * 60) % 1440) + 1440) % 1440;

const TAKEOFF = new Set(["TakeOff", "TakeOffParking", "TakeOffParkingHot", "TakeOffGround", "TakeOffGroundHot"]);
const LANDING = new Set(["Land", "LandingReFuAr"]);

function pointKind(pt: LuaTable, index: number): WpKind {
  const type = strOf(pt.type);
  if (TAKEOFF.has(type)) return "takeoff";
  if (LANDING.has(type)) return "landing";
  const tasks = listOf(asTable(asTable(pt.task)?.params)?.tasks);
  for (const t of tasks) {
    const id = strOf(t.id) === "ControlledTask" ? strOf(asTable(asTable(t.params)?.task)?.id) : strOf(t.id);
    if (id === "Orbit") return "cap";
    if (["Bombing", "CarpetBombing", "AttackGroup", "AttackUnit", "BombingRunway"].includes(id)) return "target";
  }
  return index === 0 ? "takeoff" : "steerpoint";
}

/** Raggi nominali (nm) per tipo di lanciatore: stime di pianificazione, non dati ufficiali. */
const THREAT_TABLE: { match: string; kind: ThreatKind; nm: number; label: string }[] = [
  { match: "s-125 ln", kind: "sam", nm: 19, label: "SA-3" }, { match: "sa-2 ln", kind: "sam", nm: 24, label: "SA-2" },
  { match: "s-75", kind: "sam", nm: 24, label: "SA-2" }, { match: "kub 2p25", kind: "sam", nm: 13, label: "SA-6" },
  { match: "buk", kind: "sam", nm: 19, label: "SA-11" }, { match: "s-300ps 5p85", kind: "sam", nm: 40, label: "SA-10" },
  { match: "osa 9a33", kind: "sam", nm: 5, label: "SA-8" }, { match: "strela-1 9p31", kind: "sam", nm: 2, label: "SA-9" },
  { match: "strela-10", kind: "sam", nm: 3, label: "SA-13" }, { match: "tor 9a331", kind: "sam", nm: 6, label: "SA-15" },
  { match: "2s6", kind: "sam", nm: 4, label: "SA-19" }, { match: "hawk ln", kind: "sam", nm: 22, label: "HAWK" },
  { match: "patriot ln", kind: "sam", nm: 43, label: "Patriot" }, { match: "nasams", kind: "sam", nm: 11, label: "NASAMS" },
  { match: "rapier", kind: "sam", nm: 4, label: "Rapier" }, { match: "roland", kind: "sam", nm: 4, label: "Roland" },
  { match: "chaparral", kind: "sam", nm: 5, label: "Chaparral" }, { match: "avenger", kind: "sam", nm: 3, label: "Avenger" },
  { match: "zsu-23-4", kind: "aaa", nm: 1.4, label: "ZSU-23-4" }, { match: "gepard", kind: "aaa", nm: 2, label: "Gepard" },
  { match: "vulcan", kind: "aaa", nm: 1.5, label: "Vulcan" }, { match: "zu-23", kind: "aaa", nm: 1.4, label: "ZU-23" },
  { match: "s-60", kind: "aaa", nm: 4, label: "S-60" },
];

export interface ImportOptions {
  groupIds: number[];
  /** Importa le minacce (lanciatori SAM/AAA) della coalizione indicata. */
  threatsOf: Side | null;
  weather: boolean;
}

export interface ImportResult { mission: Mission; notes: string[] }

export function importWeather(w: LuaTable): Weather {
  const d = defaultWeather();
  const clouds = asTable(w.clouds), fog = asTable(w.fog), vis = asTable(w.visibility), season = asTable(w.season);
  return {
    source: "dcs",
    qnhHpa: numOf(w.qnh, 760) / MMHG_PER_HPA,
    tempC: numOf(season?.temperature, d.tempC),
    visibilityM: numOf(vis?.distance, d.visibilityM),
    cloudPreset: strOf(clouds?.preset),
    cloudBaseFt: numOf(clouds?.base) * FT_PER_M,
    cloudThicknessFt: numOf(clouds?.thickness) * FT_PER_M,
    cloudDensity: numOf(clouds?.density),
    precip: numOf(clouds?.iprecptns),
    fogEnabled: w.enable_fog === true,
    fogVisibilityM: numOf(fog?.visibility),
    fogThicknessFt: numOf(fog?.thickness) * FT_PER_M,
    dustEnabled: w.enable_dust === true,
    dustVisibilityM: numOf(w.dust_density),
    turbulence: numOf(w.groundTurbulence),
  };
}

/** Vento DCS: tre strati (suolo, 2000 m, 8000 m); la direzione nel file è quella VERSO cui soffia, in GMP è quella DA cui soffia. */
export function importWind(w: LuaTable): WindLayer[] {
  const wind = asTable(w.wind);
  const layer = (key: string, altM: number): WindLayer => {
    const l = asTable(wind?.[key]);
    return { altFt: Math.round(altM * FT_PER_M), dirFromDeg: (((numOf(l?.dir) + 180) % 360) + 360) % 360, speedKt: Math.round(numOf(l?.speed) * KT_PER_MS * 10) / 10 };
  };
  return [layer("atGround", 0), layer("at2000", 2000), layer("at8000", 8000)];
}

function flightFromGroup(miz: MizFile, g: LuaTable, side: Side, index: number): Flight {
  const th = miz.theatre;
  const us = listOf(g.units);
  const u0 = us[0];
  const pts = listOf(asTable(g.route)?.points);
  const pay = asTable(u0.payload);
  const startTime = numOf(miz.mission.start_time) + numOf(g.start_time);

  const waypoints: Waypoint[] = pts.map((pt, i) => {
    const ll = dcsToLatLon(th, numOf(pt.x), numOf(pt.y));
    const altFt = Math.round(numOf(pt.alt) * FT_PER_M);
    const kind = pointKind(pt, i);
    const given = tr(miz, pt.name);
    return {
      id: newId("wp"),
      name: given || (kind === "takeoff" ? "DEP" : kind === "landing" ? "LND" : `WP${i}`),
      kind, lat: ll.lat, lon: ll.lon, altFt,
      kias: Math.max(80, Math.min(700, Math.round(tasToKias(numOf(pt.speed) * KT_PER_MS, altFt)))),
      holdMin: 0, locked: false, dcsIdx: i,
      ...(strOf(pt.alt_type) === "RADIO" ? { altRef: "agl" as const } : {}),
    };
  });
  const used = new Map<string, number>();
  for (const w of waypoints) { const n = (used.get(w.name) ?? 0) + 1; used.set(w.name, n); if (n > 1) w.name = `${w.name}${n}`; }
  if (waypoints.length > 1 && waypoints[0].kias <= 80) waypoints[0].kias = waypoints[1].kias;

  const loadoutParts: string[] = [];
  const pylons = asTable(pay?.pylons);
  if (pylons) for (const k of Object.keys(pylons).sort((a, b) => Number(a) - Number(b))) loadoutParts.push(`P${k}: ${strOf(asTable(pylons[k])?.CLSID)}`);
  if (pay) {
    const extra = [["gun", "cannone %"], ["chaff", "chaff"], ["flare", "flare"]] as const;
    for (const [k, label] of extra) if (typeof pay[k] === "number") loadoutParts.push(`${label} ${pay[k]}`);
  }

  const radios: { name: string; freq: string }[] = [];
  const freq = numOf(g.frequency);
  if (freq) radios.push({ name: numOf(g.modulation) === 1 ? "Gruppo FM" : "Gruppo AM", freq: String(freq) });
  const ch = asTable(listOf(u0.Radio)[0]?.channels);
  if (ch) {
    const seen = new Set<number>([freq]);
    for (const k of Object.keys(ch).sort((a, b) => Number(a) - Number(b))) {
      const v = Number(ch[k]);
      if (v && !seen.has(v) && radios.length < 12) { seen.add(v); radios.push({ name: `CH${k}`, freq: String(v) }); }
    }
  }
  if (!radios.length) radios.push({ name: "UHF", freq: "" });

  const base = newMission().flights[0];
  const fuelKg = numOf(pay?.fuel, 0);
  return {
    ...base,
    id: newId("fl"), callsign: fromBytes(strOf(g.name)), aircraftId: DEFAULT_AIRCRAFT_ID, count: us.length,
    color: FLIGHT_COLORS[index % FLIGHT_COLORS.length],
    startFuelLb: fuelKg > 0 ? Math.round(fuelKg * LB_PER_KG) : base.startFuelLb,
    loadout: loadoutParts.join("; "), radios,
    timingMode: "takeoff", takeoffMin: Math.round(zuluMin(startTime, th.tz)),
    totWaypointId: null, waypoints,
    dcsType: strOf(u0.type), dcsGroupId: numOf(g.groupId), dcsCoalition: side,
  };
}

/** Crea una missione GMP dai gruppi scelti. */
export function importFromMiz(miz: MizFile, opts: ImportOptions): ImportResult {
  const notes: string[] = [];
  const flights: Flight[] = [];
  let firstSide: Side | null = null;
  const want = new Set(opts.groupIds);
  forEachAirGroup(miz.mission, (g, side) => {
    if (!want.has(numOf(g.groupId))) return;
    firstSide ??= side;
    flights.push(flightFromGroup(miz, g, side, flights.length));
  });
  if (!flights.length) throw new MizError("Nessun volo selezionato.");

  const m = newMission();
  m.name = miz.name;
  m.flights = flights;
  const w = asTable(miz.mission.weather);
  if (w && opts.weather) { m.wind = importWind(w); m.weather = importWeather(w); }

  // bullseye della coalizione del primo volo
  const side = (firstSide ?? "blue") as Side;
  const bull = asTable(asTable(asTable(miz.mission.coalition)?.[side])?.bullseye);
  if (bull && (typeof bull.x === "number") && typeof bull.y === "number") {
    const ll = dcsToLatLon(miz.theatre, bull.x, bull.y);
    m.bullseye = { name: "BULLSEYE", lat: ll.lat, lon: ll.lon, locked: false } satisfies Bullseye;
  }

  if (opts.threatsOf) {
    const c = asTable(asTable(miz.mission.coalition)?.[opts.threatsOf]);
    for (const cn of listOf(c?.country)) for (const grp of listOf(asTable(cn.vehicle)?.group)) {
      const hit = listOf(grp.units).map((u) => ({ u, t: THREAT_TABLE.find((r) => strOf(u.type).toLowerCase().includes(r.match)) })).find((x) => x.t);
      if (!hit || !hit.t) continue;
      const ll = dcsToLatLon(miz.theatre, numOf(hit.u.x), numOf(hit.u.y));
      m.threats.push({ id: newId("th"), name: `${fromBytes(strOf(grp.name))} (${hit.t.label})`, kind: hit.t.kind, lat: ll.lat, lon: ll.lon, rangeNm: hit.t.nm, locked: false } satisfies Threat);
    }
    if (m.threats.length) notes.push(`${m.threats.length} minacce importate con raggi nominali approssimati: verificarli prima dell'uso.`);
  }

  m.dcs = {
    theatre: miz.theatre.id, fileName: miz.fileName,
    year: numOf(asTable(miz.mission.date)?.Year, 2000), month: numOf(asTable(miz.mission.date)?.Month, 1), day: numOf(asTable(miz.mission.date)?.Day, 1),
    startTimeSec: numOf(miz.mission.start_time),
  };
  if (!miz.theatre.verified) notes.push(`La proiezione del teatro ${miz.theatre.label} non è ancora verificata su un file reale: controllare le posizioni sulla mappa.`);
  notes.push("Le rotte DCS si leggono come velocità vera (TAS) e vengono convertite in KIAS; il consumo usa ancora il profilo F-16 stimato.");
  return { mission: m, notes };
}

// ------------------------------------------------------------ export

const templatePoint = (): LuaTable => ({
  action: "Turning Point", type: "Turning Point", alt_type: "BARO", ETA: 0, ETA_locked: false, speed_locked: true, formation_template: "",
  x: 0, y: 0, alt: 0, speed: 0,
  task: { id: "ComboTask", params: { tasks: {} } },
});

/**
 * Riscrive in una copia del .miz le rotte dei voli collegati (per groupId), il carburante e, se presente, il meteo.
 * I punti di decollo/atterraggio su aeroporto restano quelli originali; i punti nuovi diventano «Turning Point».
 */
export function exportToMiz(miz: MizFile, m: Mission): Uint8Array {
  const mission = structuredClone(miz.mission) as LuaTable;
  const th = miz.theatre;
  const byId = new Map<number, LuaTable>();
  forEachAirGroup(mission, (g) => byId.set(numOf(g.groupId), g));
  let touched = 0;

  for (const f of m.flights) {
    if (f.dcsGroupId === undefined) continue;
    const g = byId.get(f.dcsGroupId);
    if (!g) continue;
    const route = asTable(g.route) ?? (g.route = {}) as LuaTable;
    const orig = listOf(asTable(route.points));
    const out: LuaTable = Object.create(null);
    let firstShift: { dx: number; dy: number } | null = null;

    f.waypoints.forEach((w, i) => {
      const src = w.dcsIdx !== undefined ? orig[w.dcsIdx] : undefined;
      const pt: LuaTable = src ? structuredClone(src) : templatePoint();
      const onAirfield = src !== undefined && src.airdromeId !== undefined;
      if (!onAirfield) {
        const xy = latLonToDcs(th, w.lat, w.lon);
        if (i === 0 && src) firstShift = { dx: xy.x - numOf(src.x), dy: xy.y - numOf(src.y) };
        pt.x = Math.round(xy.x * 1000) / 1000; pt.y = Math.round(xy.y * 1000) / 1000;
        pt.alt = Math.round(w.altFt / FT_PER_M * 100) / 100;
        pt.alt_type = toBytes(w.altRef === "agl" ? "RADIO" : "BARO"); // DCS: RADIO = sopra il suolo
        if (i > 0 || !src) { pt.speed = Math.round(kiasToTas(w.kias, w.altFt) / KT_PER_MS * 1000) / 1000; pt.speed_locked = true; }
        if (w.name && !/^(WP|DEP|LND)/.test(w.name)) pt.name = toBytes(w.name);
      }
      out[String(i + 1)] = pt;
    });
    route.points = out;

    if (firstShift) {
      const { dx, dy } = firstShift as { dx: number; dy: number };
      g.x = numOf(g.x) + dx; g.y = numOf(g.y) + dy;
      for (const u of listOf(g.units)) { u.x = numOf(u.x) + dx; u.y = numOf(u.y) + dy; }
    }
    const kg = Math.round(f.startFuelLb / LB_PER_KG);
    for (const u of listOf(g.units)) { const p = asTable(u.payload); if (p && kg > 0) p.fuel = kg; }
    touched++;
  }

  if (m.weather) {
    const w = (asTable(mission.weather) ?? (mission.weather = {})) as LuaTable;
    const sub = (k: string) => (asTable(w[k]) ?? (w[k] = {})) as LuaTable;
    const wx = m.weather;
    w.qnh = Math.round(wx.qnhHpa * MMHG_PER_HPA * 10) / 10;
    sub("season").temperature = Math.round(wx.tempC);
    sub("visibility").distance = Math.round(wx.visibilityM);
    const c = sub("clouds");
    c.base = Math.round(wx.cloudBaseFt / FT_PER_M); c.thickness = Math.round(wx.cloudThicknessFt / FT_PER_M);
    c.density = wx.cloudDensity; c.iprecptns = wx.precip;
    if (wx.cloudPreset) c.preset = wx.cloudPreset;
    w.enable_fog = wx.fogEnabled;
    const fg = sub("fog"); fg.visibility = Math.round(wx.fogVisibilityM); fg.thickness = Math.round(wx.fogThicknessFt / FT_PER_M);
    w.enable_dust = wx.dustEnabled; w.dust_density = Math.round(wx.dustVisibilityM);
    w.groundTurbulence = wx.turbulence;
    const wind = sub("wind");
    for (const [key, altFt] of [["atGround", 0], ["at2000", 2000 * FT_PER_M], ["at8000", 8000 * FT_PER_M]] as const) {
      const l = windAt(m.wind, altFt);
      const slot = (asTable(wind[key]) ?? (wind[key] = {})) as LuaTable;
      slot.dir = Math.round(((l.dirFromDeg + 180) % 360));
      slot.speed = Math.round(l.speedKt / KT_PER_MS * 10) / 10;
    }
  }

  const files: Zippable = {};
  for (const [name, data] of Object.entries(miz.files)) files[name] = [data, { level: /\.(png|jpe?g|ogg|wav|zip)$/i.test(name) ? 0 : 6 }];
  files["mission"] = [bytesOfLatin1(serializeLua("mission", mission)), { level: 6 }];
  void touched;
  return zipSync(files);
}

export const countLinkedFlights = (m: Mission) => m.flights.filter((f) => f.dcsGroupId !== undefined).length;
export type { Weather };
