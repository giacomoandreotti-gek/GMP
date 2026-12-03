import { aeroDir, aeroDownload, isTauri, pickFolder, readTextFile } from "../platform";
import { buildOurAirports, type AeroDb, type OurAirportsFiles } from "./db";

export const OA_BASE = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/";
export const OA_FILES = ["airports", "runways", "airport-frequencies", "navaids"] as const;

const join = (dir: string, name: string) => `${dir}${dir.includes("\\") ? "\\" : "/"}${name}`;

async function readSet(dir: string): Promise<OurAirportsFiles> {
  const rd = (n: string) => readTextFile(join(dir, `${n}.csv`));
  const airports = await rd("airports");
  const opt = async (n: string) => { try { return await rd(n); } catch { return undefined; } };
  return { airports, runways: await opt("runways"), frequencies: await opt("airport-frequencies"), navaids: await opt("navaids") };
}

/** Database già scaricato in precedenza (solo app installata). */
export async function loadCached(): Promise<AeroDb | null> {
  if (!isTauri) return null;
  try { return buildOurAirports(await readSet(await aeroDir()), "OurAirports (scaricato)"); } catch { return null; }
}

/** Scarica i 4 CSV di OurAirports (nell'app: nella cartella dati, riusati agli avvii successivi; nel browser: solo in memoria). */
export async function downloadOurAirports(progress: (msg: string) => void): Promise<AeroDb> {
  if (isTauri) {
    for (const n of OA_FILES) { progress(`Scarico ${n}.csv…`); await aeroDownload(`${OA_BASE}${n}.csv`, `${n}.csv`); }
    progress("Lettura dei dati…");
    return buildOurAirports(await readSet(await aeroDir()), "OurAirports (scaricato)");
  }
  const get = async (n: string) => { progress(`Scarico ${n}.csv…`); const r = await fetch(`${OA_BASE}${n}.csv`); if (!r.ok) throw new Error(`HTTP ${r.status} su ${n}.csv`); return r.text(); };
  const [airports, runways, frequencies, navaids] = [await get("airports"), await get("runways"), await get("airport-frequencies"), await get("navaids")];
  progress("Lettura dei dati…");
  return buildOurAirports({ airports, runways, frequencies, navaids }, "OurAirports (scaricato)");
}

/** Carica una cartella con airports.csv (+ runways, airport-frequencies, navaids) nel formato OurAirports. */
export async function loadFromFolder(): Promise<AeroDb | null> {
  const dir = await pickFolder();
  if (!dir) return null;
  try { return buildOurAirports(await readSet(dir), `CSV locali (${dir.split(/[\\/]/).pop()})`); }
  catch (e) { throw new Error(`Nella cartella manca airports.csv nel formato OurAirports (${String((e as Error)?.message ?? e)})`); }
}
