import { describe, expect, it } from "vitest";
import { convertSpeed, fmtSpeed, resolveSpeed, speedOfSoundKt, speedTas, tasToKias } from "./speed";
import { computeFuelPlan } from "./fuel";
import { newFlight, newWaypoint, parseMission } from "./mission";

describe("tipi di velocità", () => {
  it("Mach 1 al livello del mare ≈ 661 kt; a 36.000 ft ≈ 573 kt", () => {
    expect(speedOfSoundKt(0)).toBeCloseTo(661.5, 0); expect(Math.abs(speedOfSoundKt(36089) - 573.6)).toBeLessThan(0.5);
  });
  it("conversioni coerenti tra IAS, TAS e Mach", () => {
    const tas = speedTas("ias", 300, 20000);
    expect(tas).toBeGreaterThan(400);
    expect(Math.abs(tasToKias(tas, 20000) - 300)).toBeLessThan(0.5);
    expect(convertSpeed("ias", 300, "tas", 20000)).toBe(Math.round(tas));
    expect(convertSpeed("mach", 0.8, "tas", 30000)).toBe(Math.round(0.8 * speedOfSoundKt(30000)));
    expect(convertSpeed("tas", 500, "mach", 0)).toBeCloseTo(0.76, 2);
  });
  it("GS imposta: la ground speed resta quella chiesta con vento in coda o contro", () => {
    expect(resolveSpeed("gs", 400, 15000, 90, 270, 50).gsKt).toBe(400);   // vento in coda: TAS minore
    expect(resolveSpeed("gs", 400, 15000, 90, 270, 50).tasKt).toBeCloseTo(350, 0);
    expect(resolveSpeed("gs", 400, 15000, 90, 90, 50).tasKt).toBeCloseTo(450, 0); // vento contro: TAS maggiore
  });
  it("etichette", () => { expect(fmtSpeed("mach", 0.85)).toBe("M0.85"); expect(fmtSpeed(undefined, 350)).toBe("350 IAS"); expect(fmtSpeed("gs", 420)).toBe("420 GS"); });
});

describe("piano di volo con tipo di velocità", () => {
  const mk = (spd?: "ias" | "tas" | "gs" | "mach", v = 350) => {
    const f = newFlight(0);
    f.waypoints = [newWaypoint(35, 36, 0), newWaypoint(35, 38, 1)];
    f.waypoints.forEach((w) => { w.altFt = 25000; });
    f.waypoints[1].kias = v; if (spd) f.waypoints[1].spd = spd;
    return computeFuelPlan(f, []);
  };
  it("GS 400 kt su 98 NM ≈ 14,7 minuti; TAS 400 senza vento uguale", () => {
    const g = mk("gs", 400), t = mk("tas", 400);
    expect(g.legs[0].gsKt).toBeCloseTo(400, 0);
    expect(g.totalTimeMin).toBeCloseTo(t.totalTimeMin, 1);
  });
  it("Mach 0.8 a 25.000 ft è più veloce di IAS 350", () => {
    expect(mk("mach", 0.8).legs[0].gsKt).toBeGreaterThan(450);
    expect(mk("mach", 0.8).legs[0].tasKt).toBeCloseTo(0.8 * speedOfSoundKt(25000), 0);
  });
  it("il tipo di velocità sopravvive a salvataggio/caricamento", () => {
    const f = newFlight(0); f.waypoints = [newWaypoint(35, 36, 0), newWaypoint(35, 37, 1)]; f.waypoints[1].spd = "mach"; f.waypoints[1].kias = 0.85;
    const m = parseMission(JSON.stringify({ version: 2, name: "x", magVarDeg: 0, wind: [], flights: [f] }));
    expect(m.flights[0].waypoints[1]).toMatchObject({ spd: "mach", kias: 0.85 });
    expect(m.flights[0].waypoints[0].spd).toBeUndefined();
  });
});
