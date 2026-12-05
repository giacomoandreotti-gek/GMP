/**
 * Formato file velivolo (GMPS aircraft file, versione 1): un file JSON per aereo.
 * Le specifiche complete sono in docs/FORMATO_VELIVOLO.md.
 */
import type { AircraftProfile } from "../types";
import { buildGrid } from "./grid";

export const AIRCRAFT_FORMAT = 1;
export const PROVENANCE_SOURCES = ["estimate", "manual", "flight-manual", "telemetry"] as const;
export type ProvenanceSource = (typeof PROVENANCE_SOURCES)[number];
export const CONFIDENCE = ["low", "medium", "high"] as const;

/** Sezione di crociera a griglia (prevista dal formato; i calcoli attuali non la usano ancora). */
export interface CruiseGrid {
  model: "grid";
  speedAxis: { type: "mach" | "kcas"; values: number[] };
  altAxis: number[];
  /** Una fetta per coppia (drag index, peso): flow[i][j] = lb/h a altAxis[i] e speedAxis.values[j]. */
  slices: { di: number; weightLb: number; flow: number[][] }[];
  isaCorrection?: { devC: number[]; factor: number[] };
}

export interface AircraftFile {
  format: 1;
  id: string;
  name: string;
  provenance: { source: ProvenanceSource; confidence: (typeof CONFIDENCE)[number]; notes?: string; author?: string; dcsVersion?: string };
  weights: { emptyLb: number; internalFuelLb: number };
  cruise: {
    model: "simple";
    refKias: number; refGrossWeightLb: number; weightSensitivity: number;
    flowTable: { altFt: number; lbPerHr: number }[];
  } | CruiseGrid;
  climb: { flowFactor: number };
  descent: { flowFactor: number };
  loiter: { kias: number };
  groundOps: { startupTaxiLb: number; takeoffLb: number };
  calibration: number;
}

