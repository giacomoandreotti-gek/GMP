import { describe, expect, it } from "vitest";
import { circlePolygon, destination, distanceNm, fromReference, initialBearing } from "./geo";
import { densityRatio, kiasToTas } from "./atmosphere";
import { windAt, windTriangle } from "./wind";
import { computeFuelPlan } from "./fuel";
import { newFlight, newMission, parseMission, serializeMission } from "./mission";
import type { Flight, Waypoint } from "./types";
import { flightTimes, fmtClock, parseClock, syncReport } from "./timing";
import { formatCoord, parseCoord } from "./coords";

const wp = (id: string, lat: number, lon: number, alt = 20000, kias = 350, hold = 0): Waypoint =>
  ({ id, name: id, kind: "steerpoint", lat, lon, altFt: alt, kias, holdMin: hold, locked: false });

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

describe("geo avanzata", () => {
  it("destination e distanza sono coerenti", () => {
    const p = destination(40, 10, 90, 100);
    expect(distanceNm(40, 10, p.lat, p.lon)).toBeCloseTo(100, 3);
    expect(initialBearing(40, 10, p.lat, p.lon)).toBeCloseTo(90, 0);
  });
  it("il cerchio ha raggio costante", () => {
    for (const [lon, lat] of circlePolygon(35, 36, 25, 16)) expect(distanceNm(35, 36, lat, lon)).toBeCloseTo(25, 3);
  });
  it("rotta e distanza dal bullseye", () => {
    const r = fromReference(0, 0, 1, 0);
    expect(r.brgDeg).toBeCloseTo(0, 3);
    expect(r.distNm).toBeCloseTo(60, 0);
  });
});

describe("carburante", () => {
  const base = (): Flight => ({
    ...newFlight(0),
    waypoints: [wp("A", 40, 40, 0, 0), wp("B", 40, 43, 20000), wp("C", 40, 46, 20000)],
  });
  const calm = [{ altFt: 0, dirFromDeg: 0, speedKt: 0 }];

  it("senza waypoint non consuma", () => {
    expect(computeFuelPlan(newFlight(0), calm).totalFuelUsedLb).toBe(0);
  });
  it("la distanza totale è la somma delle tratte", () => {
    const p = computeFuelPlan(base(), calm);
    expect(p.totalDistNm).toBeCloseTo(p.legs.reduce((s, l) => s + l.distNm, 0), 6);
  });
  it("il carburante residuo diminuisce lungo la rotta", () => {
    const f = computeFuelPlan(base(), calm).perWaypoint.map((x) => x.fuelRemainingLb);
    expect(f[1]).toBeLessThan(f[0]);
    expect(f[2]).toBeLessThan(f[1]);
  });
  it("vento in prua aumenta il consumo", () => {
    const head = computeFuelPlan(base(), [{ altFt: 0, dirFromDeg: 90, speedKt: 60 }]); // volo verso est, vento da est
    const c = computeFuelPlan(base(), calm);
    expect(head.totalFuelUsedLb).toBeGreaterThan(c.totalFuelUsedLb);
    expect(head.totalTimeMin).toBeGreaterThan(c.totalTimeMin);
  });
  it("l'attesa consuma carburante e tempo", () => {
    const f = base();
    const noHold = computeFuelPlan(f, calm);
    f.waypoints[2].holdMin = 10;
    const hold = computeFuelPlan(f, calm);
    expect(hold.totalFuelUsedLb).toBeGreaterThan(noHold.totalFuelUsedLb);
    expect(hold.totalTimeMin - noHold.totalTimeMin).toBeCloseTo(10, 3);
  });
  it("segnala bingo e carburante insufficiente", () => {
    const f = base(); f.startFuelLb = 1700;
    const p = computeFuelPlan(f, calm);
    expect(p.warnings.length).toBeGreaterThan(0);
    expect(p.perWaypoint[p.perWaypoint.length - 1].status).not.toBe("ok");
  });
  it("più carburante a bordo = leggermente più consumo (peso)", () => {
    const light = base(); light.startFuelLb = 3000;
    const heavy = base(); heavy.startFuelLb = 7000;
    const sum = (f: Flight) => computeFuelPlan(f, calm).legs.reduce((s, x) => s + x.fuelLb, 0);
    expect(sum(heavy)).toBeGreaterThan(sum(light));
  });
});

