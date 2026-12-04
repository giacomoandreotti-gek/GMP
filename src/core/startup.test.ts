import { describe, expect, it } from "vitest";
import { STARTUP_BEFORE_TAKEOFF_MIN, TAXI_BEFORE_TAKEOFF_MIN, fmtClock } from "./timing";
describe("startup e taxi", () => {
  it("decollo 15:15Z → startup 14:45Z, taxi 15:05Z", () => {
    const t = 15 * 60 + 15;
    expect(fmtClock(t - STARTUP_BEFORE_TAKEOFF_MIN)).toBe("14:45Z");
    expect(fmtClock(t - TAXI_BEFORE_TAKEOFF_MIN)).toBe("15:05Z");
  });
  it("attraversa la mezzanotte", () => { expect(fmtClock(10 - STARTUP_BEFORE_TAKEOFF_MIN)).toBe("23:40Z"); });
});

import { parseMission, newZone, serializeMission, newMission } from "./mission";
describe("opacità", () => {
  it("nuova zona = 50%, salvataggio e rilettura conservano il valore, valori fuori scala limitati", () => {
    expect(newZone([[0, 0], [0, 1], [1, 1]], 1).opacity).toBe(0.5);
    const m = newMission();
    m.zones = [{ ...newZone([[0, 0], [0, 1], [1, 1]], 1), opacity: 0.8 }];
    m.threats = [{ id: "t", name: "T", kind: "sam", lat: 0, lon: 0, rangeNm: 5, locked: false, opacity: 3 }];
    const r = parseMission(serializeMission(m));
    expect(r.zones[0].opacity).toBe(0.8);
    expect(r.threats[0].opacity).toBe(1);
  });
  it("vecchie zone senza il campo ricevono 50%", () => {
    const raw = JSON.parse(serializeMission(newMission()));
    raw.zones = [{ id: "z", name: "Z", kind: "ops", points: [[0, 0], [0, 1], [1, 1]] }];
    expect(parseMission(JSON.stringify(raw)).zones[0].opacity).toBe(0.5);
  });
});

import { withMslAltitudes } from "./altref";
import { newFlight, newWaypoint } from "./mission";
describe("quota AGL", () => {
  it("converte AGL in MSL col suolo, lascia invariati gli MSL e il resto", () => {
    const f = newFlight(1);
    const a = { ...newWaypoint(35, 36, 0), altFt: 500, altRef: "agl" as const }, b = { ...newWaypoint(35, 36, 1), altFt: 20000 };
    f.waypoints = [a, b];
    const r = withMslAltitudes(f, { [a.id]: 1000 }); // 1000 m = 3280.84 ft
    expect(r.waypoints[0].altFt).toBeCloseTo(500 + 3280.84, 1);
    expect(r.waypoints[1].altFt).toBe(20000);
    expect(f.waypoints[0].altFt).toBe(500); // l'originale non cambia
    const g = { ...f, waypoints: [b] };
    expect(withMslAltitudes(g, {})).toBe(g); // nessun AGL: stesso oggetto
  });
  it("altRef si salva e rilegge; il default MSL non viene scritto", () => {
    const m = newMission(); m.flights[0].waypoints = [{ ...newWaypoint(35, 36, 0), altRef: "agl" as const }, newWaypoint(35.1, 36, 1)];
    const txt = serializeMission(m);
    const r = parseMission(txt);
    expect(r.flights[0].waypoints[0].altRef).toBe("agl");
    expect(r.flights[0].waypoints[1].altRef).toBeUndefined();
    expect(JSON.parse(txt).flights[0].waypoints[1].altRef).toBeUndefined();
  });
});
