import type { Flight } from "./types";

const FT_PER_M = 3.280839895;

/** Copia del volo con le quote AGL convertite in MSL (suolo + quota): serve ai calcoli di carburante e tempi. Senza dato del suolo si assume 0 m. */
export function withMslAltitudes(f: Flight, groundM: Record<string, number>): Flight {
  if (!f.waypoints.some((w) => w.altRef === "agl")) return f;
  return { ...f, waypoints: f.waypoints.map((w) => (w.altRef === "agl" ? { ...w, altFt: w.altFt + (groundM[w.id] ?? 0) * FT_PER_M } : w)) };
}