describe("tempi", () => {
  const flight = (): Flight => ({ ...newFlight(0), waypoints: [wp("A", 40, 40, 0, 0), wp("B", 40, 43, 20000), wp("C", 40, 46, 20000)] });
  const calm = [{ altFt: 0, dirFromDeg: 0, speedKt: 0 }];

  it("formatta e legge gli orari Zulu", () => {
    expect(fmtClock(12 * 60 + 5)).toBe("12:05Z");
    expect(fmtClock(-10)).toBe("23:50Z");
    expect(parseClock("1230")).toBe(750);
    expect(parseClock("12:30Z")).toBe(750);
    expect(parseClock("25:00")).toBeNull();
    expect(parseClock("boh")).toBeNull();
  });
  it("in modalità decollo gli orari seguono il decollo", () => {
    const f = flight(); f.takeoffMin = 600;
    const plan = computeFuelPlan(f, calm);
    const t = flightTimes(f, plan);
    expect(t.takeoffMin).toBe(600);
    expect(t.clock.get("A")).toBe(600);
    expect(t.clock.get("C")).toBeCloseTo(600 + plan.totalTimeMin, 6);
  });
  it("in modalità TOT il decollo si ricava e il TOT è rispettato", () => {
    const f = flight(); f.timingMode = "tot"; f.totWaypointId = "C"; f.totMin = 14 * 60;
    const plan = computeFuelPlan(f, calm);
    const t = flightTimes(f, plan);
    expect(t.takeoffMin).toBeCloseTo(14 * 60 - plan.totalTimeMin, 6);
    expect(t.totClockMin).toBeCloseTo(14 * 60, 6);
    expect(t.totDeltaMin).toBe(0);
  });
  it("scarto dal TOT e fattore di velocità quando il decollo è fisso", () => {
    const f = flight(); f.totWaypointId = "C"; f.takeoffMin = 600;
    const plan = computeFuelPlan(f, calm);
    f.totMin = 600 + plan.totalTimeMin - 5; // si vuole arrivare 5 min prima
    const t = flightTimes(f, plan);
    expect(t.totDeltaMin).toBeCloseTo(5, 6); // in ritardo di 5 minuti
    expect(t.speedFactor!).toBeGreaterThan(1);
    expect(t.speedFactor!).toBeCloseTo(plan.totalTimeMin / (plan.totalTimeMin - 5), 6);
  });
  it("sincronizzazione tra voli", () => {
    const a = flight(); a.timingMode = "tot"; a.totWaypointId = "C"; a.totMin = 14 * 60;
    const b = flight(); b.timingMode = "tot"; b.totWaypointId = "C"; b.totMin = 14 * 60 + 3;
    const c = flight(); // senza TOT
    const rows = [a, b, c].map((f) => ({ flight: f, times: flightTimes(f, computeFuelPlan(f, calm)) }));
    const r = syncReport(rows);
    expect(r).toHaveLength(2);
    expect(r[0].offsetMin).toBe(0);
    expect(r[1].offsetMin).toBeCloseTo(3, 6);
  });
});

describe("coordinate", () => {
  const lat = 37.202345, lon = 32.523789;
  it("formati", () => {
    expect(formatCoord(lat, lon, "dec")).toBe("37.20235, 32.52379");
    expect(formatCoord(lat, lon, "ddm")).toBe("N 37°12.141' E 032°31.427'");
    expect(formatCoord(lat, lon, "dms")).toBe("N37°12'08.4\" E032°31'25.6\"");
    expect(formatCoord(-33.5, -70.25, "ddm")).toBe("S 33°30.000' W 070°15.000'");
  });
  it("MGRS di (0,0)", () => {
    expect(formatCoord(0, 0, "mgrs").replace(/\s/g, "")).toBe("31NAA6602100000");
  });
  it("andata e ritorno in tutti i formati", () => {
    for (const [la, lo] of [[lat, lon], [-33.8688, 151.2093], [64.1466, -21.9426], [0.0001, -0.0001]]) {
      for (const [fmt, tol] of [["dec", 1e-5], ["ddm", 1e-4], ["dms", 1e-3], ["mgrs", 2e-5]] as const) {
        const back = parseCoord(formatCoord(la, lo, fmt));
        expect(back, `${fmt} ${la},${lo}`).not.toBeNull();
        expect(Math.abs(back!.lat - la)).toBeLessThan(tol);
        expect(Math.abs(back!.lon - lo)).toBeLessThan(tol);
      }
    }
  });
  it("legge scritture libere", () => {
    expect(parseCoord("37.5 -122.25")).toEqual({ lat: 37.5, lon: -122.25 });
    expect(parseCoord("37°30'N 122°15'W")).toEqual({ lat: 37.5, lon: -122.25 });
    expect(parseCoord("N37 30.000 W122 15.000")).toEqual({ lat: 37.5, lon: -122.25 });
    expect(parseCoord("s 10 30 e 20")).toEqual({ lat: -10.5, lon: 20 });
  });
  it("rifiuta il non valido", () => {
    expect(parseCoord("")).toBeNull();
    expect(parseCoord("ciao")).toBeNull();
    expect(parseCoord("95, 10")).toBeNull();
    expect(parseCoord("N 37 75 E 20 0")).toBeNull();
  });
});

