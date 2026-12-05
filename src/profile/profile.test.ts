import { describe, expect, it } from "vitest";
import { ceil100, computeProfile } from "./profile";
import type { Waypoint } from "../core/types";

const wp = (id: string, lat: number, lon: number, altFt: number, altRef?: "agl"): Waypoint =>
  ({ id, name: id, kind: "route", lat, lon, altFt, altRef, kias: 350, holdMin: 0, locked: false } as unknown as Waypoint);

describe("profilo verticale", () => {
  it("ceil100", () => { expect(ceil100(1234)).toBe(1300); expect(ceil100(1200)).toBe(1200); });
  it("terreno piatto: MSA = suolo + margine, nessuna zona rossa", () => {
    const p = computeProfile([wp("a", 0, 0, 5000), wp("b", 0, 1, 5000)], () => 100)!;
    expect(p.totalNm).toBeGreaterThan(59);
    expect(p.legs[0].msaFt).toBe(ceil100(100 * 3.28084 + 1000));
    expect(p.red).toHaveLength(0);
  });
  it("montagna sotto la rotta genera zona rossa e MSA alta", () => {
    const p = computeProfile([wp("a", 0, 0, 3000), wp("b", 0, 1, 3000)], (_la, lo) => (lo > 0.4 && lo < 0.6 ? 1500 : 0))!;
    expect(p.red.length).toBe(1);
    expect(p.overallMsaFt).toBe(ceil100(1500 * 3.28084 + 1000));
  });
  it("AGL segue il terreno", () => {
    const p = computeProfile([wp("a", 0, 0, 500, "agl"), wp("b", 0, 1, 500, "agl")], () => 1000)!;
    expect(p.wps[0].altFt).toBeCloseTo(1000 * 3.28084 + 500, 0);
  });
  it("meno di 2 waypoint: null", () => { expect(computeProfile([wp("a", 0, 0, 1)], () => 0)).toBeNull(); });
});