export interface ParseResult {
  file?: AircraftFile;
  profile?: AircraftProfile;
  errors: string[];
  warnings: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const increasing = (a: number[]) => a.every((x, i) => i === 0 || x > a[i - 1]);

/** Legge e controlla un file velivolo. Gli errori rendono il file inutilizzabile; gli avvisi no. */
export function parseAircraftFile(text: string): ParseResult {
  const errors: string[] = [], warnings: string[] = [];
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { return { errors: [`JSON non valido: ${(e as Error).message}`], warnings }; }
  if (!isObj(raw)) return { errors: ["Il file deve contenere un oggetto JSON"], warnings };
  if (raw.format !== AIRCRAFT_FORMAT) errors.push(`«format» deve essere ${AIRCRAFT_FORMAT} (trovato: ${String(raw.format)})`);
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)) errors.push("«id»: minuscole, cifre, - e _ (max 40 caratteri)");
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) errors.push("«name» mancante");

  const pr = isObj(raw.provenance) ? raw.provenance : {};
  const source = (PROVENANCE_SOURCES as readonly unknown[]).includes(pr.source) ? (pr.source as ProvenanceSource) : null;
  if (!source) { warnings.push("«provenance.source» mancante o sconosciuto: considerato «estimate»"); }
  const confidence = (CONFIDENCE as readonly unknown[]).includes(pr.confidence) ? (pr.confidence as AircraftFile["provenance"]["confidence"]) : "low";

  const w = isObj(raw.weights) ? raw.weights : {};
  if (!isNum(w.emptyLb) || w.emptyLb <= 0) errors.push("«weights.emptyLb» deve essere un numero > 0");
  if (!isNum(w.internalFuelLb) || w.internalFuelLb <= 0) errors.push("«weights.internalFuelLb» deve essere un numero > 0");

  const c = isObj(raw.cruise) ? raw.cruise : {};
  let simple: Extract<AircraftFile["cruise"], { model: "simple" }> | null = null;
  if (c.model === "simple") {
    const ft = Array.isArray(c.flowTable) ? c.flowTable : [];
    const rows = ft.filter((r): r is { altFt: number; lbPerHr: number } => isObj(r) && isNum(r.altFt) && isNum(r.lbPerHr) && r.lbPerHr > 0);
    if (rows.length < 2 || rows.length !== ft.length) errors.push("«cruise.flowTable»: servono almeno 2 righe {altFt, lbPerHr>0}");
    else if (!increasing(rows.map((r) => r.altFt))) errors.push("«cruise.flowTable»: le quote devono essere in ordine crescente");
    for (const k of ["refKias", "refGrossWeightLb"] as const) if (!isNum(c[k]) || (c[k] as number) <= 0) errors.push(`«cruise.${k}» deve essere un numero > 0`);
    if (!isNum(c.weightSensitivity) || c.weightSensitivity < 0) errors.push("«cruise.weightSensitivity» deve essere un numero ≥ 0");
    if (!errors.length) simple = { model: "simple", refKias: c.refKias as number, refGrossWeightLb: c.refGrossWeightLb as number, weightSensitivity: c.weightSensitivity as number, flowTable: rows };
  } else if (c.model === "grid") {
    const sa = isObj(c.speedAxis) ? c.speedAxis : {};
    const sv = Array.isArray(sa.values) ? sa.values : [];
    const av = Array.isArray(c.altAxis) ? c.altAxis : [];
    if (sa.type !== "mach" && sa.type !== "kcas") errors.push("«cruise.speedAxis.type» deve essere «mach» o «kcas»");
    if (sv.length < 2 || !sv.every(isNum) || !increasing(sv as number[])) errors.push("«cruise.speedAxis.values»: almeno 2 numeri crescenti");
    if (av.length < 2 || !av.every(isNum) || !increasing(av as number[])) errors.push("«cruise.altAxis»: almeno 2 quote crescenti");
    const sl = Array.isArray(c.slices) ? c.slices : [];
    if (!sl.length) errors.push("«cruise.slices»: serve almeno una fetta {di, weightLb, flow}");
    sl.forEach((s, i) => {
      if (!isObj(s) || !isNum(s.di) || !isNum(s.weightLb) || !Array.isArray(s.flow)) { errors.push(`«cruise.slices[${i}]»: servono di, weightLb, flow`); return; }
      const f = s.flow as unknown[];
      if (f.length !== av.length || !f.every((r) => Array.isArray(r) && r.length === sv.length && r.every((x) => isNum(x) && x > 0)))
        errors.push(`«cruise.slices[${i}].flow» deve avere ${av.length} righe × ${sv.length} colonne di numeri > 0`);
    });
    if (isObj(c.isaCorrection)) {
      const d = c.isaCorrection.devC, f = c.isaCorrection.factor;
      if (!Array.isArray(d) || !Array.isArray(f) || d.length !== f.length || d.length < 2 || !d.every(isNum) || !f.every(isNum)) errors.push("«cruise.isaCorrection»: devC e factor della stessa lunghezza (≥ 2)");
    }
    
  } else errors.push("«cruise.model» deve essere «simple» o «grid»");

  const num = (o: unknown, k: string, label: string, min: number): number => {
    const v = isObj(o) ? o[k] : undefined;
    if (!isNum(v) || v < min) { errors.push(`«${label}» deve essere un numero ≥ ${min}`); return 0; }
    return v;
  };
  const climb = num(raw.climb, "flowFactor", "climb.flowFactor", 0.01), descent = num(raw.descent, "flowFactor", "descent.flowFactor", 0.01);
  const loiter = num(raw.loiter, "kias", "loiter.kias", 50);
  const taxi = num(raw.groundOps, "startupTaxiLb", "groundOps.startupTaxiLb", 0), takeoff = num(raw.groundOps, "takeoffLb", "groundOps.takeoffLb", 0);
  const cal = raw.calibration === undefined ? 1 : raw.calibration;
  if (!isNum(cal) || cal <= 0) errors.push("«calibration» deve essere un numero > 0");

  if (errors.length) return { errors, warnings };
  const file: AircraftFile = {
    format: 1, id, name, provenance: { source: source ?? "estimate", confidence, ...(typeof pr.notes === "string" ? { notes: pr.notes } : {}), ...(typeof pr.author === "string" ? { author: pr.author } : {}), ...(typeof pr.dcsVersion === "string" ? { dcsVersion: pr.dcsVersion } : {}) },
    weights: { emptyLb: w.emptyLb as number, internalFuelLb: w.internalFuelLb as number },
    cruise: simple ?? (c as unknown as CruiseGrid), climb: { flowFactor: climb }, descent: { flowFactor: descent }, loiter: { kias: loiter },
    groundOps: { startupTaxiLb: taxi, takeoffLb: takeoff }, calibration: cal as number,
  };
  const grid = !simple ? (file.cruise as CruiseGrid) : null;
  // con «grid» i campi di «simple» sono riempiti con valori di comodo e non vengono usati
  const s0 = simple ?? { refKias: loiter, refGrossWeightLb: grid!.slices[0].weightLb, weightSensitivity: 0, flowTable: grid!.altAxis.map((altFt, i) => ({ altFt, lbPerHr: grid!.slices[0].flow[i][Math.floor(grid!.speedAxis.values.length / 2)] })) };
  const profile: AircraftProfile = {
    id, name, approximate: file.provenance.source === "estimate" || file.provenance.confidence === "low",
    emptyWeightLb: file.weights.emptyLb, internalFuelLb: file.weights.internalFuelLb,
    flowTable: s0.flowTable, refKias: s0.refKias, refGrossWeightLb: s0.refGrossWeightLb, weightSensitivity: s0.weightSensitivity,
    climbFlowFactor: climb, descentFlowFactor: descent, loiterKias: loiter, defaultStartupTaxiLb: taxi, defaultTakeoffLb: takeoff, calibration: file.calibration,
    ...(grid ? { grid: buildGrid(grid) } : {}),
  };
  return { file, profile, errors, warnings };
}
