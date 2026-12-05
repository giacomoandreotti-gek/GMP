import { describe, expect, it } from "vitest";
import { holdingPath, pathLengthNm, pointOnLoop, resolveHolding, newHolding, inboundCourse } from "./holding";
import { distanceNm } from "../core/geo";
import type { Flight, Waypoint } from "../core/types";

const wp = (id: string, lat: number, lon: number, hold = 0): Waypoint => ({ id, name: id, kind: "steerpoint", lat, lon, altFt: 20000, kias: 350, holdMin: hold, locked: false } as Waypoint);

describe("holding", () => {
  it("perimetro ≈ 2L + πW", () => {
    const p = holdingPath({ lat: 36, lon: 35 }, 90, 10, 5, true);
    expect(pathLengthNm(p)).toBeGreaterThan(2 * 10 + Math.PI * 5 - 0.5);
    expect(pathLengthNm(p)).toBeLessThan(2 * 10 + Math.PI * 5 + 0.5);
    expect(p[0]).toEqual(p[p.length - 1]);
  });
  it("virata a destra: tratto outbound a destra dell'inbound (inbound verso nord → outbound a est)", () => {
    const r = holdingPath({ lat: 36, lon: 35 }, 0, 10, 5, true), l = holdingPath({ lat: 36, lon: 35 }, 0, 10, 5, false);
    expect(Math.max(...r.map((x) => x[1]))).toBeGreaterThan(35.05);
    expect(Math.min(...r.map((x) => x[1]))).toBeGreaterThan(34.999);
    expect(Math.min(...l.map((x) => x[1]))).toBeLessThan(34.95);
  });
  it("il tratto inbound termina nel fix, a sud del fix", () => {
    const p = holdingPath({ lat: 36, lon: 35 }, 0, 10, 5, true);
    const start = p[p.length - 2];
    expect(distanceNm(start[0], start[1], 36, 35)).toBeCloseTo(10, 1);
    expect(start[0]).toBeLessThan(36);
  });
  it("pointOnLoop periodico", () => {
    const p = holdingPath({ lat: 36, lon: 35 }, 0, 10, 5, true), L = pathLengthNm(p);
    const a = pointOnLoop(p, 3), b = pointOnLoop(p, 3 + L);
    expect(a.lat).toBeCloseTo(b.lat, 5);
  });
  it("agganciato al waypoint: fix, durata e rotta automatica", () => {
    const f = { id: "f", waypoints: [wp("a", 35, 35), wp("b", 36, 35, 7)] } as Flight;
    const h = { ...newHolding(0, 0, 0), wpId: "b", autoCourse: true };
    const r = resolveHolding(h, [f]);
    expect(r.lat).toBe(36); expect(r.onStationMin).toBe(7); expect(r.inboundDeg).toBe(0);
    expect(inboundCourse(f.waypoints, 0)).toBe(0);
    expect(resolveHolding({ ...h, wpId: "zz" }, [f]).lat).toBe(0);
  });
});

import { buildTrack, sampleTrack } from "../rehearsal/rehearsal";
import { computeFuelPlan } from "../core/fuel";
import { newFlight } from "../core/mission";

describe("rehearsal sul racetrack", () => {
  it("durante la sosta l'aereo percorre il circuito", () => {
    const f = newFlight(0);
    f.waypoints = [wp("a", 35, 35), wp("b", 35.5, 35, 20)];
    const plan = computeFuelPlan(f, []);
    const loop = holdingPath({ lat: 35.5, lon: 35 }, 0, 10, 5, true);
    const tr = buildTrack(f, plan, 0, { b: loop })!;
    const hold = tr.segs.find((s) => s.hold)!;
    const a = sampleTrack(tr, hold.t0 + 2)!, b = sampleTrack(tr, hold.t0 + 6)!;
    expect(a.hold).toBe(true);
    expect(distanceNm(a.lat, a.lon, 35.5, 35)).toBeGreaterThan(0.5);
    expect(Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon)).toBeGreaterThan(0.01);
  });
});
