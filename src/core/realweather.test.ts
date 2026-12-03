import { describe, expect, it } from "vitest";
import { parseOpenMeteo, weatherUrl, PRESSURE_LEVELS } from "./realweather";

function fixture(over: Record<string, unknown[]> = {}) {
  const hours = Array.from({ length: 24 }, (_, i) => `2026-12-03T${String(i).padStart(2, "0")}:00`);
  const col = (v: number | null) => hours.map(() => v);
  const hourly: Record<string, unknown[]> = {
    time: hours, temperature_2m: col(12.4), dew_point_2m: col(9.4), pressure_msl: col(1008.26), visibility: col(24000),
    cloud_cover: col(60), weather_code: col(3), wind_speed_10m: col(8), wind_direction_10m: col(240),
  };
  const gh: Record<number, number> = { 975: 320, 925: 770, 850: 1500, 700: 3100, 600: 4300, 500: 5600, 400: 7200, 300: 9300, 250: 10500, 200: 11900 };
  for (const p of PRESSURE_LEVELS) { hourly[`wind_speed_${p}hPa`] = col(20 + p / 50); hourly[`wind_direction_${p}hPa`] = col(270); hourly[`geopotential_height_${p}hPa`] = col(gh[p]); }
  return { hourly: { ...hourly, ...over } };
}

describe("meteo reale", () => {
  it("URL: coordinate, giorno, nodi, UTC, livelli di pressione", () => {
    const u = new URL(weatherUrl(36.5186, 37.0447, "2026-12-03"));
    expect(u.searchParams.get("latitude")).toBe("36.5186");
    expect(u.searchParams.get("wind_speed_unit")).toBe("kn");
    expect(u.searchParams.get("timezone")).toBe("GMT");
    expect(u.searchParams.get("start_date")).toBe("2026-12-03");
    expect(u.searchParams.get("hourly")).toContain("geopotential_height_850hPa");
  });
  it("sceglie l'ora più vicina e converte QNH, temperatura, visibilità", () => {
    const r = parseOpenMeteo(fixture(), 4 * 60 + 20);
    expect(r.timeIso).toBe("2026-12-03T04:00Z");
    expect(r.weather).toMatchObject({ source: "real", qnhHpa: 1008.3, tempC: 12, visibilityM: 24000, precip: 0 });
  });
  it("vento: superficie a quota 0, poi livelli crescenti in piedi, direzione DA", () => {
    const r = parseOpenMeteo(fixture(), 12 * 60);
    expect(r.wind[0]).toEqual({ altFt: 0, dirFromDeg: 240, speedKt: 8 });
    const alts = r.wind.map((l) => l.altFt);
    expect([...alts].sort((a, b) => a - b)).toEqual(alts);
    expect(r.wind.find((l) => l.altFt === 4900)).toBeTruthy(); // 1500 m → 4921 ft → arrotondato a 4900
    expect(r.wind.at(-1)!.altFt).toBeGreaterThan(38000); // 200 hPa
  });
  it("livelli sotto il suolo (null) e troppo vicini vengono scartati", () => {
    const r = parseOpenMeteo(fixture({ wind_speed_975hPa: Array(24).fill(null), geopotential_height_925hPa: Array(24).fill(10) }), 0);
    expect(r.wind.some((l) => l.altFt === 0)).toBe(true);
    expect(r.wind.filter((l) => l.altFt < 500).length).toBe(1);
  });
  it("base nubi stimata dalla differenza T-Td e densità dalla copertura", () => {
    const r = parseOpenMeteo(fixture(), 0);
    expect(r.weather.cloudBaseFt).toBe(1500); // 300 + 3 °C × 400 = 1500
    expect(r.weather.cloudDensity).toBe(6);
  });
  it("codici WMO: pioggia, temporale, neve, nebbia", () => {
    const wc = (c: number) => parseOpenMeteo(fixture({ weather_code: Array(24).fill(c) }), 0).weather;
    expect(wc(63).precip).toBe(1);
    expect(wc(95).precip).toBe(2);
    expect(wc(73).precip).toBe(3);
    expect(wc(45)).toMatchObject({ fogEnabled: true });
  });
  it("errori: risposta di errore, dati mancanti", () => {
    expect(() => parseOpenMeteo({ error: true, reason: "Date out of range" }, 0)).toThrow(/Date out of range/);
    expect(() => parseOpenMeteo({}, 0)).toThrow(/senza dati/);
    expect(() => parseOpenMeteo(fixture({ pressure_msl: Array(24).fill(null) }), 0)).toThrow(/incompleti/);
  });
});
