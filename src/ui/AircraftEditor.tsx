import { useEffect, useMemo, useState } from "react";
import simpleTemplate from "../../aircraft/f16c.json?raw";
import gridTemplate from "../../docs/esempio-velivolo-grid.json?raw";
import { parseAircraftFile, PROVENANCE_SOURCES, CONFIDENCE } from "../core/aircraft/format";
import { fuelFlowDetail } from "../core/fuel";
import { kiasToTas } from "../core/atmosphere";
import { speedOfSoundKt } from "../core/speed";
import { downloadBytes, isTauri, aircraftReadDir, writeTextFile } from "../platform";
import { Num } from "./fields";

type Doc = any; // oggetto JSON del file velivolo, modificato in modo immutabile
interface Props { dirs: { bundled: string; user: string } | null; onSaved: () => void; onOpenFolder: (p: string) => void }

const SRC_LABEL: Record<string, string> = { estimate: "Stima", manual: "Manuale (empirico)", "flight-manual": "Manuale di volo", telemetry: "Telemetria DCS" };
const CONF_LABEL: Record<string, string> = { low: "Bassa", medium: "Media", high: "Alta" };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const list = (a: number[]) => a.join(", ");
const parseList = (s: string) => s.split(/[,;\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
const sep = (p: string) => (p.includes("\\") ? "\\" : "/");

/** Editor dei file velivolo: scheda dati, tabelle di consumo (semplice o a griglia, con incolla da Excel), controllo in tempo reale e anteprima. */
export function AircraftEditor({ dirs, onSaved, onOpenFolder }: Props) {
  const [doc, setDoc] = useState<Doc>(() => JSON.parse(simpleTemplate));
  const [fileName, setFileName] = useState<string | null>(null);
  const [files, setFiles] = useState<{ name: string; text: string; user: boolean }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pv, setPv] = useState({ kias: 300, di: 0, weight: 24000, isa: 0 });
  const res = useMemo(() => parseAircraftFile(JSON.stringify(doc)), [doc]);
  const upd = (fn: (d: Doc) => void) => setDoc((d: Doc) => { const n = clone(d); fn(n); return n; });
  const grid = doc.cruise?.model === "grid";

  const refresh = async () => {
    if (!isTauri || !dirs) return;
    const [a, b] = await Promise.all([aircraftReadDir(dirs.bundled), aircraftReadDir(dirs.user)]);
    setFiles([...a.map((f) => ({ ...f, user: false })), ...b.map((f) => ({ ...f, user: true }))]);
  };
  const open = (f: { name: string; text: string; user: boolean }) => {
    try { setDoc(JSON.parse(f.text)); setFileName(f.user ? f.name : null); setMsg(f.user ? null : "File del programma: si salva come copia nella tua cartella."); } catch { setMsg(`${f.name}: JSON non valido`); }
  };
  const fresh = (text: string) => { setDoc(JSON.parse(text)); setFileName(null); setMsg(null); };
  const save = async () => {
    if (res.errors.length) { setMsg("Correggi gli errori prima di salvare."); return; }
    const name = `${doc.id}.json`, text = JSON.stringify(doc, null, 2) + "\n";
    if (!isTauri || !dirs) { downloadBytes(name, new TextEncoder().encode(text), "application/json"); setMsg(`Scaricato ${name}: copialo in Documenti\\GMPS\\Velivoli.`); return; }
    const exists = files.some((f) => f.user && f.name === name);
    if (exists && fileName !== name && !confirm(`${name} esiste già nella tua cartella: sovrascrivere?`)) return;
    try { await writeTextFile(dirs.user + sep(dirs.user) + name, text); setFileName(name); setMsg(`Salvato ${name} e ricaricato l'elenco dei velivoli.`); await refresh(); onSaved(); }
    catch (e) { setMsg(`Salvataggio non riuscito: ${String(e)}`); }
  };
  useEffect(() => { void refresh(); }, [dirs]); // eslint-disable-line react-hooks/exhaustive-deps

  // anteprima: consumo per quota alla velocità, drag index, peso e temperatura scelti
  const preview = useMemo(() => {
    if (!res.profile) return null;
    const alts = res.profile.grid ? res.profile.grid.alts : res.profile.flowTable.map((r) => r.altFt);
    const pts = alts.map((a) => ({ alt: a, ...fuelFlowDetail(res.profile!, a, pv.kias, pv.weight, "level", { dragIndex: pv.di, isaDevC: pv.isa }) }));
    return { pts, mach: (alt: number) => kiasToTas(pv.kias, alt) / speedOfSoundKt(alt) };
  }, [res.profile, pv]);

  const setNum = (path: (string | number)[]) => (v: number) => upd((d) => { let o = d; for (const k of path.slice(0, -1)) o = o[k]; o[path[path.length - 1]] = v; });
  const F = (label: string, path: (string | number)[], opts: { step?: number; min?: number; w?: number } = {}) => {
    let v: any = doc; for (const k of path) v = v?.[k];
    return <label>{label} <Num w={opts.w ?? 90} step={opts.step ?? 1} min={opts.min} value={v} onChange={setNum(path)} /></label>;
  };
  const text = (label: string, get: string | undefined, set: (v: string) => void, w = 200) => <label>{label} <input style={{ width: w }} value={get ?? ""} onChange={(e) => set(e.target.value)} /></label>;

  const paste = (si: number, i: number, j: number) => (e: React.ClipboardEvent) => {
    const t = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(t)) return;
    e.preventDefault();
    const rows = t.trim().split(/\r?\n/).map((r) => r.split(/\t/).map((x) => Number(x.replace(",", "."))));
    upd((d) => rows.forEach((r, a) => r.forEach((v, b) => { const row = d.cruise.slices[si].flow[i + a]; if (row && j + b < row.length && Number.isFinite(v)) row[j + b] = v; })));
  };
  /** Cambia gli assi mantenendo le celle già inserite (le nuove si riempiono con l'ultima). */
  const resize = (alts: number[], speeds: number[]) => upd((d) => {
    const c = d.cruise; const oldA = c.altAxis.length, oldS = c.speedAxis.values.length;
    for (const s of c.slices) s.flow = alts.map((_, i) => speeds.map((__, j) => s.flow[Math.min(i, oldA - 1)]?.[Math.min(j, oldS - 1)] ?? 1000));
    c.altAxis = alts; c.speedAxis.values = speeds;
  });

  return (
    <div className="panel aced" data-ae="root">
      <h3>Editor velivoli</h3>
      <div className="ae-bar">
        <button onClick={() => fresh(simpleTemplate)} data-ae="new-simple" title="Nuovo velivolo con consumo per quota (modello semplice)">Nuovo (semplice)</button>
        <button onClick={() => fresh(gridTemplate)} data-ae="new-grid" title="Nuovo velivolo con griglia quota × velocità × drag index × peso">Nuovo (a griglia)</button>
        <button onClick={() => { upd((d) => { d.id = `${d.id}-copia`; d.name = `${d.name} (copia)`; }); setFileName(null); }} data-ae="dup">Duplica</button>
        <span className="grow" />
        {dirs && <button onClick={() => onOpenFolder(dirs.user)}>Apri cartella</button>}
        <button className="primary" onClick={() => void save()} disabled={res.errors.length > 0} data-ae="save">{isTauri ? "Salva nella cartella" : "Scarica .json"}</button>
      </div>
      {isTauri && files.length > 0 && (
        <label>Apri file <select value="" onChange={(e) => { const f = files[Number(e.target.value)]; if (f) open(f); }} data-ae="open">
          <option value="">— scegli —</option>
          {files.map((f, i) => <option key={i} value={i}>{f.user ? "utente" : "programma"} / {f.name}</option>)}
        </select></label>
      )}
      {msg && <div className="hint" data-ae="msg">{msg}</div>}
      <div className={`ae-check ${res.errors.length ? "bad" : "ok"}`} data-ae="check">
        {res.errors.length ? <><b>⚠ {res.errors.length} {res.errors.length === 1 ? "errore" : "errori"}</b><ul>{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></> : <b>✓ File valido</b>}
        {res.warnings.length > 0 && <ul>{res.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      </div>

      <div className="hd-sec">Dati generali</div>
      <div className="hd-row">
        {text("Id", doc.id, (v) => upd((d) => { d.id = v; }), 150)}
        {text("Nome", doc.name, (v) => upd((d) => { d.name = v; }), 220)}
      </div>
      <div className="hd-row">
        <label>Origine dei dati <select value={doc.provenance?.source ?? "estimate"} onChange={(e) => upd((d) => { d.provenance = { ...d.provenance, source: e.target.value }; })} data-ae="source">
          {PROVENANCE_SOURCES.map((s) => <option key={s} value={s}>{SRC_LABEL[s]}</option>)}</select></label>
        <label>Affidabilità <select value={doc.provenance?.confidence ?? "low"} onChange={(e) => upd((d) => { d.provenance = { ...d.provenance, confidence: e.target.value }; })}>
          {CONFIDENCE.map((s) => <option key={s} value={s}>{CONF_LABEL[s]}</option>)}</select></label>
        {text("Autore", doc.provenance?.author, (v) => upd((d) => { d.provenance = { ...d.provenance, author: v || undefined }; }), 120)}
        {text("Versione DCS", doc.provenance?.dcsVersion, (v) => upd((d) => { d.provenance = { ...d.provenance, dcsVersion: v || undefined }; }), 100)}
      </div>
      <label>Note <textarea rows={2} value={doc.provenance?.notes ?? ""} onChange={(e) => upd((d) => { d.provenance = { ...d.provenance, notes: e.target.value || undefined }; })} /></label>
      <div className="hd-row">
        {F("Peso a vuoto (lb)", ["weights", "emptyLb"], { step: 100 })}
        {F("Carburante interno (lb)", ["weights", "internalFuelLb"], { step: 100 })}
        {F("Fattore salita", ["climb", "flowFactor"], { step: 0.05, w: 70 })}
        {F("Fattore discesa", ["descent", "flowFactor"], { step: 0.05, w: 70 })}
      </div>
      <div className="hd-row">
        {F("Velocità attesa (KIAS)", ["loiter", "kias"], { step: 5, w: 80 })}
        {F("Avviam.+rullaggio (lb)", ["groundOps", "startupTaxiLb"], { step: 10 })}
        {F("Decollo (lb)", ["groundOps", "takeoffLb"], { step: 10 })}
        {F("Taratura", ["calibration"], { step: 0.01, w: 70 })}
      </div>

      <div className="hd-sec">Consumo in crociera</div>
      <div className="hd-row">
        <label>Modello <select value={grid ? "grid" : "simple"} data-ae="model" onChange={(e) => fresh(e.target.value === "grid" ? JSON.stringify({ ...doc, cruise: JSON.parse(gridTemplate).cruise }) : JSON.stringify({ ...doc, cruise: JSON.parse(simpleTemplate).cruise }))}>
          <option value="simple">Semplice (per quota)</option><option value="grid">A griglia (quota × velocità × drag index × peso)</option></select></label>
        <span className="hint">Cambiare modello sostituisce la tabella di consumo con un modello di partenza.</span>
      </div>

      {!grid && doc.cruise && (<>
        <div className="hd-row">
          {F("Velocità di riferimento (KIAS)", ["cruise", "refKias"], { step: 5, w: 80 })}
          {F("Peso di riferimento (lb)", ["cruise", "refGrossWeightLb"], { step: 100 })}
          {F("Sensibilità al peso", ["cruise", "weightSensitivity"], { step: 0.01, w: 70 })}
        </div>
        <table className="grid ae-tbl"><thead><tr><th>Quota (ft)</th><th>Consumo (lb/h)</th><th></th></tr></thead><tbody>
          {doc.cruise.flowTable.map((r: any, i: number) => (
            <tr key={i}>
              <td><Num w={90} step={1000} value={r.altFt} onChange={setNum(["cruise", "flowTable", i, "altFt"])} /></td>
              <td><Num w={90} step={50} value={r.lbPerHr} onChange={setNum(["cruise", "flowTable", i, "lbPerHr"])} /></td>
              <td><button onClick={() => upd((d) => d.cruise.flowTable.splice(i, 1))} disabled={doc.cruise.flowTable.length <= 2}>✕</button></td>
            </tr>))}
        </tbody></table>
        <button onClick={() => upd((d) => { const t = d.cruise.flowTable, l = t[t.length - 1]; t.push({ altFt: l.altFt + 10000, lbPerHr: l.lbPerHr }); })}>＋ Riga</button>
      </>)}

      {grid && doc.cruise && (<>
        <div className="hd-row">
          <label>Asse velocità <select value={doc.cruise.speedAxis.type} onChange={(e) => upd((d) => { d.cruise.speedAxis.type = e.target.value; })}><option value="mach">Mach</option><option value="kcas">KCAS (nodi)</option></select></label>
          <label>Velocità <input style={{ width: 200 }} defaultValue={list(doc.cruise.speedAxis.values)} key={"s" + doc.cruise.speedAxis.values.length} data-ae="speeds"
            onBlur={(e) => { const v = parseList(e.target.value); if (v.length >= 2) resize(doc.cruise.altAxis, v); }} /></label>
          <label>Quote (ft) <input style={{ width: 260 }} defaultValue={list(doc.cruise.altAxis)} key={"a" + doc.cruise.altAxis.length} data-ae="alts"
            onBlur={(e) => { const v = parseList(e.target.value); if (v.length >= 2) resize(v, doc.cruise.speedAxis.values); }} /></label>
        </div>
        <div className="hint">Ogni fetta vale per un drag index e un peso. Puoi incollare in una tabella un blocco copiato da Excel (celle separate da tabulazione).</div>
        {doc.cruise.slices.map((s: any, si: number) => (
          <div key={si} className="ae-slice" data-ae="slice">
            <div className="hd-row">
              <label>Drag index <Num w={70} step={5} min={0} value={s.di} onChange={setNum(["cruise", "slices", si, "di"])} /></label>
              <label>Peso (lb) <Num w={90} step={500} value={s.weightLb} onChange={setNum(["cruise", "slices", si, "weightLb"])} /></label>
              <button onClick={() => upd((d) => d.cruise.slices.splice(si + 1, 0, clone(d.cruise.slices[si])))} title="Duplica la fetta">⧉</button>
              <button onClick={() => upd((d) => d.cruise.slices.splice(si, 1))} disabled={doc.cruise.slices.length <= 1} title="Elimina la fetta">✕</button>
            </div>
            <table className="grid ae-tbl"><thead><tr><th>Quota \ {doc.cruise.speedAxis.type === "mach" ? "Mach" : "KCAS"}</th>{doc.cruise.speedAxis.values.map((v: number, j: number) => <th key={j}>{v}</th>)}</tr></thead>
              <tbody>{doc.cruise.altAxis.map((a: number, i: number) => (
                <tr key={i}><th>{a}</th>{doc.cruise.speedAxis.values.map((_: number, j: number) => (
                  <td key={j}><input type="number" style={{ width: 64 }} value={s.flow[i]?.[j] ?? ""} onPaste={paste(si, i, j)}
                    onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) setNum(["cruise", "slices", si, "flow", i, j])(v); }} /></td>))}</tr>))}
              </tbody></table>
          </div>
        ))}
        <button onClick={() => upd((d) => { const l = clone(d.cruise.slices[d.cruise.slices.length - 1]); l.di += 50; d.cruise.slices.push(l); })} data-ae="add-slice">＋ Fetta</button>
        <div className="hd-row" style={{ marginTop: 8 }}>
          <label className="pf-chk"><input type="checkbox" checked={!!doc.cruise.isaCorrection} onChange={(e) => upd((d) => { if (e.target.checked) d.cruise.isaCorrection = { devC: [-20, 0, 20], factor: [0.97, 1, 1.04] }; else delete d.cruise.isaCorrection; })} /> Correzione per la temperatura (scostamento ISA)</label>
          {doc.cruise.isaCorrection && (<>
            <label>°C <input style={{ width: 130 }} defaultValue={list(doc.cruise.isaCorrection.devC)} onBlur={(e) => upd((d) => { d.cruise.isaCorrection.devC = parseList(e.target.value); })} /></label>
            <label>Fattori <input style={{ width: 150 }} defaultValue={list(doc.cruise.isaCorrection.factor)} onBlur={(e) => upd((d) => { d.cruise.isaCorrection.factor = parseList(e.target.value); })} /></label>
          </>)}
          {!doc.cruise.isaCorrection && <span className="hint">Senza correzione GMPS usa una formula fisica approssimata (√(T/T_isa)).</span>}
        </div>
      </>)}

      <div className="hd-sec">Anteprima del consumo (crociera orizzontale)</div>
      <div className="hd-row">
        <label>KIAS <Num w={70} step={10} value={pv.kias} onChange={(v) => setPv((p) => ({ ...p, kias: v }))} /></label>
        {grid && <label>Drag index <Num w={70} step={5} min={0} value={pv.di} onChange={(v) => setPv((p) => ({ ...p, di: v }))} /></label>}
        <label>Peso (lb) <Num w={90} step={500} value={pv.weight} onChange={(v) => setPv((p) => ({ ...p, weight: v }))} /></label>
        {grid && <label>ISA ± °C <Num w={60} step={5} value={pv.isa} onChange={(v) => setPv((p) => ({ ...p, isa: v }))} /></label>}
      </div>
      {preview ? <PreviewChart pts={preview.pts} mach={preview.mach} /> : <div className="hint">Correggi gli errori per vedere l'anteprima.</div>}
    </div>
  );
}

function PreviewChart({ pts, mach }: { pts: { alt: number; flow: number; clamped: boolean }[]; mach: (alt: number) => number }) {
  const W = 560, H = 190, ML = 52, MR = 12, MT = 10, MB = 28;
  const maxF = Math.max(...pts.map((p) => p.flow)) * 1.1, maxA = Math.max(...pts.map((p) => p.alt)) || 1;
  const x = (a: number) => ML + (a / maxA) * (W - ML - MR), y = (f: number) => MT + (1 - f / maxF) * (H - MT - MB);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pf-svg" data-ae="chart" fontFamily="system-ui, sans-serif">
      <rect width={W} height={H} fill="#0e1319" />
      {[0, 0.25, 0.5, 0.75, 1].map((k) => <g key={k}><line x1={ML} x2={W - MR} y1={y(maxF * k)} y2={y(maxF * k)} stroke="#26303b" /><text x={ML - 6} y={y(maxF * k) + 3} fill="#8b98a7" fontSize="10" textAnchor="end">{Math.round(maxF * k)}</text></g>)}
      <polyline fill="none" stroke="#4cc9f0" strokeWidth="2" points={pts.map((p) => `${x(p.alt)},${y(p.flow)}`).join(" ")} />
      {pts.map((p) => (
        <g key={p.alt}><circle cx={x(p.alt)} cy={y(p.flow)} r="3.5" fill={p.clamped ? "#ffb020" : "#4cc9f0"}><title>{`${p.alt} ft · M${mach(p.alt).toFixed(2)} · ${Math.round(p.flow)} lb/h${p.clamped ? " (fuori dai dati)" : ""}`}</title></circle>
          <text x={x(p.alt)} y={H - MB + 14} fill="#8b98a7" fontSize="10" textAnchor="middle">{p.alt / 1000}k</text></g>
      ))}
      <text x={ML} y={H - 4} fill="#8b98a7" fontSize="10">quota (ft) — lb/h; punti arancioni = fuori dai dati della tabella</text>
    </svg>
  );
}
