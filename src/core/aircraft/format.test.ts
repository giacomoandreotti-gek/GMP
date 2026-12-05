import { describe, expect, it } from "vitest";
import f16 from "../../../aircraft/f16c.json?raw";
import { parseAircraftFile } from "./format";
import { AIRCRAFT, aircraftOrDefault, getAircraft, hasAircraft, loadAircraftTexts, reloadAircraft } from "./index";


describe("formato velivolo", () => {
  it("il file F-16 è valido e riproduce i valori storici", () => {
    const r = parseAircraftFile(f16);
    expect(r.errors).toEqual([]);
    const p = r.profile!;
    expect(p.id).toBe("f16c");
    expect(p.flowTable[0]).toEqual({ altFt: 0, lbPerHr: 7000 });
    expect(p.refKias).toBe(350); expect(p.refGrossWeightLb).toBe(26000); expect(p.weightSensitivity).toBe(0.12);
    expect(p.climbFlowFactor).toBe(1.6); expect(p.descentFlowFactor).toBe(0.45); expect(p.loiterKias).toBe(300);
    expect(p.defaultStartupTaxiLb).toBe(450); expect(p.defaultTakeoffLb).toBe(900); expect(p.internalFuelLb).toBe(7000); expect(p.approximate).toBe(true);
  });
  it("segnala gli errori in italiano e rifiuta il file", () => {
    const bad = JSON.parse(f16); bad.cruise.flowTable = [{ altFt: 10000, lbPerHr: 5 }, { altFt: 0, lbPerHr: 7 }]; bad.id = "F 16";
    const r = parseAircraftFile(JSON.stringify(bad));
    expect(r.profile).toBeUndefined();
    expect(r.errors.join(" ")).toMatch(/id/); expect(r.errors.join(" ")).toMatch(/crescente/);
    expect(parseAircraftFile("{non json").errors[0]).toMatch(/JSON/);
    expect(parseAircraftFile(JSON.stringify({ ...JSON.parse(f16), format: 2 })).errors[0]).toMatch(/format/);
  });
  it("modello grid: validato e convertito in profilo con griglia", () => {
    const g = JSON.parse(f16); g.id = "demo";
    g.cruise = { model: "grid", speedAxis: { type: "mach", values: [0.5, 0.8] }, altAxis: [0, 20000],
      slices: [{ di: 0, weightLb: 24000, flow: [[8000, 9000], [5000, 6000]] }], isaCorrection: { devC: [-20, 0, 20], factor: [0.97, 1, 1.04] } };
    const ok = parseAircraftFile(JSON.stringify(g));
    expect(ok.errors).toEqual([]); expect(ok.file?.cruise.model).toBe("grid"); expect(ok.profile?.grid?.groups.length).toBe(1); expect(ok.warnings).toEqual([]);
    g.cruise.slices[0].flow = [[1, 2]];
    expect(parseAircraftFile(JSON.stringify(g)).errors.join(" ")).toMatch(/righe/);
  });
  it("registro: il file incorporato c'è, un file utente con lo stesso id lo sostituisce, un id mancante ripiega sul default", () => {
    expect(hasAircraft("f16c")).toBe(true);
    const mine = JSON.parse(f16); mine.name = "F-16C mio"; mine.cruise.flowTable[0].lbPerHr = 7777;
    reloadAircraft([{ source: "utente/f16c.json", text: JSON.stringify(mine) }, { source: "utente/rotto.json", text: "{" }]);
    expect(getAircraft("f16c").flowTable[0].lbPerHr).toBe(7777);
    expect(aircraftOrDefault("boh").id).toBe("f16c");
    expect(() => getAircraft("boh")).toThrow();
    reloadAircraft([]);
    expect(AIRCRAFT.f16c.flowTable[0].lbPerHr).toBe(7000);
    loadAircraftTexts([{ source: "x", text: f16 }]);
  });
});