describe("missione", () => {
  it("serializza e rilegge senza perdite", () => {
    const m = newMission();
    m.flights[0].waypoints = [wp("A", 41.1, 12.2), wp("B", 42, 13)];
    m.bullseye = { name: "BULL", lat: 36, lon: 35, locked: true };
    m.threats = [{ id: "t1", name: "SA-6", kind: "sam", lat: 35, lon: 36, rangeNm: 13, locked: true }];
    m.zones = [{ id: "z1", name: "Z", kind: "restricted", points: [[1, 1], [1, 2], [2, 2]], locked: true }];
    const back = parseMission(serializeMission(m));
    expect(back.flights[0].waypoints[1].lat).toBe(42);
    expect(back.bullseye?.name).toBe("BULL");
    expect(back.threats[0].rangeNm).toBe(13);
    expect(back.zones[0].points).toHaveLength(3);
    expect([back.bullseye?.locked, back.threats[0].locked, back.zones[0].locked, back.flights[0].waypoints[0].locked]).toEqual([true, true, true, false]);
  });
  it("i file senza campo locked si aprono sbloccati", () => {
    const m = newMission();
    m.flights[0].waypoints = [wp("A", 1, 2)];
    const raw = JSON.parse(serializeMission(m));
    delete raw.flights[0].waypoints[0].locked;
    expect(parseMission(JSON.stringify(raw)).flights[0].waypoints[0].locked).toBe(false);
  });
  it("migra i file v1 (un solo volo)", () => {
    const v1 = JSON.stringify({ version: 1, name: "Vecchia", aircraftId: "f16c", startFuelLb: 6000,
      bingoLb: 1500, jokerLb: 2200, wind: [{ altFt: 0, dirFromDeg: 270, speedKt: 10 }],
      waypoints: [{ id: "a", name: "DEP", lat: 1, lon: 2, altFt: 0, kias: 350, holdMin: 0 },
        { id: "b", name: "X", lat: 1.5, lon: 2, altFt: 10000, kias: 350, holdMin: 0 },
        { id: "c", name: "LND", lat: 2, lon: 2, altFt: 0, kias: 300, holdMin: 0 }] });
    const m = parseMission(v1);
    expect(m.version).toBe(2);
    expect(m.flights).toHaveLength(1);
    expect(m.flights[0].startFuelLb).toBe(6000);
    expect(m.flights[0].waypoints.map((w) => w.kind)).toEqual(["takeoff", "steerpoint", "landing"]);
    expect(m.wind[0].speedKt).toBe(10);
  });
  it("scarta le zone con meno di 3 punti e un TOT che punta a un waypoint inesistente", () => {
    const m = newMission();
    m.flights[0].timingMode = "tot"; m.flights[0].totWaypointId = "inesistente";
    m.zones = [{ id: "z", name: "Z", kind: "ops", points: [[0, 0], [1, 1]], locked: false }];
    const back = parseMission(serializeMission(m));
    expect(back.zones).toHaveLength(0);
    expect(back.flights[0].timingMode).toBe("takeoff");
  });
  it("rifiuta file non validi", () => {
    expect(() => parseMission("{}")).toThrow();
    expect(() => parseMission('{"version":1,"waypoints":[],"aircraftId":"boh"}')).toThrow();
  });
});

describe("punti catalogati: salvataggio", () => {
  it("round trip con categoria, colore, note e blocco; i file vecchi si aprono senza punti", () => {
    const m = newMission();
    m.points = [{ id: "p1", name: "IP-A", kind: "nav", lat: 40, lon: 10, notes: "n", color: "#112233", locked: true }];
    const back = parseMission(serializeMission(m));
    expect(back.points).toEqual(m.points);
    const old = JSON.parse(serializeMission(newMission())); delete old.points;
    expect(parseMission(JSON.stringify(old)).points).toEqual([]);
  });
  it("scarta punti senza coordinate, categoria sconosciuta diventa «altro», colore non valido ignorato", () => {
    const m = JSON.parse(serializeMission(newMission()));
    m.points = [{ lat: "x", lon: 1 }, { id: "a", name: "A", kind: "boh", lat: 1, lon: 2, color: "rosso" }];
    const back = parseMission(JSON.stringify(m));
    expect(back.points).toHaveLength(1);
    expect(back.points[0]).toMatchObject({ kind: "other", locked: false });
    expect(back.points[0].color).toBeUndefined();
  });
});
