import type { FuelPlan, FuelUnit, Waypoint } from "../core/types";
import { fmtBrg, fmtFuel, fmtTime } from "./format";
import { toMagnetic } from "../core/geo";

interface Props { waypoints: Waypoint[]; plan: FuelPlan; unit: FuelUnit; magVarDeg: number }

export function FuelPanel({ waypoints, plan, unit, magVarDeg }: Props) {
  const sfx = magVarDeg ? "M" : "V";
  const mag = (d: number) => fmtBrg(toMagnetic(d, magVarDeg));
  const wp = new Map<string, Waypoint>(waypoints.map((w) => [w.id, w]));
  const fuelAt = new Map(plan.perWaypoint.map((x) => [x.id, x]));
  if (waypoints.length < 2) return <div className="empty">Servono almeno 2 waypoint per calcolare il carburante.</div>;
  return (
    <div className="fuelpanel">
      <div className="summary">
        <div><span>Distanza</span><b>{plan.totalDistNm.toFixed(0)} nm</b></div>
        <div><span>Tempo</span><b>{fmtTime(plan.totalTimeMin)}</b></div>
        <div><span>Consumato</span><b>{fmtFuel(plan.totalFuelUsedLb, unit)} {unit}</b></div>
        <div className={`land st-${plan.perWaypoint.at(-1)?.status ?? "ok"}`}><span>All'atterraggio</span><b>{plan.landingFuelLb <= 0 ? "VUOTO" : `${fmtFuel(plan.landingFuelLb, unit)} ${unit}`}</b></div>
      </div>
      {plan.warnings.map((w, i) => <div key={i} className="warn">⚠ {w}</div>)}
      <table className="grid">
        <thead><tr><th>Tratta</th><th>Dist nm</th><th>Rotta {sfx}</th><th>Prua {sfx}</th><th>TAS</th><th>GS</th><th>Vento</th><th>Tempo</th><th>Carb. tratta</th><th>Attesa</th><th>ETA</th><th>Residuo</th></tr></thead>
        <tbody>
          {plan.legs.map((l) => {
            const f = fuelAt.get(l.toId)!;
            return (
              <tr key={l.toId} className={`st-${f.status}`}>
                <td>{wp.get(l.fromId)?.name} → {wp.get(l.toId)?.name}</td>
                <td>{l.distNm.toFixed(1)}</td>
                <td>{mag(l.courseTrue)}</td>
                <td>{mag(l.headingTrue)}</td>
                <td>{Math.round(l.tasKt)}</td>
                <td>{Math.round(l.gsKt)}</td>
                <td>{l.windKt > 0.5 ? `${fmtBrg(l.windDirFrom)}/${Math.round(l.windKt)}` : "—"}</td>
                <td>{fmtTime(l.timeMin)}</td>
                <td>{fmtFuel(l.fuelLb, unit)}</td>
                <td>{l.holdMin > 0 ? `${l.holdMin}′ / ${fmtFuel(l.holdFuelLb, unit)}` : "—"}</td>
                <td>{fmtTime(f.etaMin)}</td>
                <td><b>{f.status === "empty" ? "VUOTO" : fmtFuel(f.fuelRemainingLb, unit)}</b> {f.status !== "ok" && f.status !== "empty" && <span className="badge">{f.status.toUpperCase()}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="hint">Valori in {unit}, per velivolo. Rotte {magVarDeg ? "magnetiche" : "vere (variazione magnetica = 0)"}; vento sempre vero. Ore nel formato h:mm. Il modello del velivolo è approssimato: tarare con voli di prova prima di fidarsi dei numeri.</div>
    </div>
  );
}
