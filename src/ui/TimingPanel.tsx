import type { Flight, FuelPlan } from "../core/types";
import { STARTUP_BEFORE_TAKEOFF_MIN, TAXI_BEFORE_TAKEOFF_MIN, fmtClock, syncReport, type FlightTimes } from "../core/timing";
import { fmtTime } from "./format";

export interface TimedFlight { flight: Flight; plan: FuelPlan; times: FlightTimes }

export function TimingPanel({ rows, activeId }: { rows: TimedFlight[]; activeId: string }) {
  const active = rows.find((r) => r.flight.id === activeId);
  const sync = syncReport(rows.map((r) => ({ flight: r.flight, times: r.times })));
  if (!active) return null;
  const wps = active.flight.waypoints;
  const sign = (n: number) => (n > 0 ? "+" : "") + n.toFixed(1);
  return (
    <div className="timing">
      <div>
        <h4>{active.flight.callsign}: orari per waypoint</h4>
        {wps.length < 2 ? <div className="empty">Servono almeno 2 waypoint.</div> : (
          <table className="grid">
            <thead><tr><th>#</th><th>Waypoint</th><th>Orario</th><th>Da decollo</th></tr></thead>
            <tbody>
              {wps.map((w, i) => (
                <tr key={w.id} className={w.id === active.flight.totWaypointId ? "sel" : ""}>
                  <td>{i + 1}</td><td>{w.name}{w.id === active.flight.totWaypointId ? "  (TOT)" : ""}</td>
                  <td className="mono">{fmtClock(active.times.clock.get(w.id) ?? 0)}</td>
                  <td className="mono">{fmtTime(active.plan.perWaypoint.find((x) => x.id === w.id)?.etaMin ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {active.times.totDeltaMin !== null && active.flight.timingMode === "takeoff" && (
          <div className={Math.abs(active.times.totDeltaMin) < 0.5 ? "ok" : "warn"}>
            Con decollo alle {fmtClock(active.times.takeoffMin)} arrivi al TOT con {sign(active.times.totDeltaMin)} min
            ({active.times.totDeltaMin > 0 ? "in ritardo" : active.times.totDeltaMin < 0 ? "in anticipo" : "puntuale"}).
            {active.times.speedFactor && ` Per rispettarlo serve una velocità media ×${active.times.speedFactor.toFixed(2)}.`}
          </div>
        )}
        {active.flight.timingMode === "tot" && <div className="hint">Modalità TOT: decollo calcolato alle <b>{fmtClock(active.times.takeoffMin)}</b>.</div>}
      </div>
      <div>
        <h4>Sincronizzazione dei TOT</h4>
        {sync.length === 0 ? <div className="empty">Nessun volo ha un TOT definito.</div> : (
          <table className="grid">
            <thead><tr><th>Volo</th><th title={`Decollo −${STARTUP_BEFORE_TAKEOFF_MIN} min`}>Startup</th><th title={`Decollo −${TAXI_BEFORE_TAKEOFF_MIN} min`}>Taxi</th><th>Decollo</th><th>TOT</th><th>Offset dal primo</th></tr></thead>
            <tbody>
              {sync.map((s) => {
                const r = rows.find((x) => x.flight.id === s.flightId)!;
                return (
                  <tr key={s.flightId}>
                    <td><span className="swatch" style={{ background: r.flight.color }} />{s.callsign}</td>
                    <td className="mono">{fmtClock(r.times.takeoffMin - STARTUP_BEFORE_TAKEOFF_MIN)}</td>
                    <td className="mono">{fmtClock(r.times.takeoffMin - TAXI_BEFORE_TAKEOFF_MIN)}</td>
                    <td className="mono">{fmtClock(r.times.takeoffMin)}</td>
                    <td className="mono">{fmtClock(s.totClockMin)}</td>
                    <td className="mono">{s.offsetMin === 0 ? "—" : `${s.offsetMin > 0 ? "+" : ""}${s.offsetMin.toFixed(1)} min`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
