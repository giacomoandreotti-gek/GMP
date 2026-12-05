import type { AircraftProfile } from "../types";
import { parseAircraftFile } from "./format";

/** F-16 incluso nel programma (stessa cartella `aircraft/` della distribuzione): serve da base se la cartella non si legge. */
const BUILTIN = import.meta.glob("../../../aircraft/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export interface AircraftEntry { profile: AircraftProfile; source: string; warnings: string[] }
export interface AircraftIssue { source: string; errors: string[]; warnings: string[] }

export const DEFAULT_AIRCRAFT_ID = "f16c";
export const AIRCRAFT: Record<string, AircraftProfile> = {};
const entries = new Map<string, AircraftEntry>();
let issues: AircraftIssue[] = [];

/** Sostituisce l'elenco dei velivoli con quelli letti dai file indicati ({sorgente, testo}); i successivi sovrascrivono i precedenti con lo stesso id. */
export function loadAircraftTexts(files: { source: string; text: string }[]): AircraftIssue[] {
  for (const k of Object.keys(AIRCRAFT)) delete AIRCRAFT[k];
  entries.clear();
  issues = [];
  for (const f of files) {
    const r = parseAircraftFile(f.text);
    if (r.errors.length || r.warnings.length) issues.push({ source: f.source, errors: r.errors, warnings: r.warnings });
    if (r.profile) { AIRCRAFT[r.profile.id] = r.profile; entries.set(r.profile.id, { profile: r.profile, source: f.source, warnings: r.warnings }); }
  }
  return issues;
}
export const aircraftIssues = () => issues;
export const aircraftSource = (id: string) => entries.get(id)?.source;
export const listAircraft = (): AircraftProfile[] => Object.values(AIRCRAFT);
export const hasAircraft = (id: string) => id in AIRCRAFT;

const BUILTIN_TEXTS = Object.entries(BUILTIN).map(([source, text]) => ({ source: source.split("/").pop() ?? source, text }));
loadAircraftTexts(BUILTIN_TEXTS);
/** Ricarica: file incorporati, poi quelli della cartella del programma, poi quelli dell'utente (che prevalgono a parità di id). */
export const reloadAircraft = (extra: { source: string; text: string }[]) => loadAircraftTexts([...BUILTIN_TEXTS, ...extra]);

export function getAircraft(id: string): AircraftProfile {
  const a = AIRCRAFT[id];
  if (!a) throw new Error(`Velivolo sconosciuto: ${id}`);
  return a;
}
/** Come getAircraft, ma per un id mancante (file non ancora letto o rimosso) ripiega sul velivolo di base. */
export function aircraftOrDefault(id: string): AircraftProfile {
  return AIRCRAFT[id] ?? AIRCRAFT[DEFAULT_AIRCRAFT_ID] ?? Object.values(AIRCRAFT)[0];
}

/** Interpolazione lineare del consumo di base (lb/h) per quota. */
export function baseFlow(profile: AircraftProfile, altFt: number): number {
  const t = profile.flowTable;
  if (altFt <= t[0].altFt) return t[0].lbPerHr;
  const last = t[t.length - 1];
  if (altFt >= last.altFt) return last.lbPerHr;
  let i = 0;
  while (t[i + 1].altFt < altFt) i++;
  const f = (altFt - t[i].altFt) / (t[i + 1].altFt - t[i].altFt);
  return t[i].lbPerHr + (t[i + 1].lbPerHr - t[i].lbPerHr) * f;
}
