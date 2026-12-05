import { describe, expect, it } from "vitest";
import example from "../../../docs/esempio-velivolo-grid.json?raw";
import { parseAircraftFile } from "./format";
import { gridFlow, isaFactor } from "./grid";
import { computeFuelPlan, fuelFlowDetail } from "../fuel";
import { newFlight, newWaypoint } from "../mission";
import { reloadAircraft } from "./index";
import { speedOfSoundKt } from "../speed";
import { kiasToTas } from "../atmosphere";

const prof = parseAircraftFile(example).profile!;
const g = prof.grid!;
/** KIAS che a quella quota dà il Mach voluto. */
const kiasForMach = (m: number, alt: number) => { let lo = 50, hi = 900; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; (kiasToTas(mid, alt) / speedOfSoundKt(alt) < m ? (lo = mid) : (hi = mid)); } return lo; };

describe("consumo a griglia", () => {
  it("l'esempio è valido e produce un profilo con griglia", () => { expect(prof).toBeDefined(); expect(g.groups.map((x) => x.di)).toEqual([0, 50, 100]); });
  it("nei nodi della griglia restituisce il valore della tabella", () => {
    const tbl = g.groups[0].weights[1].flow; // di 0, 26000 lb
    const r = gridFlow(g, 10000, kiasForMach(0.7, 10000), 26000, 0, 0);
    expect(r.flow).toBeCloseTo(tbl[1][1], -1); expect(r.clamped).toBe(false);
  });
  it("il drag index aumenta il consumo (interpolato tra 0 e 50)", () => {
    const k = kiasForMach(0.7, 20000);
    const a = gridFlow(g, 20000, k, 26000, 0, 0).flow, b = gridFlow(g, 20000, k, 26000, 25, 0).flow, c = gridFlow(g, 20000, k, 26000, 50, 0).flow;
    expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b); expect(b).toBeCloseTo((a + c) / 2, 0);
  });
  it("il peso maggiore aumenta il consumo", () => {
    const k = kiasForMach(0.7, 20000);
    expect(gridFlow(g, 20000, k, 24000, 0, 0).flow).toBeGreaterThan(gridFlow(g, 20000, k, 21000, 0, 0).flow);
  });
  it("fuori dai dati: valore del punto più vicino e segnalazione", () => {
    const r = gridFlow(g, 60000, kiasForMach(0.7, 40000), 26000, 0, 0);
    expect(r.clamped).toBe(true);
    expect(gridFlow(g, 10000, kiasForMach(0.7, 10000), 26000, 300, 0).clamped).toBe(true);
  });
  it("temperatura: dal file se presente, altrimenti √(T/T_isa); ISA = nessuna correzione", () => {
    expect(isaFactor(g, 20000, 0)).toBe(1);
    expect(isaFactor(g, 20000, 20)).toBeCloseTo(1.04, 5);
    expect(isaFactor(g, 20000, 10)).toBeCloseTo(1.02, 5);
    expect(isaFactor({ ...g, isa: undefined }, 20000, 15)).toBeCloseTo(Math.sqrt((248.5 + 15) / 248.5), 2);
  });
  it("piano di volo: drag index e temperatura incidono sul carburante, con avviso fuori dai dati", () => {
    reloadAircraft([{ source: "t.json", text: example }]);
    const f = newFlight(0); f.aircraftId = prof.id;
    f.waypoints = [newWaypoint(35, 36, 0), newWaypoint(35, 38, 1)].map((w) => ({ ...w, altFt: 20000, kias: Math.round(kiasForMach(0.7, 20000)) }));
    f.storesWeightLb = 0; f.startFuelLb = 7000;
    const base = computeFuelPlan(f, [], 0), draggy = computeFuelPlan({ ...f, dragIndex: 80 }, [], 0), hot = computeFuelPlan(f, [], 20);
    expect(draggy.legs[0].fuelLb).toBeGreaterThan(base.legs[0].fuelLb * 1.15);
    expect(hot.legs[0].fuelLb).toBeGreaterThan(base.legs[0].fuelLb * 1.03);
    expect(base.warnings.join(" ")).not.toMatch(/fuori dai dati/);
    expect(computeFuelPlan({ ...f, dragIndex: 500 }, [], 0).warnings.join(" ")).toMatch(/fuori dai dati/);
    reloadAircraft([]);
  });
});
