import { describe, expect, it } from "vitest";
import { strToU8, zipSync, unzipSync } from "fflate";
import { exportToMiz, importFromMiz, readMiz, tasToKias, MizError } from "./miz";
import { asTable, latin1, listOf, parseLua } from "./lua";
import { kiasToTas } from "../core/atmosphere";

/** Missione sintetica minima ma con la struttura reale di DCS (Siria, un volo giocatore + una SAM nemica). */
const MISSION = `mission =
{
\t["sortie"] = "DictKey_sortie_5",
\t["start_time"] = 25200,
\t["date"] = { ["Day"] = 1, ["Month"] = 6, ["Year"] = 1972, },
\t["theatre"] = "Syria",
\t["weather"] =
\t{
\t\t["wind"] = { ["atGround"] = { ["speed"] = 5, ["dir"] = 90, }, ["at2000"] = { ["speed"] = 10, ["dir"] = 180, }, ["at8000"] = { ["speed"] = 20, ["dir"] = 270, }, },
\t\t["qnh"] = 760, ["season"] = { ["temperature"] = 20, }, ["visibility"] = { ["distance"] = 80000, },
\t\t["clouds"] = { ["base"] = 1300, ["thickness"] = 0, ["density"] = 0, ["preset"] = "Preset2", ["iprecptns"] = 0, },
\t\t["enable_fog"] = false, ["fog"] = { ["visibility"] = 0, ["thickness"] = 0, }, ["enable_dust"] = false, ["dust_density"] = 0,
\t\t["groundTurbulence"] = 10, ["type_weather"] = 1, ["cyclones"] = { [1] = { ["centerX"] = 1, }, },
\t},
\t["coalition"] =
\t{
\t\t["red"] =
\t\t{
\t\t\t["bullseye"] = { ["x"] = 100000, ["y"] = 100000, },
\t\t\t["country"] =
\t\t\t{
\t\t\t\t[1] =
\t\t\t\t{
\t\t\t\t\t["name"] = "USSR",
\t\t\t\t\t["plane"] = { ["group"] = { [1] =
\t\t\t\t\t{
\t\t\t\t\t\t["groupId"] = 209, ["name"] = "Saqr 4", ["frequency"] = 124, ["modulation"] = 0, ["start_time"] = 0,
\t\t\t\t\t\t["x"] = 163441.79715572, ["y"] = 107192.0582448,
\t\t\t\t\t\t["units"] = { [1] = { ["type"] = "MiG-21Bis", ["skill"] = "Client", ["x"] = 163441.79715572, ["y"] = 107192.0582448,
\t\t\t\t\t\t\t["payload"] = { ["fuel"] = 2280, ["gun"] = 100, ["pylons"] = { [1] = { ["CLSID"] = "{R-3S}", }, }, },
\t\t\t\t\t\t\t["Radio"] = { [1] = { ["channels"] = { [1] = 124, [2] = 120.6, }, }, }, },
\t\t\t\t\t\t\t[2] = { ["type"] = "MiG-21Bis", ["skill"] = "High", ["x"] = 163450, ["y"] = 107200, ["payload"] = { ["fuel"] = 2280, }, }, },
\t\t\t\t\t\t["route"] = { ["points"] =
\t\t\t\t\t\t{
\t\t\t\t\t\t\t[1] = { ["type"] = "TakeOffParking", ["action"] = "From Parking Area", ["airdromeId"] = 26, ["alt"] = 492, ["speed"] = 138.88888888889, ["x"] = 163441.79715572, ["y"] = 107192.0582448, ["ETA"] = 0, ["task"] = { ["id"] = "ComboTask", ["params"] = { ["tasks"] = {}, }, }, },
\t\t\t\t\t\t\t[2] = { ["type"] = "Turning Point", ["action"] = "Turning Point", ["alt"] = 5000, ["speed"] = 200, ["x"] = 120000, ["y"] = 130000, ["ETA"] = 600, ["task"] = { ["id"] = "ComboTask", ["params"] = { ["tasks"] = { [1] = { ["id"] = "Orbit", ["params"] = {}, }, }, }, }, },
\t\t\t\t\t\t\t[3] = { ["type"] = "Land", ["action"] = "Landing", ["airdromeId"] = 27, ["alt"] = 382, ["speed"] = 138.88888888889, ["x"] = 125576.863281, ["y"] = 123125.304688, ["ETA"] = 1800, },
\t\t\t\t\t\t}, },
\t\t\t\t\t}, }, },
\t\t\t\t},
\t\t\t},
\t\t},
\t\t["blue"] =
\t\t{
\t\t\t["bullseye"] = { ["x"] = 0, ["y"] = 0, },
\t\t\t["country"] = { [1] = { ["name"] = "Israel", ["vehicle"] = { ["group"] = { [1] = { ["groupId"] = 50, ["name"] = "Hawk 1",
\t\t\t\t["units"] = { [1] = { ["type"] = "Hawk sr", ["x"] = 1, ["y"] = 1, }, [2] = { ["type"] = "Hawk ln", ["x"] = 50000, ["y"] = 150000, }, }, }, }, }, }, },
\t\t},
\t},
}`;
const DICT = `dictionary =\n{\n\t["DictKey_sortie_5"] = "Mia missione",\n}`;

