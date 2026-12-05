/** Consumo di crociera dai file velivolo a griglia: interpolazione in quota, velocità, peso e drag index + correzione per la temperatura. */
import type { GridModel } from "../types";
import type { CruiseGrid } from "./format";
import { isaTempK } from "../atmosphere";
import { kiasToTas } from "../atmosphere";
import { speedOfSoundKt } from "../speed";

/** Raggruppa le fette per drag index (e le ordina per peso). */
export function buildGrid(c: CruiseGrid): GridModel {
  const by = new Map<number, { weightLb: number; flow: number[][] }[]>();
  for (const s of c.slices) by.set(s.di, [...(by.get(s.di) ?? []), { weightLb: s.weightLb, flow: s.flow }]);
  const groups = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([di, w]) => ({ di, weights: w.sort((a, b) => a.weightLb - b.weightLb) }));
  return { speedType: c.speedAxis.type, speeds: c.speedAxis.values, alts: c.altAxis, groups, ...(c.isaCorrection ? { isa: c.isaCorrection } : {}) };
}

/** Indice e frazione di interpolazione in un asse crescente; `clamped` se il valore è fuori dall'asse. */
function locate(axis: number[], v: number): { i: number; f: number; clamped: boolean } {
  if (v <= axis[0]) return { i: 0, f: 0, clamped: v < axis[0] };
  const n = axis.length - 1;
  if (v >= axis[n]) return { i: n - 1, f: 1, clamped: v > axis[n] };
  let i = 0;
  while (axis[i + 1] < v) i++;
  return { i, f: (v - axis[i]) / (axis[i + 1] - axis[i]), clamped: false };
}
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** Fattore di consumo per scostamento dall'ISA. Dal file se c'è; altrimenti fisico: a Mach costante il consumo cresce come √(T/T_isa). */
export function isaFactor(g: GridModel | undefined, altFt: number, devC: number): number {
  if (!devC) return 1;
  if (g?.isa) {
    const { devC: d, factor: f } = g.isa;
    const l = locate(d, devC);
    return lerp(f[l.i], f[l.i + 1], l.f);
  }
  const t = isaTempK(altFt);
  return Math.sqrt((t + devC) / t);
}

export interface GridFlow { flow: number; clamped: boolean }

/** Consumo (lb/h) di crociera orizzontale per quota, velocità (KIAS), peso, drag index e scostamento ISA. */
export function gridFlow(g: GridModel, altFt: number, kias: number, weightLb: number, di: number, isaDevC: number): GridFlow {
  const speed = g.speedType === "kcas" ? kias : kiasToTas(kias, altFt) / speedOfSoundKt(altFt);
  const a = locate(g.alts, altFt), s = locate(g.speeds, speed);
  let clamped = a.clamped || s.clamped;
  const table = (flow: number[][]) => {
    const r0 = lerp(flow[a.i][s.i], flow[a.i][s.i + 1], s.f), r1 = lerp(flow[a.i + 1][s.i], flow[a.i + 1][s.i + 1], s.f);
    return lerp(r0, r1, a.f);
  };
  const atDi = (gr: GridModel["groups"][number]) => {
    const ws = gr.weights;
    if (ws.length === 1) { if (weightLb !== ws[0].weightLb) clamped = true; return table(ws[0].flow); }
    const w = locate(ws.map((x) => x.weightLb), weightLb);
    if (w.clamped) clamped = true;
    return lerp(table(ws[w.i].flow), table(ws[w.i + 1].flow), w.f);
  };
  let base: number;
  if (g.groups.length === 1) { if (di !== g.groups[0].di) clamped = true; base = atDi(g.groups[0]); }
  else {
    const d = locate(g.groups.map((x) => x.di), di);
    if (d.clamped) clamped = true;
    base = lerp(atDi(g.groups[d.i]), atDi(g.groups[d.i + 1]), d.f);
  }
  return { flow: base * isaFactor(g, altFt, isaDevC), clamped };
}
