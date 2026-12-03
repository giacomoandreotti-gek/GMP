import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { airportsGeoJson, buildOurAirports, navaidsNear, nearestAirport, searchAirports } from "./db";

const AIRPORTS = `"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","continent","iso_country","iso_region","municipality","scheduled_service","icao_code","iata_code","gps_code","local_code"
1,"LICJ","large_airport","Falcone–Borsellino Airport",38.175999,13.091,65,"EU","IT","IT-82","Palermo","yes","LICJ","PMO","LICJ","PA03"
2,"LIPX","medium_airport","Verona ""Villafranca"" Airport",45.3957,10.8885,239,"EU","IT","IT-34","Verona","yes","LIPX","VRN","LIPX",
3,"XX01","heliport","Helipad",40,10,0,"EU","IT","IT-62","Roma","no",,,,
4,"LI99","small_airport","Pista, \"\"Test\"\"
con a capo",41,12,100,"EU","IT","IT-62","Roma","no",,,,
5,"ZZZZ","closed","Chiuso",1,1,0,"EU","IT","IT-62","X","no",,,,`;
const RUNWAYS = `"id","airport_ref","airport_ident","length_ft","width_ft","surface","lighted","closed","le_ident","le_latitude_deg","le_longitude_deg","le_elevation_ft","le_heading_degT","le_displaced_threshold_ft","he_ident","he_latitude_deg","he_longitude_deg","he_elevation_ft","he_heading_degT","he_displaced_threshold_ft"
10,1,"LICJ",10000,148,"ASP",1,0,"07",,,,70.5,,"25",,,,250.5,
11,1,"LICJ",5000,100,"CON",0,1,"02","","","","","","20","","","","",""`;
const FREQ = `"id","airport_ref","airport_ident","type","description","frequency_mhz"
1,1,"LICJ","TWR","Palermo Tower",118.7
2,1,"LICJ","ATIS","",133.5`;
const NAV = `"id","filename","ident","name","type","frequency_khz","latitude_deg","longitude_deg","elevation_ft","iso_country","dme_frequency_khz","dme_channel","dme_latitude_deg","dme_longitude_deg","dme_elevation_ft","slaved_variation_deg","magnetic_variation_deg","usageType","power","associated_airport"
1,"x","PMO","Palermo","VOR-DME",112300,38.18,13.1,100,"IT",112300,"70X",,,,,,"BOTH","HIGH","LICJ"
2,"y","FAR","Lontano","NDB",300,50,5,0,"BE",,,,,,,,"LO","LOW",`;

describe("csv", () => {
  it("virgolette doppie, virgole e a capo nei campi, CRLF e BOM", () => {
    const r = parseCsv('﻿a,b\r\n"x,""y""","1\n2"\r\nz,\r\n');
    expect(r).toEqual([{ a: 'x,"y"', b: "1\n2" }, { a: "z", b: "" }]);
  });
  it("file vuoto o solo intestazione", () => { expect(parseCsv("")).toEqual([]); expect(parseCsv("a,b\n")).toEqual([]); });
});

describe("database aeroporti", () => {
  const db = buildOurAirports({ airports: AIRPORTS, runways: RUNWAYS, frequencies: FREQ, navaids: NAV });
  it("tiene solo aeroporti attivi (no eliporti/chiusi) e legge nomi con virgolette e a capo", () => {
    expect(db.airports.map((a) => a.ident)).toEqual(["LICJ", "LIPX", "LI99"]);
    expect(db.byIdent.get("LIPX")!.name).toBe('Verona "Villafranca" Airport');
    expect(db.byIdent.get("LI99")!.name).toContain("con a capo");
  });
  it("piste, frequenze, navaid", () => {
    const a = db.byIdent.get("LICJ")!;
    expect(a.runways).toHaveLength(2);
    expect(a.runways[0]).toMatchObject({ le: "07", he: "25", lengthFt: 10000, lighted: true, closed: false, leHdg: 70.5 });
    expect(a.runways[1]).toMatchObject({ closed: true, leHdg: null });
    expect(a.freqs.map((f) => f.type)).toEqual(["TWR", "ATIS"]);
    expect(db.navaids).toHaveLength(2);
    expect(navaidsNear(db, 38.175, 13.09, 30).map((n) => n.ident)).toEqual(["PMO"]);
  });
  it("ricerca: codice esatto prima del nome; IATA; città; minimo 2 caratteri", () => {
    expect(searchAirports(db, "licj")[0].ident).toBe("LICJ");
    expect(searchAirports(db, "VRN")[0].ident).toBe("LIPX");
    expect(searchAirports(db, "palermo")[0].ident).toBe("LICJ");
    expect(searchAirports(db, "villa")[0].ident).toBe("LIPX");
    expect(searchAirports(db, "l")).toEqual([]);
    expect(searchAirports(db, "li", 25, ["large"]).map((a) => a.ident)).toEqual(["LICJ"]);
  });
  it("aeroporto più vicino e GeoJSON", () => {
    expect(nearestAirport(db, 38.18, 13.09)!.ident).toBe("LICJ");
    expect(nearestAirport(db, 10, 10)).toBeNull();
    expect(airportsGeoJson(db).features).toHaveLength(3);
  });
});
