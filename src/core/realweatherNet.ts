import { httpGetText } from "../platform";
import { parseOpenMeteo, weatherUrl, type RealWeather } from "./realweather";

export type { RealWeather };

/** Scarica il meteo per un punto, un giorno (YYYY-MM-DD) e un'ora Zulu (minuti dalle 00:00). */
export async function fetchRealWeather(lat: number, lon: number, dateIso: string, minutesZ: number): Promise<RealWeather> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) throw new Error("Data non valida");
  let text: string;
  try { text = await httpGetText(weatherUrl(lat, lon, dateIso)); }
  catch (e) { throw new Error(`Impossibile scaricare il meteo (serve la rete): ${String((e as Error)?.message ?? e)}`); }
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error("Risposta meteo non valida"); }
  return parseOpenMeteo(json, minutesZ);
}
