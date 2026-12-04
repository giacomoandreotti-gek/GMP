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
