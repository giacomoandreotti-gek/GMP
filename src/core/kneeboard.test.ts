import { describe, expect, it } from "vitest";
import { newMission, newThreat, newWaypoint, newZone } from "./mission";
import { computeFuelPlan } from "./fuel";
import { flightTimes } from "./timing";
import { buildPages } from "./kneeboard";
import { buildPdf } from "./pdf";

function input(nWp: number) {
  const m = newMission();
  const f = m.flights[0];
  f.loadout = "2× AIM-120, 2× AIM-9";
  f.waypoints = Array.from({ length: nWp }, (_, i) => newWaypoint(36 + i * 0.1, 35 + i * 0.1, i));
  m.threats = [newThreat(36.2, 36.0, 1)];
  m.zones = [newZone([[36, 35], [37, 35], [37, 36]], 1)];
  m.bullseye = { name: "BULL", lat: 36, lon: 35, locked: false };
  const plan = computeFuelPlan(f, m.wind);
  return { mission: m, flight: f, plan, times: flightTimes(f, plan), unit: "lb" as const, coordFormat: "ddm" as const };
}

describe("kneeboard", () => {
  it("brief + rotta + minacce/zone", () => {
    const p = buildPages(input(5));
    expect(p.map((x) => x.subtitle.split(" ")[0])).toEqual(["BRIEF", "ROTTA", "MINACCE"]);
    const table = p[1].blocks.find((b) => b.type === "table");
    expect(table && table.type === "table" && table.rows.length).toBe(5);
    if (table?.type === "table") expect(table.rows[0].cells.length).toBe(table.columns.length);
  });
  it("molti waypoint: paginazione senza perdere righe", () => {
    const p = buildPages(input(50)).filter((x) => x.subtitle.startsWith("ROTTA"));
    const n = p.reduce((s, pg) => s + (pg.blocks[0].type === "table" ? pg.blocks[0].rows.length : 0), 0);
    expect(n).toBe(50);
    expect(p.length).toBe(3); // 18 + 26 + 6
    expect(p[0].subtitle).toContain("(1/3)");
  });
  it("senza minacce né zone niente terza pagina; unità kg", () => {
    const i = input(3); i.mission.threats = []; i.mission.zones = []; i.unit = "kg" as never;
    const p = buildPages(i);
    expect(p.length).toBe(2);
    const kv = p[0].blocks.find((b) => b.type === "heading" && b.text.includes("kg"));
    expect(kv).toBeTruthy();
  });
});

describe("pdf", () => {
  it("struttura valida: pagine, xref e offset coerenti", () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = buildPdf([{ jpeg: jpg, width: 10, height: 10 }, { jpeg: jpg, width: 10, height: 10 }]);
    const s = new TextDecoder("latin1").decode(pdf);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s).toContain("/Count 2");
    const xr = +/startxref\n(\d+)/.exec(s)![1];
    expect(s.slice(xr, xr + 4)).toBe("xref");
    const offs = [...s.slice(xr).matchAll(/(\d{10}) 00000 n/g)].map((m) => +m[1]);
    expect(offs.length).toBe(9);
    offs.forEach((o, i) => expect(s.slice(o, o + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
});