function sampleMiz(theatre = "Syria") {
  const bytes = zipSync({ mission: strToU8(MISSION), "l10n/DEFAULT/dictionary": strToU8(DICT), theatre: strToU8(theatre), "KNEEBOARD/IMAGES/a.png": [new Uint8Array([1, 2, 3]), { level: 0 }] });
  return readMiz(bytes, "prova.miz");
}

describe("miz", () => {
  it("legge il file: teatro, nome dal dizionario, gruppi", () => {
    const m = sampleMiz();
    expect(m.theatre.id).toBe("Syria");
    expect(m.name).toBe("Mia missione");
    expect(m.groups).toHaveLength(1);
    expect(m.groups[0]).toMatchObject({ name: "Saqr 4", side: "red", units: 2, players: 1, points: 3, type: "MiG-21Bis" });
  });
  it("errori chiari: non-zip, senza mission, teatro ignoto", () => {
    expect(() => readMiz(new Uint8Array([1, 2, 3]), "x.miz")).toThrow(MizError);
    expect(() => readMiz(zipSync({ a: strToU8("x") }), "x.miz")).toThrow(/mission/);
    expect(() => sampleMiz("Atlantide")).toThrow(/non ancora supportato/);
  });
  it("import: rotta, tipi di punto, quote, KIAS, tempo Zulu, carburante, bullseye, vento, meteo", () => {
    const miz = sampleMiz();
    const { mission } = importFromMiz(miz, { groupIds: [209], threatsOf: null, weather: true });
    const f = mission.flights[0];
    expect(f.callsign).toBe("Saqr 4");
    expect(f.count).toBe(2);
    expect(f.dcsGroupId).toBe(209);
    expect(f.waypoints.map((w) => w.kind)).toEqual(["takeoff", "cap", "landing"]);
    expect(f.waypoints[0].lat).toBeCloseTo(36.52, 1);
    expect(f.waypoints[1].altFt).toBeCloseTo(5000 * 3.28084, -1);
    // 200 m/s TAS a 16404 ft → KIAS coerente (round trip)
    expect(kiasToTas(f.waypoints[1].kias, f.waypoints[1].altFt)).toBeCloseTo(200 * 1.943844, -1);
    expect(f.takeoffMin).toBe(4 * 60); // 07:00 locale, fuso +3
    expect(f.startFuelLb).toBe(Math.round(2280 * 2.2046226218));
    expect(f.radios[0]).toEqual({ name: "Gruppo AM", freq: "124" });
    expect(f.radios.some((r) => r.freq === "120.6")).toBe(true);
    expect(mission.bullseye?.lat).toBeCloseTo(36.5, -1);
    // vento: il file dice verso dove soffia; GMP da dove
    expect(mission.wind[0]).toMatchObject({ altFt: 0, dirFromDeg: 270 });
    expect(mission.wind[1].dirFromDeg).toBe(0);
    expect(mission.wind[0].speedKt).toBeCloseTo(9.7, 1);
    expect(mission.weather?.qnhHpa).toBeCloseTo(1013.2, 0);
    expect(mission.weather?.cloudBaseFt).toBeCloseTo(4265, -1);
    expect(mission.dcs).toMatchObject({ theatre: "Syria", year: 1972, startTimeSec: 25200 });
  });
  it("import minacce nemiche: solo lanciatori, raggio nominale", () => {
    const { mission } = importFromMiz(sampleMiz(), { groupIds: [209], threatsOf: "blue", weather: false });
    expect(mission.threats).toHaveLength(1);
    expect(mission.threats[0]).toMatchObject({ kind: "sam", rangeNm: 22 });
    expect(mission.weather).toBeUndefined();
  });
  it("tasToKias è l'inverso di kiasToTas", () => {
    for (const alt of [0, 10000, 30000]) expect(kiasToTas(tasToKias(400, alt), alt)).toBeCloseTo(400, 3);
  });
  it("export: aggiorna rotta e meteo senza toccare il resto, e il file resta valido", () => {
    const miz = sampleMiz();
    const { mission } = importFromMiz(miz, { groupIds: [209], threatsOf: null, weather: true });
    const f = mission.flights[0];
    f.waypoints[1].lat += 0.1; f.waypoints[1].altFt = 20000;
    f.waypoints.splice(2, 0, { ...f.waypoints[1], id: "nuovo", name: "NEW", kind: "steerpoint", dcsIdx: undefined, lat: 36.2, lon: 36.9 });
    f.startFuelLb = 4400;
    mission.weather!.qnhHpa = 1000; mission.weather!.tempC = 31;
    mission.wind[0] = { altFt: 0, dirFromDeg: 90, speedKt: 10 };

    const out = exportToMiz(miz, mission);
    const files = unzipSync(out);
    expect(files["KNEEBOARD/IMAGES/a.png"]).toEqual(new Uint8Array([1, 2, 3]));
    expect(files["theatre"]).toBeDefined();
    const back = asTable(parseLua(latin1(files["mission"])).value)!;
    const red = asTable(asTable(back.coalition)!.red)!;
    const g = listOf(red.country)[0];
    const grp = listOf(asTable(g.plane)!.group)[0];
    const pts = listOf(asTable(grp.route)!.points);
    expect(pts).toHaveLength(4);
    expect(pts[0].airdromeId).toBe(26); // decollo su aeroporto invariato
    expect(pts[0].x).toBe(163441.79715572);
    expect(pts[3].airdromeId).toBe(27);
    expect(pts[1].alt).toBeCloseTo(6096, 0); // 20000 ft
    expect(asTable(pts[1].task)).toBeTruthy(); // task Orbit conservato
    expect(pts[2].type).toBe("Turning Point"); // nuovo punto
    expect(pts[2].name).toBe("NEW");
    expect(asTable(listOf(grp.units)[0].payload)!.fuel).toBe(Math.round(4400 / 2.2046226218));
    const w = asTable(back.weather)!;
    expect(w.qnh).toBeCloseTo(750.1, 0);
    expect(asTable(w.season)!.temperature).toBe(31);
    expect(asTable(asTable(w.wind)!.atGround)!.dir).toBe(270); // da 90 → verso 270
    expect(asTable(asTable(w.wind)!.atGround)!.speed).toBeCloseTo(5.1, 1);
    expect(asTable(w.cyclones)).toBeTruthy(); // il resto del meteo non si perde
    expect(w.type_weather).toBe(1);
    // il bullseye e gli altri gruppi sono intatti
    expect(asTable(asTable(back.coalition)!.blue)!.country).toBeTruthy();
  });
});
