import type { Mission, FuelUnit } from "./core/types";
import type { FlightView } from "./map/MapView";
import type { FlightTimes } from "./core/timing";
import type { CoordFormat } from "./core/coords";
import { buildPages, renderPagesToBlobs } from "./core/kneeboard";
import { buildPdf } from "./core/pdf";
import { toGpx, toKml } from "./core/export";
import { downloadBytes, isTauri, pickFile, pickFolder, readFileBytes, saveBytes, writeBytes } from "./platform";
import { exportToMiz, readMiz, type MizFile } from "./dcs/miz";

export type ExportKind = "pdf-active" | "pdf-all" | "png-active" | "gpx" | "kml" | "miz";
export interface TimedView extends FlightView { times: FlightTimes }
interface Ctx { miz: MizFile | null; mission: Mission; timed: TimedView[]; activeId: string; unit: FuelUnit; coordFormat: CoordFormat }

const safe = (s: string) => s.replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "") || "missione";
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

function pagesFor(c: Ctx, all: boolean) {
  const views = all ? c.timed : c.timed.filter((v) => v.flight.id === c.activeId);
  return views.flatMap((v) => buildPages({ mission: c.mission, flight: v.flight, plan: v.plan, times: v.times, unit: c.unit, coordFormat: c.coordFormat }));
}

/** Esegue l'export e restituisce un messaggio per l'utente (null se annullato). */
export async function runExport(kind: ExportKind, c: Ctx): Promise<string | null> {
  const base = safe(c.mission.name);
  if (kind === "miz") {
    let src = c.miz;
    if (!src) {
      if (!isTauri) throw new Error("Importa prima il .miz originale in questa sessione (Importa .miz…).");
      const path = await pickFile("Missione DCS originale", ["miz"]);
      if (!path) return null;
      src = readMiz(await readFileBytes(path), path.split(/[\\/]/).pop() ?? "originale.miz");
    }
    if (!c.mission.flights.some((f) => f.dcsGroupId !== undefined)) throw new Error("Nessun volo di questa missione proviene da un .miz.");
    const bytes = exportToMiz(src, c.mission);
    const path = await saveBytes(`${src.fileName.replace(/\.miz$/i, "")}_GMPS.miz`, bytes, "Missione DCS", "miz", "application/zip");
    return path ? `Creato ${path}: l'originale non è stato modificato` : null;
  }
  if (kind === "gpx" || kind === "kml") {
    const text = kind === "gpx" ? toGpx(c.mission) : toKml(c.mission);
    const path = await saveBytes(`${base}.${kind}`, text, kind.toUpperCase(), kind, kind === "gpx" ? "application/gpx+xml" : "application/vnd.google-earth.kml+xml");
    return path ? `Esportato ${path}` : null;
  }
  const all = kind === "pdf-all";
  const pages = pagesFor(c, all);
  if (kind === "png-active") {
    const blobs = await renderPagesToBlobs(pages, "image/png");
    const callsign = safe(c.timed.find((v) => v.flight.id === c.activeId)?.flight.callsign ?? "volo");
    if (isTauri) {
      const dir = await pickFolder();
      if (!dir) return null;
      const sep = dir.includes("\\") ? "\\" : "/";
      for (let i = 0; i < blobs.length; i++) await writeBytes(`${dir}${sep}${base}_${callsign}_${i + 1}.png`, await bytesOf(blobs[i]));
      return `Salvate ${blobs.length} immagini in ${dir}. Per DCS copiarle in Saved Games\\DCS\\Kneeboard\\<velivolo>\\`;
    }
    for (let i = 0; i < blobs.length; i++) downloadBytes(`${base}_${callsign}_${i + 1}.png`, await bytesOf(blobs[i]), "image/png");
    return `Scaricate ${blobs.length} immagini`;
  }
  const blobs = await renderPagesToBlobs(pages, "image/jpeg", 0.93);
  const pdf = buildPdf(await Promise.all(blobs.map(async (b) => ({ jpeg: await bytesOf(b), width: 1536, height: 2048 }))), 432, 576, c.mission.name);
  const name = all ? `${base}_kneeboard.pdf` : `${base}_${safe(c.timed.find((v) => v.flight.id === c.activeId)?.flight.callsign ?? "volo")}.pdf`;
  const path = await saveBytes(name, pdf, "PDF", "pdf", "application/pdf");
  return path ? `Creato ${path} (${pages.length} pagine)` : null;
}
