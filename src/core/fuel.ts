import type { Flight, FuelPlan, FuelStatus, LegResult, WaypointFuel, WindLayer } from "./types";
import { distanceNm, initialBearing } from "./geo";
import { resolveSpeed } from "./speed";
import { windAt, windTriangle } from "./wind";
import { baseFlow, aircraftOrDefault } from "./aircraft";
import type { AircraftProfile } from "./types";

const SEGMENTS_PER_LEG = 8; // il peso (quindi il consumo) cambia lungo la tratta
const ALT_EPS_FT = 300;

/**
 * Consumo in lb/h. Modello: consumo di base per quota (tabella),
 * scalato col quadrato della velocità indicata (resistenza ~ CAS^2 e
 * TSFC circa costante) e col peso istantaneo.
 */
export function fuelFlowLbHr(
  p: AircraftProfile, altFt: number, kias: number, grossWeightLb: number, phase: "level" | "climb" | "descent",
): number {
  const speedFactor = Math.min(2.2, Math.max(0.5, (kias / p.refKias) ** 2));
  const weightFactor =
    1 + p.weightSensitivity * ((grossWeightLb - p.refGrossWeightLb) / (0.1 * p.refGrossWeightLb));
  const phaseFactor =
    phase === "climb" ? p.climbFlowFactor : phase === "descent" ? p.descentFlowFactor : 1;
  return baseFlow(p, altFt) * speedFactor * weightFactor * phaseFactor * p.calibration;
}

function statusFor(fuel: number, m: Flight): FuelStatus {
  if (fuel <= 0) return "empty";
  if (fuel <= m.bingoLb) return "bingo";
  if (fuel <= m.jokerLb) return "joker";
  return "ok";
}

export function computeFuelPlan(m: Flight, wind: WindLayer[]): FuelPlan {
  const p = aircraftOrDefault(m.aircraftId);
  const wps = m.waypoints;
  const warnings: string[] = [];
  const legs: LegResult[] = [];
  const perWaypoint: WaypointFuel[] = [];

  if (m.startFuelLb > p.internalFuelLb) {
    warnings.push(
      `Carburante iniziale (${Math.round(m.startFuelLb)} lb) oltre la capacità interna ` +
        `(${p.internalFuelLb} lb): ok solo con serbatoi esterni.`,
    );
  }

  let fuel = m.startFuelLb - m.startupTaxiLb - m.takeoffLb;
  let t = 0;
  let totalDist = 0;
  const empty = p.emptyWeightLb + m.storesWeightLb;

  if (wps.length === 0) {
    return { legs, perWaypoint, totalDistNm: 0, totalTimeMin: 0, totalFuelUsedLb: 0, landingFuelLb: fuel, warnings };
  }
  perWaypoint.push({ id: wps[0].id, etaMin: 0, fuelRemainingLb: fuel, status: statusFor(fuel, m) });

  for (let i = 0; i < wps.length - 1; i++) {
    const a = wps[i], b = wps[i + 1];
    const dist = distanceNm(a.lat, a.lon, b.lat, b.lon);
    const course = initialBearing(a.lat, a.lon, b.lat, b.lon);
    const dAlt = b.altFt - a.altFt;
    const phase = dAlt > ALT_EPS_FT ? "climb" : dAlt < -ALT_EPS_FT ? "descent" : "level";

    let legFuel = 0, legTime = 0, tasSum = 0, gsSum = 0, hdgSum = 0;
    let wDirLast = 0, wKtLast = 0;
    for (let s = 0; s < SEGMENTS_PER_LEG; s++) {
      const f = (s + 0.5) / SEGMENTS_PER_LEG;
      const alt = a.altFt + dAlt * f;
      const w = windAt(wind, alt);
      const sp = resolveSpeed(b.spd, b.kias, alt, course, w.dirFromDeg, w.speedKt);
      const tas = sp.tasKt;
      const tri = { headingTrue: sp.headingTrue, gsKt: sp.gsKt, windExceedsTas: sp.windExceedsTas };
      if (tri.windExceedsTas && s === 0) {
        warnings.push(`Tratta ${a.name} → ${b.name}: vento superiore alla TAS, risultato non affidabile.`);
      }
      const segHr = dist / SEGMENTS_PER_LEG / tri.gsKt;
      const gross = empty + Math.max(0, fuel - legFuel);
      legFuel += fuelFlowLbHr(p, alt, sp.kiasEq, gross, phase) * segHr;
      legTime += segHr * 60;
      tasSum += tas; gsSum += tri.gsKt; hdgSum += tri.headingTrue;
      wDirLast = w.dirFromDeg; wKtLast = w.speedKt;
    }
    fuel -= legFuel;
    t += legTime;

    let holdFuel = 0;
    if (b.holdMin > 0) {
      const gross = empty + Math.max(0, fuel);
      holdFuel = fuelFlowLbHr(p, b.altFt, p.loiterKias, gross, "level") * (b.holdMin / 60);
      fuel -= holdFuel;
      t += b.holdMin;
    }

    totalDist += dist;
    legs.push({
      fromId: a.id, toId: b.id, distNm: dist, courseTrue: course,
      headingTrue: hdgSum / SEGMENTS_PER_LEG,
      tasKt: tasSum / SEGMENTS_PER_LEG, gsKt: gsSum / SEGMENTS_PER_LEG,
      timeMin: legTime, fuelLb: legFuel, holdMin: b.holdMin, holdFuelLb: holdFuel,
      windDirFrom: wDirLast, windKt: wKtLast,
    });
    perWaypoint.push({ id: b.id, etaMin: t, fuelRemainingLb: fuel, status: statusFor(fuel, m) });
  }

  const used = m.startFuelLb - fuel;
  if (fuel <= 0) warnings.push("Carburante insufficiente: l'aereo resta a secco prima dell'ultimo waypoint.");
  else if (fuel <= m.bingoLb) warnings.push("Atterraggio sotto il livello BINGO.");
  else if (fuel <= m.jokerLb) warnings.push("Atterraggio sotto il livello JOKER.");

  return {
    legs, perWaypoint, totalDistNm: totalDist, totalTimeMin: t,
    totalFuelUsedLb: used, landingFuelLb: fuel, warnings,
  };
}
