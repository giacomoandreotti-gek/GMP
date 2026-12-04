import type { Flight, FuelPlan } from "./types";

const DAY = 1440;
const wrap = (m: number) => ((m % DAY) + DAY) % DAY;

/** "HH:MM" Zulu (con 'Z' opzionale). */
export function fmtClock(min: number): string {
  const t = Math.round(wrap(min));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}Z`;
}

/** Accetta "1230", "12:30", "12.30", "12:30Z". Restituisce minuti dalle 00:00 o null. */
export function parseClock(text: string): number | null {
  const m = /^\s*(\d{1,2})\s*[:.]?\s*(\d{2})\s*z?\s*$/i.exec(text);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

export interface FlightTimes {
  takeoffMin: number;
  /** Orari (minuti dalle 00:00 Z) per ogni waypoint. */
  clock: Map<string, number>;
  /** Orario di arrivo al waypoint TOT, se definito. */
  totClockMin: number | null;
  /** Scarto rispetto al TOT richiesto (minuti; positivo = in ritardo). Solo in modalità TOT con orario di decollo fissato non applicabile. */
  totDeltaMin: number | null;
  /** Moltiplicatore di velocità medio necessario per rispettare il TOT partendo all'ora di decollo indicata. */
  speedFactor: number | null;
}

/** Calcola gli orari di un volo dal piano di carburante/tempi. */
export function flightTimes(f: Flight, plan: FuelPlan): FlightTimes {
  const eta = new Map(plan.perWaypoint.map((p) => [p.id, p.etaMin]));
  const totEta = f.totWaypointId ? eta.get(f.totWaypointId) : undefined;
  const useTot = f.timingMode === "tot" && totEta !== undefined;
  const takeoffMin = useTot ? wrap(f.totMin - (totEta as number)) : wrap(f.takeoffMin);
  const clock = new Map<string, number>();
  for (const [id, e] of eta) clock.set(id, takeoffMin + e);

  let totClockMin: number | null = null, totDeltaMin: number | null = null, speedFactor: number | null = null;
  if (totEta !== undefined) {
    totClockMin = takeoffMin + totEta;
    // Scarto dal TOT richiesto: in modalità decollo si confronta con totMin, in modalità TOT è 0 per costruzione.
    let d = totClockMin - f.totMin;
    d = ((d + DAY / 2) % DAY + DAY) % DAY - DAY / 2;
    totDeltaMin = useTot ? 0 : d;
    const avail = f.totMin - takeoffMin;
    const wrapAvail = ((avail % DAY) + DAY) % DAY;
    // Per rispettare il TOT: tempo disponibile / tempo di volo previsto
    speedFactor = !useTot && wrapAvail > 0 && wrapAvail < DAY / 2 ? (totEta as number) / wrapAvail : null;
  }
  return { takeoffMin, clock, totClockMin, totDeltaMin, speedFactor };
}

export interface SyncRow { flightId: string; callsign: string; totClockMin: number; offsetMin: number }

/** Confronta i TOT dei voli: offset rispetto al primo volo che ne ha uno. */
export function syncReport(rows: { flight: Flight; times: FlightTimes }[]): SyncRow[] {
  const withTot = rows.filter((r) => r.times.totClockMin !== null);
  if (!withTot.length) return [];
  const ref = withTot[0].times.totClockMin as number;
  return withTot.map((r) => {
    let off = (r.times.totClockMin as number) - ref;
    off = ((off + DAY / 2) % DAY + DAY) % DAY - DAY / 2;
    return { flightId: r.flight.id, callsign: r.flight.callsign, totClockMin: wrap(r.times.totClockMin as number), offsetMin: off };
  });
}

/** Minuti prima del decollo: rullaggio (taxi) e avviamento motori (startup). */
export const TAXI_BEFORE_TAKEOFF_MIN = 10;
export const STARTUP_BEFORE_TAKEOFF_MIN = 30;
