import { useMemo, useState } from "react";
import type { Airport, AeroDb } from "../aero/db";
import { navaidsNear, searchAirports } from "../aero/db";

const FT_TO_M = 0.3048;
const navFreq = (type: string, khz: number) => (/VOR|DME|TACAN|VORTAC/.test(type) && khz > 30000 ? `${(khz / 1000).toFixed(2)} MHz` : `${khz} kHz`);

interface Props {
  db: AeroDb | null;
  busy: string | null;
  error: string | null;
  selected: Airport | null;
  isTauri: boolean;
  onDownload: () => void;
  onFolder: () => void;
  onSelect: (a: Airport | null) => void;
  onUseAs: (a: Airport, as: "dep" | "arr") => void;
  onClear: () => void;
  show: { apt: boolean; nav: boolean };
  onShow: (s: { apt: boolean; nav: boolean }) => void;
}

export function AeroPanel({ db, busy, error, selected, isTauri, onDownload, onFolder, onSelect, onUseAs, onClear, show, onShow }: Props) {
  const [q, setQ] = useState("");
  const results = useMemo(() => (db ? searchAirports(db, q, 12) : []), [db, q]);
  const navs = useMemo(() => (db && selected ? navaidsNear(db, selected.lat, selected.lon, 30).slice(0, 8) : []), [db, selected]);

  return (
    <div className="panel">
      <h3>Aeroporti e radioaiuti</h3>
      {!db && (
        <>
          <p className="hint">Nessun database caricato. Il database mondiale OurAirports (pubblico dominio) si scarica una volta e resta nell'app.</p>
          <div className="btnrow">
            <button onClick={onDownload} disabled={!!busy}>{busy ?? "Scarica OurAirports"}</button>
            <button onClick={onFolder} disabled={!isTauri || !!busy} title="Cartella con airports.csv nel formato OurAirports">Da cartella CSV…</button>
          </div>
        </>
      )}
      {error && <p className="err">{error}</p>}
      {db && (
        <>
          <p className="hint">{db.source}: {db.airports.length.toLocaleString("it-IT")} aeroporti, {db.navaids.length.toLocaleString("it-IT")} radioaiuti. Clic su un simbolo verde della mappa o cerca qui.</p>
          <div className="btnrow">
            <label><input type="checkbox" checked={show.apt} onChange={(e) => onShow({ ...show, apt: e.target.checked })} /> Aeroporti</label>
            <label><input type="checkbox" checked={show.nav} onChange={(e) => onShow({ ...show, nav: e.target.checked })} /> VOR · VORTAC · TACAN · DME · NDB</label>
          </div>
          <input value={q} placeholder="ICAO, IATA, nome o città…" onChange={(e) => setQ(e.target.value)} />
          {results.length > 0 && (
            <ul className="aerolist">
              {results.map((a) => (
                <li key={a.id} onClick={() => { onSelect(a); setQ(""); }}>
                  <b>{a.ident}</b> {a.name} <span className="muted">{a.city}, {a.country}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {selected && (
        <div className="aerocard">
          <div className="row"><b>{selected.ident}{selected.iata ? ` / ${selected.iata}` : ""}</b><button onClick={() => onSelect(null)} title="Chiudi">✕</button></div>
          <div>{selected.name}</div>
          <div className="muted">{selected.city}, {selected.country} · quota {selected.elevFt} ft ({Math.round(selected.elevFt * FT_TO_M)} m)</div>
          <div className="btnrow">
            <button onClick={() => onUseAs(selected, "dep")}>Usa come decollo</button>
            <button onClick={() => onUseAs(selected, "arr")}>Usa come atterraggio</button>
          </div>
          {selected.runways.length > 0 && (<>
            <h4>Piste</h4>
            <table className="mini"><tbody>
              {selected.runways.map((r, i) => (
                <tr key={i} className={r.closed ? "off" : ""}>
                  <td>{r.le}/{r.he}</td>
                  <td>{r.leHdg !== null ? `${Math.round(r.leHdg)}°/${Math.round(r.heHdg ?? (r.leHdg + 180) % 360)}°` : "—"}</td>
                  <td>{Math.round(r.lengthFt * FT_TO_M)} m</td><td>{r.surface || "—"}</td><td>{r.closed ? "chiusa" : r.lighted ? "luci" : ""}</td>
                </tr>
              ))}
            </tbody></table>
            <p className="hint">Direzioni vere.</p>
          </>)}
          {selected.freqs.length > 0 && (<>
            <h4>Frequenze</h4>
            <table className="mini"><tbody>
              {selected.freqs.map((f, i) => <tr key={i}><td>{f.type}</td><td>{f.mhz.toFixed(3)}</td><td className="muted">{f.desc}</td></tr>)}
            </tbody></table>
          </>)}
          {navs.length > 0 && (<>
            <h4>Radioaiuti entro 30 nm</h4>
            <table className="mini"><tbody>
              {navs.map((n) => <tr key={n.id}><td>{n.ident}</td><td>{n.type}</td><td>{navFreq(n.type, n.freqKhz)}</td><td>{Math.round(n.distNm)} nm</td></tr>)}
            </tbody></table>
          </>)}
        </div>
      )}
      {db && <div className="btnrow"><button onClick={onClear}>Chiudi database</button></div>}
    </div>
  );
}
