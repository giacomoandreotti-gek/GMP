import { useMemo, useState } from "react";
import type { ImportOptions, MizFile, Side } from "../dcs/miz";

const SIDE: Record<Side, string> = { blue: "BLUE", red: "RED", neutrals: "Neutrale" };
const CAT: Record<string, string> = { plane: "aereo", helicopter: "elicottero" };

export function ImportMizDialog({ miz, onCancel, onImport }: { miz: MizFile; onCancel: () => void; onImport: (o: ImportOptions) => void }) {
  const anyPlayer = miz.groups.some((g) => g.players > 0);
  const [onlyPlayers, setOnlyPlayers] = useState(anyPlayer);
  const [sel, setSel] = useState<Set<number>>(() => new Set(miz.groups.filter((g) => g.players > 0).map((g) => g.groupId)));
  const [weather, setWeather] = useState(true);
  const firstSide = miz.groups.find((g) => sel.has(g.groupId))?.side;
  const [threats, setThreats] = useState<"auto" | "none" | Side>("auto");
  const threatSide: Side | null = threats === "none" ? null : threats === "auto" ? (firstSide === "red" ? "blue" : firstSide === "blue" ? "red" : null) : threats;
  const shown = useMemo(() => miz.groups.filter((g) => !onlyPlayers || g.players > 0), [miz, onlyPlayers]);
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="modal" onPointerDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog">
        <h3>Importa missione DCS</h3>
        <p className="hint"><b>{miz.name}</b> · teatro {miz.theatre.label} · {miz.groups.length} gruppi aerei
          {!miz.theatre.verified && <span className="err"> · proiezione di questo teatro non ancora verificata</span>}</p>
        <label className="inline"><input type="checkbox" checked={onlyPlayers} onChange={(e) => setOnlyPlayers(e.target.checked)} /> Solo gruppi con slot giocatore</label>
        <div className="grplist">
          {shown.map((g) => (
            <label key={g.groupId} className="inline grp">
              <input type="checkbox" checked={sel.has(g.groupId)} onChange={() => toggle(g.groupId)} />
              <span className={`side ${g.side}`}>{SIDE[g.side]}</span>
              <b>{g.name}</b>
              <span className="muted">{g.units}× {g.type} ({CAT[g.category]}), {g.points} punti{g.players ? `, ${g.players} slot giocatore` : ""}</span>
            </label>
          ))}
          {!shown.length && <div className="empty">Nessun gruppo da mostrare.</div>}
        </div>
        <label className="inline"><input type="checkbox" checked={weather} onChange={(e) => setWeather(e.target.checked)} /> Importa meteo e vento</label>
        <label className="inline">Minacce (SAM/AAA):{" "}
          <select value={threats} onChange={(e) => setThreats(e.target.value as typeof threats)}>
            <option value="auto">Coalizione avversaria{threatSide ? ` (${SIDE[threatSide]})` : ""}</option>
            <option value="none">Non importare</option>
            <option value="red">RED</option><option value="blue">BLUE</option>
          </select>
        </label>
        <div className="btnrow">
          <button className="primary" disabled={sel.size === 0}
            onClick={() => onImport({ groupIds: [...sel], threatsOf: threatSide, weather })}>Importa {sel.size} {sel.size === 1 ? "volo" : "voli"}</button>
          <button onClick={onCancel}>Annulla</button>
        </div>
        <p className="hint">L'importazione sostituisce la missione corrente.</p>
      </div>
    </div>
  );
}
