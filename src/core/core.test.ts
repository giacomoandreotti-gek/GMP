import { describe, expect, it } from "vitest";
import { distanceNm, initialBearing } from "./geo";
import { densityRatio, kiasToTas } from "./atmosphere";
import { windAt, windTriangle } from "./wind";
import { computeFuelPlan } from "./fuel";
import { newMission, parseMission, serializeMission } from "./mission";
import type { Mission, Waypoint } from "./types";

const wp = (id: string, lat: number, lon: number, alt = 20000, kias = 350, hold = 0): Waypoint =>
  ({ id, name: id, lat, lon, altFt: alt, kias, holdMin: hold });

describe("geo", () => {
  it("1 grado di latitudine = ~60 nm", () => {
    expect(distanceNm(0, 0, 1, 0)).toBeCloseTo(60, 0);
  });
  it("rotta verso est lungo l'equatore = 90", () => {
    expect(initialBearing(0, 0, 0, 1)).toBeCloseTo(90, 3);
  });
  it("rotta verso nord = 0", () => {
    expect(initialBearing(0, 0, 1, 0)).toBeCloseTo(0, 3);
  });
});

describe("atmosfera", () => {
  it("sigma a livello del mare = 1", () => expect(densityRatio(0)).toBeCloseTo(1, 4));
  it("sigma a 36089 ft ~ 0.2971", () => expect(densityRatio(36089)).toBeCloseTo(0.2971, 3));
  it("TAS > KIAS in quota", () => expect(kiasToTas(300, 30000)).toBeGreaterThan(450));
});

describe("vento", () => {
  it("vento in coda: GS = TAS + vento", () => {
    const r = windTriangle(90, 400, 270, 50); // vento DA ovest, volo verso est
    expect(r.gsKt).toBeCloseTo(450, 3);
    expect(r.headingTrue).toBeCloseTo(90, 3);
  });
  it("vento in prua: GS = TAS - vento", () => {
    expect(windTriangle(90, 400, 90, 50).gsKt).toBeCloseTo(350, 3);
  });
  it("vento al traverso da destra: prua corretta a destra", () => {
    const r = windTriangle(0, 400, 90, 40);
    expect(r.headingTrue).toBeGreaterThan(0);
    expect(r.headingTrue).toBeLessThan(10);
    expect(r.gsKt).toBeLessThan(400);
  });
  it("interpola per quota", () => {
    const w = windAt([{ altFt: 0, dirFromDeg: 270, speedKt: 10 }, { altFt: 10000, dirFromDeg: 270, speedKt: 30 }], 5000);
    expect(w.speedKt).toBeCloseTo(20, 3);
    expect(w.dirFromDeg).toBeCloseTo(270, 3);
  });
});

describe("carburante", () => {
  const base = (): Mission => ({
    ...newMission(),
    waypoints: [wp("A", 40, 40, 0, 0), wp("B", 40, 43, 20000), wp("C", 40, 46, 20000)],
  });

  it("senza waypoint non consuma", () => {
    const p = computeFuelPlan(newMission());
    expect(p.totalFuelUsedLb).toBe(0);
  });
  it("la distanza totale è la somma delle tratte", () => {
    const p = computeFuelPlan(base());
    expect(p.totalDistNm).toBeCloseTo(p.legs.reduce((s, l) => s + l.distNm, 0), 6);
  });
  it("il carburante residuo diminuisce lungo la rotta", () => {
    const p = computeFuelPlan(base());
    const f = p.perWaypoint.map((x) => x.fuelRemainingLb);
    expect(f[1]).toBeLessThan(f[0]);
    expect(f[2]).toBeLessThan(f[1]);
  });
  it("vento in prua aumenta il consumo", () => {
    const calm = computeFuelPlan(base());
    const m = base();
    m.wind = [{ altFt: 0, dirFromDeg: 90, speedKt: 60 }]; // volo verso est, vento da est
    const head = computeFuelPlan(m);
    expect(head.totalFuelUsedLb).toBeGreaterThan(calm.totalFuelUsedLb);
    expect(head.totalTimeMin).toBeGreaterThan(calm.totalTimeMin);
  });
  it("l'attesa consuma carburante e tempo", () => {
    const m = base();
    const noHold = computeFuelPlan(m);
    m.waypoints[2].holdMin = 10;
    const hold = computeFuelPlan(m);
    expect(hold.totalFuelUsedLb).toBeGreaterThan(noHold.totalFuelUsedLb);
    expect(hold.totalTimeMin - noHold.totalTimeMin).toBeCloseTo(10, 3);
  });
  it("segnala bingo e carburante insufficiente", () => {
    const m = base();
    m.startFuelLb = 1700;
    const p = computeFuelPlan(m);
    expect(p.warnings.length).toBeGreaterThan(0);
    expect(p.perWaypoint[p.perWaypoint.length - 1].status).not.toBe("ok");
  });
  it("più carburante a bordo = leggermente più consumo (peso)", () => {
    const light = base(); light.startFuelLb = 3000;
    const heavy = base(); heavy.startFuelLb = 7000;
    const l = computeFuelPlan(light), h = computeFuelPlan(heavy);
    const lUsed = l.legs.reduce((s, x) => s + x.fuelLb, 0);
    const hUsed = h.legs.reduce((s, x) => s + x.fuelLb, 0);
    expect(hUsed).toBeGreaterThan(lUsed);
  });
});

describe("missione", () => {
  it("serializza e rilegge senza perdite", () => {
    const m = { ...newMission(), waypoints: [wp("A", 41.1, 12.2), wp("B", 42, 13)] };
    const back = parseMission(serializeMission(m));
    expect(back.waypoints).toHaveLength(2);
    expect(back.waypoints[1].lat).toBe(42);
  });
  it("rifiuta file non validi", () => {
    expect(() => parseMission("{}")).toThrow();
    expect(() => parseMission('{"version":1,"waypoints":[],"aircraftId":"boh"}')).toThrow();
  });
});
