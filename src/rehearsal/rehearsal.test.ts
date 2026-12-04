import { describe, expect, it } from "vitest";
import { buildTrack, firstTakeoff, rehearsalFeatures, sampleTrack, trackRange } from "./rehearsal";
import { computeFuelPlan } from "../core/fuel";
import { newFlight, newWaypoint } from "../core/mission";

function mk(takeoffMin: number, hold = 0) {
  const f = newFlight(0);
  f.takeoffMin = takeoffMin; f.timingMode = "takeoff";
  f.waypoints = [newWaypoint(35, 36, 0, undefined, "takeoff"), newWaypoint(35, 37, 1, undefined, "target")];
  f.waypoints.forEach((w) => { w.altFt = 10000; w.kias = 350; });
  f.waypoints[1].holdMin = hold;
  return { flight: f, plan: computeFuelPlan(f, []) };
}

describe("rehearsal", () => {
  it("l'aereo parte dal primo waypoint, arriva all'ultimo e sparisce fuori dall'intervallo", () => {
    const v = mk(720);
    const tr = buildTrack(v.flight, v.plan, 720)!;
    expect(tr.startMin).toBe(720);
    const a = sampleTrack(tr, 720)!, z = sampleTrack(tr, tr.endMin)!;
    expect(a.lon).toBeCloseTo(36, 3); expect(z.lon).toBeCloseTo(37, 3);
    expect(sampleTrack(tr, 719)).toBeNull(); expect(sampleTrack(tr, tr.endMin + 1)).toBeNull();
  });
  it("a metà tempo è circa a metà strada, con prua verso est", () => {
    const v = mk(720); const tr = buildTrack(v.flight, v.plan, 720)!;
    const m = sampleTrack(tr, (tr.startMin + tr.endMin) / 2)!;
    expect(m.lon).toBeGreaterThan(36.4); expect(m.lon).toBeLessThan(36.6);
    expect(m.headingDeg).toBeGreaterThan(80); expect(m.headingDeg).toBeLessThan(100);
  });
  it("la sosta (hold) tiene l'aereo fermo sul waypoint", () => {
    const v = mk(720, 10); const tr = buildTrack(v.flight, v.plan, 720)!;
    const h = sampleTrack(tr, tr.endMin - 5)!;
    expect(h.hold).toBe(true); expect(h.lon).toBeCloseTo(37, 3);
  });
  it("orari continui oltre mezzanotte e intervallo complessivo", () => {
    const a = mk(23 * 60 + 50), b = mk(10);
    const s0 = firstTakeoff([a, b]);
    expect(s0).toBe(10);
    const tb = buildTrack(a.flight, a.plan, s0)!;
    expect(tb.startMin).toBe(23 * 60 + 50);
    const r = trackRange([buildTrack(a.flight, a.plan, s0)!, buildTrack(b.flight, b.plan, s0)!])!;
    expect(r[0]).toBe(10); expect(r[1]).toBeGreaterThan(23 * 60 + 50);
  });
  it("feature: etichette e filtro per volo", () => {
    const v = mk(720); const tr = buildTrack(v.flight, v.plan, 720)!;
    const t = tr.startMin + 3;
    expect(rehearsalFeatures([tr], t, "full")[0].properties?.label).toContain("10000 ft");
    expect(rehearsalFeatures([tr], t, "none")[0].properties?.label).toBe("");
    expect(rehearsalFeatures([tr], t, "full", "altro")).toHaveLength(0);
  });
});
