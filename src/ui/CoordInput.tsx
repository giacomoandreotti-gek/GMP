import { useEffect, useState } from "react";
import { formatCoord, parseCoord, type CoordFormat } from "../core/coords";

interface Props {
  lat: number; lon: number; format: CoordFormat;
  onChange: (lat: number, lon: number) => void;
  width?: number;
  disabled?: boolean;
}

/** Campo coordinate che mostra e legge il formato scelto (decimali, DMS, DDM, MGRS). */
export function CoordInput({ lat, lon, format, onChange, width = 190, disabled = false }: Props) {
  const shown = formatCoord(lat, lon, format);
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(shown); setBad(false); }, [shown]);
  const commit = () => {
    const p = parseCoord(text);
    if (!p) { setBad(true); return; }
    setBad(false);
    if (Math.abs(p.lat - lat) > 1e-9 || Math.abs(p.lon - lon) > 1e-9) onChange(p.lat, p.lon);
  };
  return (
    <input className={bad ? "bad" : ""} style={{ width }} value={text} spellCheck={false} disabled={disabled}
      title={disabled ? "Bloccato" : bad ? "Coordinata non riconosciuta" : "Scrivi una coordinata in uno qualsiasi dei formati"}
      onChange={(e) => setText(e.target.value)} onBlur={() => { commit(); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setText(shown); setBad(false); } }} />
  );
}
