import type { ReactNode } from "react";

export type SortMode = "order" | "name" | "kind";
export interface KindItem { id: string; label: string; color: string; count: number }

/** Barra per «declutterare»: ordinamento della tabella + visibilità sulla mappa per categoria. */
export function KindFilter({ items, hidden, onToggle, onAll, sort, onSort }: {
  items: KindItem[]; hidden: string[]; onToggle: (id: string) => void; onAll: (show: boolean) => void; sort: SortMode; onSort: (m: SortMode) => void;
}) {
  const shown = items.filter((i) => !hidden.includes(i.id));
  return (
    <div className="kindfilter">
      <div className="kf-row">
        <span className="kf-lbl">Ordina</span>
        {([["order", "Creazione"], ["name", "Per nome"], ["kind", "Per categoria"]] as [SortMode, string][]).map(([m, l]) => (
          <button key={m} className={sort === m ? "active" : ""} onClick={() => onSort(m)} data-sort={m}>{l}</button>
        ))}
        <span className="kf-sp" />
        <button onClick={() => onAll(true)} data-kf="all" title="Mostra tutte le categorie sulla mappa">👁 Mostra tutti</button>
        <button onClick={() => onAll(false)} data-kf="none" title="Nascondi tutte le categorie dalla mappa">🚫 Nascondi tutti</button>
      </div>
      <div className="kf-row">
        <span className="kf-lbl">Sulla mappa</span>
        {items.map((i) => {
          const off = hidden.includes(i.id);
          return (
            <button key={i.id} className={`kf-chip ${off ? "off" : ""}`} onClick={() => onToggle(i.id)} data-kind={i.id}
              title={off ? `${i.label}: nascosto — clic per mostrare` : `${i.label}: visibile — clic per nascondere`}>
              <i style={{ background: i.color }} />{i.label} <b>{i.count}</b> <span>{off ? "🚫" : "👁"}</span>
            </button>
          );
        })}
        <span className="kf-sum">{shown.length}/{items.length} categorie visibili</span>
      </div>
    </div>
  );
}

/** Ordina le righe e, in modalità «categoria», inserisce un'intestazione per gruppo. */
export function sortedRows<T>(rows: T[], mode: SortMode, nameOf: (r: T) => string, kindOf: (r: T) => string, kindLabel: (k: string) => string, kindOrder: string[],
  cols: number, render: (r: T) => ReactNode): ReactNode[] {
  const cmp = (a: T, b: T) => nameOf(a).localeCompare(nameOf(b), "it", { numeric: true, sensitivity: "base" });
  let list = rows;
  if (mode === "name") list = [...rows].sort(cmp);
  if (mode === "kind") list = [...rows].sort((a, b) => kindOrder.indexOf(kindOf(a)) - kindOrder.indexOf(kindOf(b)) || cmp(a, b));
  const out: ReactNode[] = [];
  let last = "";
  for (const r of list) {
    if (mode === "kind" && kindOf(r) !== last) {
      last = kindOf(r);
      const n = rows.filter((x) => kindOf(x) === last).length;
      out.push(<tr key={`h-${last}`} className="grouprow"><td colSpan={cols}>{kindLabel(last)} <b>{n}</b></td></tr>);
    }
    out.push(render(r));
  }
  return out;
}
