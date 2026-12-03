import type { Weather, WindLayer } from "./types";
import { defaultWeather } from "./mission";

/**
 * Meteo reale da Open-Meteo (modello globale, nessuna chiave per uso non commerciale).
 * Dà vento e quote dei livelli di pressione, QNH, temperatura, punto di rugiada, copertura nuvolosa, visibilità e codice WMO.
 * Non dà la base delle nubi: viene stimata dalla differenza temperatura/punto di rugiada (~400 ft per °C).
 */
export const OPEN_METEO = "https://api.open-meteo.com/v1/forecast";
export const PRESSURE_LEVELS = [975, 925, 850, 700, 600, 500, 400, 300, 250, 200];
const M_TO_FT = 3.280839895;

export function weatherUrl(lat: number, lon: number, dateIso: string): string {
  const lv = PRESSURE_LEVELS.flatMap((p) => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`]);
  const vars = ["temperature_2m", "dew_point_2m", "pressure_msl", "visibility", "cloud_cover", "weather_code",
    "wind_speed_10m", "wind_direction_10m", ...lv];
  const q = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), hourly: vars.join(","), wind_speed_unit: "kn",
    timezone: "GMT", start_date: dateIso, end_date: dateIso,
  });
  return `${OPEN_METEO}?${q.toString()}`;
}

export interface RealWeather { weather: Weather; wind: WindLayer[]; timeIso: string; note: string }

type Hourly = Record<string, (number | string | null)[]>;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Interpreta la risposta e sceglie l'ora più vicina a `minutesZ` (minuti dalle 00:00 Z) del giorno richiesto. */
export function parseOpenMeteo(json: unknown, minutesZ: number): RealWeather {
  const j = json as { error?: boolean; reason?: string; hourly?: Hourly } | null;
  if (j?.error) throw new Error(`Open-Meteo: ${j.reason ?? "richiesta rifiutata"}`);
  const h = j?.hourly;
  const times = h?.time as string[] | undefined;
  if (!h || !times?.length) throw new Error("Risposta meteo senza dati orari");

  const target = Math.round(minutesZ / 60);
  let idx = 0, best = Infinity;
  times.forEach((t, i) => { const hr = Number(/T(\d\d):/.exec(t)?.[1] ?? 0); const d = Math.abs(hr - target); if (d < best) { best = d; idx = i; } });
  const at = (k: string) => n(h[k]?.[idx]);

  const t2 = at("temperature_2m"), td = at("dew_point_2m"), msl = at("pressure_msl");
  if (t2 === null || msl === null) throw new Error("Dati meteo incompleti per l'ora richiesta");
  const code = at("weather_code") ?? 0;
  const cover = Math.max(0, Math.min(100, at("cloud_cover") ?? 0));
  const spread = td === null ? 5 : Math.max(0, t2 - td);
  const baseFt = Math.round(Math.max(500, Math.min(25000, 300 + spread * 400)) / 100) * 100;

  const thunder = code >= 95, snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
  const fog = code === 45 || code === 48;
  const vis = at("visibility");

  const w = defaultWeather();
  const weather: Weather = {
    ...w, source: "real",
    qnhHpa: Math.round(msl * 10) / 10, tempC: Math.round(t2),
    visibilityM: vis === null ? w.visibilityM : Math.min(80000, Math.round(vis)),
    cloudBaseFt: baseFt, cloudThicknessFt: Math.round(cover / 100 * 6000 / 100) * 100, cloudDensity: Math.round(cover / 10),
    cloudPreset: "", precip: thunder ? 2 : snow ? 3 : rain ? 1 : 0,
    fogEnabled: fog, fogVisibilityM: fog ? Math.min(vis ?? 500, 1000) : 0, fogThicknessFt: fog ? 300 : 0,
    note: `Open-Meteo, ${times[idx].replace("T", " ")}Z; base nubi stimata`,
  };

  const layers: WindLayer[] = [];
  const s10 = at("wind_speed_10m"), d10 = at("wind_direction_10m");
  if (s10 !== null && d10 !== null) layers.push({ altFt: 0, dirFromDeg: Math.round(d10) % 360, speedKt: Math.round(s10) });
  for (const p of PRESSURE_LEVELS) {
    const sp = at(`wind_speed_${p}hPa`), dr = at(`wind_direction_${p}hPa`), gh = at(`geopotential_height_${p}hPa`);
    if (sp === null || dr === null || gh === null) continue;
    const ft = Math.round(gh * M_TO_FT / 100) * 100;
    if (ft <= (layers.at(-1)?.altFt ?? -1) + 500) continue; // livelli sotto il suolo o troppo vicini
    layers.push({ altFt: ft, dirFromDeg: Math.round(dr) % 360, speedKt: Math.round(sp) });
  }
  if (!layers.length) layers.push({ altFt: 0, dirFromDeg: 0, speedKt: 0 });
  const timeIso = `${times[idx]}Z`;
  return { weather, wind: layers, timeIso, note: `Open-Meteo, ${times[idx].replace("T", " ")}Z, base nubi stimata` };
}
