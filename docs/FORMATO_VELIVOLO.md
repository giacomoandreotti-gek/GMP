# Formato file velivolo GMPS (versione 1)

Un file JSON per ogni velivolo. GMPS legge **tutti i file `.json`** da due cartelle all'avvio (e quando si preme *Ricarica* nel pannello Voli → «File velivolo»):

1. **Cartella del programma** – `aircraft/` accanto all'eseguibile: i velivoli forniti con GMPS.
2. **Cartella dell'utente** – `Documenti\GMPS\Velivoli` (si apre con *Apri cartella*): i tuoi velivoli. Se un file ha lo stesso `id` di uno del programma, **prevale quello dell'utente**.

Un file con errori non viene caricato e il motivo è mostrato nel pannello; un file valido ma con avvisi viene caricato lo stesso.

## Struttura

| Campo | Obbligatorio | Descrizione |
|---|---|---|
| `format` | sì | Sempre `1`. |
| `id` | sì | Identificatore univoco: minuscole, cifre, `-`, `_` (es. `f16c`). È quello salvato nelle missioni. |
| `name` | sì | Nome mostrato nell'elenco. |
| `provenance.source` | consigliato | `estimate` (stima), `manual` (misure/empirico dell'utente), `flight-manual` (manuale di volo), `telemetry` (tool di telemetria DCS). |
| `provenance.confidence` | consigliato | `low`, `medium`, `high`. Con `estimate` o `low` GMPS mostra «dati stimati». |
| `provenance.notes/author/dcsVersion` | no | Testo libero: fonte, autore, versione di DCS. |
| `weights.emptyLb`, `weights.internalFuelLb` | sì | Peso a vuoto e carburante interno (lb). |
| `cruise` | sì | Modello di consumo, vedi sotto. |
| `climb.flowFactor`, `descent.flowFactor` | sì | Moltiplicatori del consumo in salita e in discesa. |
| `loiter.kias` | sì | Velocità di attesa. |
| `groundOps.startupTaxiLb`, `groundOps.takeoffLb` | sì | Carburante per avviamento + rullaggio e per il decollo. |
| `calibration` | no (1) | Moltiplicatore globale per tarare il modello sui voli di prova. |

Unità: quote in piedi, pesi e carburante in libbre, consumo in lb/h, velocità in nodi.

## `cruise.model = "simple"` (usato dai calcoli)

Consumo per quota a una velocità e a un peso di riferimento, con una correzione per il peso:

```json
"cruise": {
  "model": "simple",
  "refKias": 350, "refGrossWeightLb": 26000, "weightSensitivity": 0.12,
  "flowTable": [ { "altFt": 0, "lbPerHr": 7000 }, { "altFt": 10000, "lbPerHr": 5600 } ]
}
```

`flowTable`: almeno 2 righe, quote **crescenti**. `weightSensitivity` è l'aumento relativo del consumo per ogni +10% di peso.

## `cruise.model = "grid"` (definito, non ancora usato dai calcoli)

Per consumi che variano con quota, velocità, peso, **drag index** (configurazione) e temperatura. Il formato è già validato da GMPS; il calcolo che lo usa arriverà in un passo successivo, e fino ad allora un velivolo `grid` non è selezionabile.

```json
"cruise": {
  "model": "grid",
  "speedAxis": { "type": "mach", "values": [0.5, 0.7, 0.85] },
  "altAxis": [0, 10000, 20000, 30000],
  "slices": [
    { "di": 0,  "weightLb": 24000, "flow": [[r0c0, r0c1, r0c2], [r1c0, ...], [..], [..]] },
    { "di": 80, "weightLb": 24000, "flow": [[...], [...], [...], [...]] }
  ],
  "isaCorrection": { "devC": [-20, 0, 20], "factor": [0.97, 1.0, 1.04] }
}
```

- `speedAxis.type`: `mach` oppure `kcas`; valori crescenti (≥ 2).
- `altAxis`: quote crescenti (≥ 2).
- Ogni **fetta** vale per una coppia (`di`, `weightLb`): `flow[i][j]` = consumo (lb/h) a `altAxis[i]` e `speedAxis.values[j]`. Servono quindi `altAxis.length` righe × `speedAxis.values.length` colonne, tutti numeri > 0.
- Tra le fette si interpola; fuori dai valori presenti si usa la più vicina (con avviso).
- `isaCorrection` (opzionale): fattore moltiplicativo del consumo per scostamento dall'ISA (°C). Se manca, si userà una correzione fisica approssimata.

## Come nasce un file

1. **A mano** (estrema ratio): copia `f16c.json`, cambia `id`/`name`, imposta `provenance.source: "manual"` e i valori empirici.
2. **Da manuali**: stesso formato, con `flight-manual` e una griglia più fitta.
3. **Da telemetria DCS**: il tool scrive il file con `telemetry`, completo di versione di DCS.

Il file è sempre lo stesso: cambia solo `provenance`, che GMPS usa per avvisare quanto fidarsi dei dati.
