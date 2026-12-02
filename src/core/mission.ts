import type { Mission, Waypoint } from "./types";
import { DEFAULT_AIRCRAFT_ID, getAircraft } from "./aircraft";

let counter = 0;
export const newId = () => `wp${Date.now().toString(36)}${(counter++).toString(36)}`;

export function newMission(): Mission {
  const p = getAircraft(DEFAULT_AIRCRAFT_ID);
  return {
    version: 1,
    name: "Nuova missione",
    aircraftId: p.id,
    startFuelLb: p.internalFuelLb,
    storesWeightLb: 0,
    startupTaxiLb: p.defaultStartupTaxiLb,
    takeoffLb: p.defaultTakeoffLb,
    bingoLb: 1500,
    jokerLb: 2200,
    wind: [{ altFt: 0, dirFromDeg: 0, speedKt: 0 }],
    waypoints: [],
  };
}

export function newWaypoint(lat: number, lon: number, index: number, prev?: Waypoint): Waypoint {
  return {
    id: newId(),
    name: index === 0 ? "DEP" : `WP${index}`,
    lat, lon,
    altFt: prev?.altFt ?? 0,
    kias: prev?.kias ?? 350,
    holdMin: 0,
  };
}

export function serializeMission(m: Mission): string {
  return JSON.stringify(m, null, 2);
}

/** Valida e normalizza un file di missione. Lancia Error se non valido. */
export function parseMission(json: string): Mission {
  const raw = JSON.parse(json);
  if (!raw || raw.version !== 1 || !Array.isArray(raw.waypoints)) {
    throw new Error("File di missione non valido o di versione non supportata");
  }
  getAircraft(raw.aircraftId);
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const base = newMission();
  return {
    version: 1,
    name: typeof raw.name === "string" ? raw.name : base.name,
    aircraftId: raw.aircraftId,
    startFuelLb: num(raw.startFuelLb, base.startFuelLb),
    storesWeightLb: num(raw.storesWeightLb, 0),
    startupTaxiLb: num(raw.startupTaxiLb, base.startupTaxiLb),
    takeoffLb: num(raw.takeoffLb, base.takeoffLb),
    bingoLb: num(raw.bingoLb, base.bingoLb),
    jokerLb: num(raw.jokerLb, base.jokerLb),
    wind: Array.isArray(raw.wind) && raw.wind.length ? raw.wind : base.wind,
    waypoints: raw.waypoints.map((w: any, i: number): Waypoint => ({
      id: typeof w.id === "string" ? w.id : newId(),
      name: typeof w.name === "string" ? w.name : `WP${i}`,
      lat: num(w.lat, 0), lon: num(w.lon, 0),
      altFt: num(w.altFt, 0), kias: num(w.kias, 350), holdMin: num(w.holdMin, 0),
    })),
  };
}
