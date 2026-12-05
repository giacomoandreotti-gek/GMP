import { useEffect, useMemo, useRef, useState } from "react";
import type { Flight } from "../core/types";
import { computeProfile, DEFAULT_PROFILE_OPTS, profileBbox, type Profile, type ProfileOpts } from "../profile/profile";
import type { DemSampler } from "../los/dem";

interface Props {
  flights: Flight[];
  activeId: string;
  getSampler: () => DemSampler;
  demKey: string;
}

const W = 900, H = 340, ML = 54, MR = 16, MT = 22, MB = 40;
const fmt = (n: number) => Math.round(n).toLocaleString("it-IT");

export function ProfilePanel({ flights, activeId, getSampler, demKey }: Props) {
  const [fid, setFid] = useState(activeId);
  const [opts, setOpts] = useState<ProfileOpts>(DEFAULT_PROFILE_OPTS);
  const [show, setShow] = useState({ red: true, terrain: true, msa: true, dist: true, alt: true });
  const [prof, setProf] = useState<Profile | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => { setFid(activeId); }, [activeId]);
  const flight = flights.find((f) => f.id === fid) ?? flights[0];
  const key = flight ? flight.waypoints.map((w) => `${w.id}:${w.lat.toFixed(5)},${w.lon.toFixed(5)},${w.altFt},${w.altRef ?? "msl"}`).join("|") + `|${opts.stepNm}|${opts.corridorNm}|${opts.clearanceFt}|${demKey}` : "";

  useEffect(() => {
    if (!flight || flight.waypoints.length < 2) { setProf(null); setMsg(null); return; }
    let dead = false;
    setMsg("Caricamento del terreno…");
    void (async () => {
      const s = getSampler();
      const r = await s.ensure(profileBbox(flight.waypoints, opts.corridorNm));
      if (dead) return;
      setMsg(r.missing === r.total ? "Dati del terreno non disponibili (rete assente o niente HGT): il suolo vale 0 m." : r.missing > 0 ? `Terreno parziale: ${r.missing}/${r.total} tile mancanti.` : null);
      setProf(computeProfile(flight.waypoints, (la, lo) => s.elev(la, lo), opts));
    })();
    return () => { dead = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const geo = useMemo(() => {
    if (!prof) return null;
    const top = Math.max(prof.maxTerrFt, prof.maxAltFt, prof.overallMsaFt) * 1.08 + 500;
    const x = (nm: number) => ML + (nm / Math.max(0.1, prof.totalNm)) * (W - ML - MR);
    const y = (ft: number) => MT + (1 - Math.max(0, ft) / top) * (H - MT - MB);
    return { top, x, y };
  }, [prof]);

  const save = () => {
    const svg = svgRef.current; if (!svg || !prof) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = W * 2; c.height = (H + 20) * 2;
      const g = c.getContext("2d")!; g.fillStyle = "#0e1319"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement("a"); a.download = `profilo-${flight?.callsign ?? "volo"}.png`; a.href = c.toDataURL("image/png"); a.click();
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  };

  const num = (k: keyof ProfileOpts, label: string, min: number, max: number, step: number) => (
    <label className="pf-num">{label}
      <input type="number" min={min} max={max} step={step} value={opts[k]} data-pf={k}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setOpts((o) => ({ ...o, [k]: Math.max(min, Math.min(max, v)) })); }} />
    </label>
  );
  const chk = (k: keyof typeof show, label: string) => (
    <label className="pf-chk"><input type="checkbox" checked={show[k]} data-pfshow={k} onChange={(e) => setShow((s) => ({ ...s, [k]: e.target.checked }))} /> {label}</label>
  );

  return (
    <div className="panel profile">
      <h3>Profilo verticale</h3>
      <div className="pf-bar">
        <label className="pf-flight">Volo
          <select value={flight?.id ?? ""} onChange={(e) => setFid(e.target.value)} data-pf="flight">
            {flights.map((f) => <option key={f.id} value={f.id}>{f.callsign}</option>)}
          </select>
        </label>
        {num("clearanceFt", "Margine (ft)", 0, 10000, 100)}
        {num("corridorNm", "Corridoio ± (NM)", 0, 30, 1)}
        {num("stepNm", "Passo (NM)", 0.1, 5, 0.1)}
        <button onClick={save} disabled={!prof} data-pf="png" title="Salva il profilo come immagine PNG">Salva PNG</button>
      </div>
      <div className="pf-checks">{chk("alt", "Quota di volo")}{chk("terrain", "Terreno")}{chk("msa", "MSA")}{chk("red", "Zona rossa")}{chk("dist", "Distanze")}</div>
      {msg && <div className="hint" data-pf="msg">{msg}</div>}
      {!flight || flight.waypoints.length < 2 ? <div className="hint">Servono almeno due waypoint nel volo.</div> : null}
      {prof && geo && (
        <>
          <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H + 20}`} className="pf-svg" data-pf="chart" fontFamily="system-ui, sans-serif">
            <rect x="0" y="0" width={W} height={H + 20} fill="#0e1319" />
            {[0, 1, 2, 3, 4, 5].map((i) => { const ft = (geo.top / 5) * i; return (
              <g key={i}><line x1={ML} x2={W - MR} y1={geo.y(ft)} y2={geo.y(ft)} stroke="#26303b" strokeWidth="1" />
                <text x={ML - 6} y={geo.y(ft) + 3} fill="#8b98a7" fontSize="10" textAnchor="end">{fmt(Math.round(ft / 100) * 100)}</text></g>); })}
            <text x="12" y={H / 2} fill="#8b98a7" fontSize="10" transform={`rotate(-90 12 ${H / 2})`} textAnchor="middle">ft MSL</text>
            {show.terrain && <path d={`M${geo.x(prof.stations[0].nm)},${geo.y(0)} ` + prof.stations.map((s) => `L${geo.x(s.nm)},${geo.y(s.terrFt)}`).join(" ") + ` L${geo.x(prof.totalNm)},${geo.y(0)} Z`} fill="#4a3f2c" stroke="#a08a5a" strokeWidth="1.2" data-pf="terrain" />}
            {show.red && prof.red.map((r, i) => {
              const ss = prof.stations.filter((s) => s.nm >= r.startNm - 1e-6 && s.nm <= r.endNm + 1e-6);
              if (ss.length < 2) return null;
              const d = ss.map((s) => `${geo.x(s.nm)},${geo.y(Math.max(s.altFt, s.terrFt))}`).join(" L") + " L" + [...ss].reverse().map((s) => `${geo.x(s.nm)},${geo.y(s.terrFt + opts.clearanceFt)}`).join(" L");
              return <path key={i} d={`M${d} Z`} fill="#e5484d" fillOpacity=".45" stroke="#e5484d" strokeWidth="1" data-pf="red" />;
            })}
            {show.msa && prof.legs.map((l) => (
              <g key={l.toId}>
                <line x1={geo.x(l.startNm)} x2={geo.x(l.endNm)} y1={geo.y(l.msaFt)} y2={geo.y(l.msaFt)} stroke="#ff6b6b" strokeWidth="1.5" strokeDasharray="6 4" data-pf="msa" />
                {geo.x(l.endNm) - geo.x(l.startNm) > 34 && <text x={(geo.x(l.startNm) + geo.x(l.endNm)) / 2} y={geo.y(l.msaFt) - 4} fill="#ff8a8a" fontSize="13" fontWeight="700" textAnchor="middle">{fmt(l.msaFt)}</text>}
              </g>
            ))}
            {show.alt && <polyline fill="none" stroke="#4cc9f0" strokeWidth="2.2" points={prof.wps.map((w) => `${geo.x(w.nm)},${geo.y(w.altFt)}`).join(" ")} data-pf="alt" />}
            {prof.wps.map((w, i) => (
              <g key={w.id}>
                <line x1={geo.x(w.nm)} x2={geo.x(w.nm)} y1={MT} y2={H - MB} stroke="#8b98a7" strokeOpacity=".35" strokeDasharray="2 3" />
                {show.alt && <circle cx={geo.x(w.nm)} cy={geo.y(w.altFt)} r="3.5" fill="#4cc9f0" />}
                <text x={geo.x(w.nm)} y={H - MB + 14} fill="#d7dee6" fontSize="11" fontWeight="600" textAnchor="middle">{i + 1}</text>
                <text x={geo.x(w.nm)} y={H - MB + 26} fill="#8b98a7" fontSize="9" textAnchor="middle">{w.name.length > 10 ? w.name.slice(0, 9) + "…" : w.name}</text>
                {show.alt && <text x={geo.x(w.nm)} y={geo.y(w.altFt) - 7} fill="#9fe3f7" fontSize="10" textAnchor="middle">{fmt(w.altFt)}</text>}
              </g>
            ))}
            {show.dist && prof.legs.map((l) => geo.x(l.endNm) - geo.x(l.startNm) > 40 && (
              <text key={l.toId} x={(geo.x(l.startNm) + geo.x(l.endNm)) / 2} y={H - MB + 38} fill="#8b98a7" fontSize="10" textAnchor="middle">{l.nm.toFixed(1)} NM</text>
            ))}
            <g transform={`translate(${W - MR - 150},${MT + 4})`}>
              <rect width="150" height="22" rx="4" fill="#1b232d" stroke="#ff6b6b" />
              <text x="75" y="15" fill="#ff8a8a" fontSize="12" fontWeight="700" textAnchor="middle" data-pf="overall">MSA totale: {fmt(prof.overallMsaFt)} ft</text>
            </g>
          </svg>
          <div className="pf-summary" data-pf="summary">
            <span>Rotta {prof.totalNm.toFixed(1)} NM</span>
            <span>Terreno max {fmt(prof.maxTerrFt)} ft</span>
            <span className={prof.red.length ? "bad" : "ok"}>{prof.red.length ? `⚠ ${prof.red.length} tratt${prof.red.length > 1 ? "i" : "o"} sotto il margine di ${fmt(opts.clearanceFt)} ft` : "✓ Margine sul terreno rispettato"}</span>
          </div>
        </>
      )}
      <div className="hint pf-note">NON PER USO NAVIGAZIONALE. L'MSA è il terreno massimo nel corridoio + margine, arrotondato alle 100 ft. Dati DEM approssimati.</div>
    </div>
  );
}
