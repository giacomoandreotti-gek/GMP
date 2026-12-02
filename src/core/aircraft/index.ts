import type { AircraftProfile } from "../types";
import { F16 } from "./f16";

export const AIRCRAFT: Record<string, AircraftProfile> = { [F16.id]: F16 };
export const DEFAULT_AIRCRAFT_ID = F16.id;

export function getAircraft(id: string): AircraftProfile {
  const a = AIRCRAFT[id];
  if (!a) throw new Error(`Velivolo sconosciuto: ${id}`);
  return a;
}

/** Interpolazione lineare del consumo di base (lb/h) per quota. */
export function baseFlow(profile: AircraftProfile, altFt: number): number {
  const t = profile.flowTable;
  if (altFt <= t[0].altFt) return t[0].lbPerHr;
  const last = t[t.length - 1];
  if (altFt >= last.altFt) return last.lbPerHr;
  let i = 0;
  while (t[i + 1].altFt < altFt) i++;
  const f = (altFt - t[i].altFt) / (t[i + 1].altFt - t[i].altFt);
  return t[i].lbPerHr + (t[i + 1].lbPerHr - t[i].lbPerHr) * f;
}
