import { useEffect, useState } from "react";
import type { FuelUnit } from "../core/types";
import { fmtClock, parseClock } from "../core/timing";
import { fromUnit, toUnit } from "./format";

export function FuelInput({ label, lb, unit, onChange }: { label: string; lb: number; unit: FuelUnit; onChange: (lb: number) => void }) {
  return (
    <label>{label} ({unit})
      <input type="number" step={unit === "kg" ? 50 : 100} min={0} value={Math.round(toUnit(lb, unit))}
        onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(fromUnit(v, unit)); }} />
    </label>
  );
}

export function Num({ value, onChange, step = 1, min, max, w = 70 }:
  { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; w?: number }) {
  return <input type="number" style={{ width: w }} value={Number.isFinite(value) ? value : ""} step={step} min={min} max={max}
    onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(v); }} />;
}

/** Orario Zulu "HH:MM". */
export function ClockInput({ min, onChange, w = 80 }: { min: number; onChange: (min: number) => void; w?: number }) {
  const shown = fmtClock(min);
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(shown); setBad(false); }, [shown]);
  const commit = () => {
    const v = parseClock(text);
    if (v === null) { setBad(true); return; }
    setBad(false); if (v !== Math.round(min)) onChange(v);
  };
  return <input className={bad ? "bad" : ""} style={{ width: w }} value={text} title="Orario Zulu, es. 12:30"
    onChange={(e) => setText(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

/** Lucchetto per bloccare/sbloccare un elemento. `forced` = blocco globale attivo. */
export function LockButton({ locked, forced, onToggle }: { locked: boolean; forced?: boolean; onToggle: () => void }) {
  return (
    <button className={`lock ${locked || forced ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); onToggle(); }}
      title={forced ? "Bloccato dal pulsante «Blocca tutto»" : locked ? "Bloccato: clic per sbloccare" : "Sbloccato: clic per bloccare"}>
      {locked || forced ? "🔒" : "🔓"}
    </button>
  );
}
