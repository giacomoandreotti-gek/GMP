# Gek Mission Planning Station (GMPS)

Pianificatore di missioni per Windows 10/11 con calcolo automatico del carburante e mappe offline.
GMP è sviluppato da zero (non deriva da CombatFlite).

## Cosa fa (versione 0.5)
- **Più voli per missione**, ciascuno con callsign, numero di velivoli, velivolo, armamento, radio, carburante e rotta; colori distinti.
- **Waypoint tipizzati** (decollo, steerpoint, IP, bersaglio, egress, CAP, atterraggio): clic sulla mappa, trascinamento, tabella modificabile.
- **Calcolo carburante** per tratta: TAS da quota/KIAS, triangolo del vento con strati per quota, consumo da quota/velocità/peso, salita/discesa, attese, JOKER/BINGO.
- **Tempi**: ora di decollo oppure TOT su un waypoint (il decollo si ricava), scarto dal TOT e fattore di velocità, sincronizzazione tra voli.
- **Minacce** (SAM, AAA, caccia) con anello del raggio, **zone** poligonali, **bullseye** con anelli ogni 10 nm e posizioni come rotta/distanza.
- **Strumento di misura** (rotta e distanza), variazione magnetica, formati coordinate: decimali, gradi-primi-secondi, gradi e primi (stile DCS) e MGRS, sia in lettura che in scrittura.
- **Mappe**: al massimo 2 sorgenti online + offline illimitate in **MBTiles** (raster) e **GeoTIFF**, ordinabili e con opacità.
- **Blocco degli elementi**: ogni waypoint, minaccia, zona e il bullseye ha un lucchetto, più «Blocca tutto» nella barra: gli elementi bloccati non si spostano per errore.
- **Pannelli ridimensionabili**: trascinare il bordo destro del pannello sinistro e il bordo superiore della tabella in basso; le misure vengono ricordate.
- **Terreno 3D**: vista inclinata con rilievo e ombreggiatura, esagerazione regolabile. Quote da DEM **online** (AWS Terrain Tiles), da **file HGT locali** (SRTM 1″ o 3″, cartella scelta dal pannello Mappe) o da entrambi (HGT dove ci sono, online altrove). Il DEM online non conta nel limite delle 2 sorgenti mappa.
- **Esporta**: GPX, KML (Google Earth), **kneeboard e brief in PDF verticale** (volo attivo o tutti) e **PNG per il kneeboard di DCS** (copiarle in `Saved Games\DCS\Kneeboard\<velivolo>\`).
- **Importa missioni DCS (.miz)**: voli (rotte, quote, velocità, carburante, armamento, radio, ora di decollo in Zulu), bullseye, vento, meteo e minacce SAM/AAA avversarie. Si scelgono i gruppi da importare.
- **Aggiorna copia .miz**: scrive in una COPIA del .miz le rotte modificate, il carburante e il meteo; l'originale non viene mai toccato. Decollo e atterraggio su aeroporto restano quelli originali.
- **Meteo** manuale o da DCS: QNH, temperatura, visibilità, nubi, precipitazioni, nebbia, polvere, turbolenza (il vento è nella sezione Missione).
- **Meteo reale** (Open-Meteo): QNH, temperatura, nubi, visibilità e vento a 11 livelli per posizione, giorno e ora di decollo.
- **Quota AGL e valori per tutti**: ogni waypoint ha il riferimento della quota MSL/AGL; il pulsante ⇊ accanto copia il riferimento su tutti i waypoint del volo, e lo stesso vale per la velocità (KIAS). Per i calcoli le quote AGL diventano MSL sommando il suolo letto dal DEM (online o HGT; senza dati il suolo vale 0 m). Con i .miz di DCS l'AGL corrisponde alla quota «RADIO» (importata ed esportata).
- **Interfaccia**: l'icona «Voli» a sinistra apre/chiude il pannello dei voli per avere la mappa a tutto schermo (lo stato viene ricordato). Sulla mappa l'IP è un quadrato e il bersaglio un triangolo. Minacce e zone hanno un cursore di opacità (zone nuove al 50%, minacce al 25%).
- **Interfaccia (dock)**: a sinistra restano i voli e i dati della missione; a destra una colonna di icone (stile Photoshop) apre le finestre Punti, Minacce e zone, Bullseye, Meteo (con il vento), Aeroporti e radioaiuti, Mappe, Terreno 3D e Punti GPX/KML. Clic sull'icona per aprire/chiudere (anche Esc). Cliccando un aeroporto o un punto sulla mappa si apre la finestra relativa.
- **LOS delle minacce sul terreno**: nel tab «Minacce e zone», il pulsante **⛰ LOS** di ogni minaccia calcola il raggio reale (360 azimut, curvatura terrestre 4/3) con le quote del terreno (DEM online o file HGT) e sulla mappa il cerchio diventa un'area spezzettata dai rilievi; si ricalcola da sé se sposti la minaccia o cambi raggio/quota. Un secondo clic riporta il cerchio completo. «LOS ft AGL» = quota del bersaglio sopra il suolo (default 1.000 ft). Ombre d'ombra: un bersaglio molto alto può riapparire dietro una cresta.
- **Vista 3D di minacce e ROZ**: con «Vista 3D» attiva, ogni minaccia è una **cupola** (altezza = distanza, es. 10 nm → 60.761 ft, tetto 90.000 ft o «Tetto ft» a scelta); con la LOS attiva il fondo della cupola si solleva dove il terreno la oscura. Le zone di tipo **ROZ (JTAC)** diventano un **cilindro** fino alla «Quota max ft» (MSL) scelta, senza alcun calcolo di terreno.
- **Banche dati punti GPX/KML/KMZ**: carica uno o più file di punti già in tuo possesso (anche le cartelle KML diventano gruppi); restano salvati nell'app, ognuno con colore e visibilità, separati dalla missione. Clic su un punto → scheda con «Aggiungi alla missione» (scegli la categoria). Linee e poligoni vengono ignorati.
- **Aeroporti e radioaiuti**: database mondiale OurAirports (pubblico dominio, ~48.000 aeroporti, ~11.000 radioaiuti), scaricato una volta e conservato nell'app. Ricerca per ICAO/IATA/nome/città, scheda con piste, frequenze e radioaiuti vicini, «Usa come decollo/atterraggio». Sulla mappa, in verde acceso e con i simboli da carta: aeroporti (cerchio con barra pista orientata come la pista principale), VOR, VOR-DME, VORTAC, TACAN (da zoom 5), DME e NDB (da zoom 9); nome e frequenza al passaggio del mouse, interruttori per nasconderli. I campi militari mancano o sono incompleti (es. non c'è Minakh): per DCS servirà l'import dai CSV di DCS.
- **Punti catalogati**: navigazione, target, intelligence, rifornimento, base, pericolo e altro. Ognuno ha simbolo e colore propri (il colore si può cambiare per singolo punto), nome, note, blocco e posizione rispetto al bullseye; compaiono in GPX, KML e in una pagina della kneeboard.
- Missioni in file `.gmp` (JSON). I file della versione 0.1 si aprono e vengono convertiti.
- Profilo velivolo: **F-16C con dati STIMATI** (le tabelle reali si caricheranno da file in una fase successiva).

## Disegno, zone aperte, waypoint intermedi
- **＋ Waypoint** sta sotto «Voli»; sulla mappa un **+** tra due waypoint ne inserisce uno nuovo in mezzo.
- Nessuna differenza grafica tra elementi bloccati e non (niente lucchetti sulla mappa).
- **＋ Zona**: «Chiudi zona» per un poligono, «Termina come linea» per una linea aperta (es. FLOT).
- Dock destro **Disegno**: frecce, linee, cerchi, rettangoli e testi con colore/spessore; elenco con modifica ed eliminazione.

## Finestre staccabili
Ogni tool del dock destro ha **⧉ Stacca**: si apre in una finestra di sistema separata, ridimensionabile e spostabile su un altro monitor, sempre collegata alla missione (le modifiche sono immediate). **⇲ Riattacca** nella finestra, oppure un clic sull'icona del tool nel dock (segnata con ⧉), lo riporta com'era; chiudere la finestra la chiude soltanto.

## Velivoli (file JSON)
Ogni velivolo è un file `.json` in una cartella: `aircraft/` col programma (l'F-16 fornito) e `Documenti\GMPS\Velivoli` per i tuoi (prevalgono a parità di `id`). Nel pannello Voli → «File velivolo» vedi cosa è stato letto, gli errori dei file non validi, **Apri cartella** e **Ricarica**. Il formato (modello «simple» per quota, oppure «grid» per consumo a quota/velocità/peso/drag index/temperatura: nel volo compare il Drag index e la temperatura viene dal meteo). Il pulsante **Editor velivoli** (colonna di sinistra, in basso) crea e modifica questi file con tabelle, incolla da Excel, controllo e anteprima è descritto in `docs/FORMATO_VELIVOLO.md`.

## Holding / orbite
Tool **Holding** nel dock destro (staccabile e ridimensionabile). Si crea con **＋ Holding sulla mappa** oppure con il **tasto destro su un waypoint → Aggiungi holding**: in quel caso il fix è il waypoint, la rotta inbound è quella della tratta che vi arriva (si può rendere manuale) e la durata in stazione è l'attesa del waypoint (10 min di default), quindi tempi, carburante e Rehearsal ne tengono conto: in Rehearsal l'aereo percorre l'hippodrome. Parametri: nome, fix, rotta inbound (cursore), lunghezza e larghezza (con misure rapide 10×5, 20×10, 15×5, 50×20), virata destra/sinistra, colore, tipo (Holding, AAR, CAP, Orbita), quote min/max, frequenza, durata. Si possono bloccare, rinominare (tasto destro), eliminare (Canc) e trascinare (se non agganciati a un waypoint).

## Profilo verticale
Tool **Profilo verticale** nel dock destro (gruppo tool, staccabile e ridimensionabile): per il volo scelto mostra il terreno lungo la rotta (DEM online o HGT), la quota di volo (le quote AGL seguono il suolo), l'**MSA** di ogni tratta (terreno massimo nel corridoio ± NM + margine, arrotondato alle 100 ft), le **zone rosse** dove si vola sotto terreno + margine, le distanze per tratta e l'MSA totale. Margine, corridoio e passo sono regolabili; interruttori per ogni livello; **Salva PNG**. Non per uso navigazionale.

## Rehearsal
Tool **Rehearsal** nel dock destro: simula la missione con un'icona F-16 per ogni volo che segue la rotta con orari di decollo/TOT, velocità, quote e soste dei waypoint. Play/pausa, 1×/4×/16×/64×, cursore del tempo, salto al decollo di un volo, etichette (callsign, quota, velocità) e filtro sul solo volo attivo. Con il pannello chiuso resta una barra comandi sulla mappa.

## Sviluppo
Servono Node 20+ e Rust stabile. Su Windows anche "Microsoft C++ Build Tools" e WebView2 (già presente in Win 10/11).

    npm install
    npm test                  # test del core, GeoTIFF, sorgenti
    cargo test -p tilestore   # test lettura MBTiles
    npm run tauri dev         # app in sviluppo
    npm run tauri build       # installer in target/release/bundle/nsis/

Senza Tauri (`npm run dev`, nel browser) funziona tutto tranne le mappe offline.

## Installer su GitHub
Il workflow `.github/workflows/build-windows.yml` compila l'installer `.exe` (NSIS) su un runner Windows:
da GitHub → Actions → "Build installer Windows" → Run workflow. L'installer è scaricabile dagli artifact.
Senza firma del codice Windows SmartScreen mostra "editore sconosciuto": per uso tra amici basta "Esegui comunque".

## Mappe offline
- **MBTiles**: solo tile raster. I vettoriali (pbf) vengono rifiutati con un messaggio chiaro.
- **GeoTIFF**: letti a blocchi (senza caricare il file in memoria). CRS supportati: WGS84/ETRS89/NAD83 (4326/4258/4269),
  Web Mercator (3857), UTM WGS84 (326xx/327xx), UTM ETRS89 (258xx), LAEA Europa (3035).
  Altri CRS: aggiungi la definizione in `src/map/geotiff.ts` (`registerCrs`).
- Non supportati: GeoTIFF ruotati, dati di elevazione a 16 bit/float come sfondo.
- **Prestazioni**: per file grandi serve una piramide di overview. Convertire con GDAL:

      gdal_translate -of COG -co COMPRESS=DEFLATE input.tif output.tif

  Senza overview, a zoom bassi i tile vengono lasciati vuoti (finestra di lettura oltre 40 Mpixel).

## Terreno 3D
- File HGT: nome tipo `N37E032.hgt` (angolo sud-ovest), 3601×3601 (1″) o 1201×1201 (3″), cartella non ricorsiva. Gli HGT si scaricano p.es. da USGS EarthExplorer (SRTM).
- Senza HGT per una zona, la modalità «solo HGT» mostra quota zero; «HGT + online» ripiega sul DEM online (serve rete).
- Tasto destro + trascinamento sulla mappa per inclinare e ruotare.

## Missioni DCS: cosa è verificato
- Proiezione delle coordinate **verificata solo sulla Siria**; gli altri teatri usano parametri noti ma non provati: controllare le posizioni sulla mappa.
- Il vento nel .miz è la direzione verso cui soffia: GMP la converte nella direzione da cui soffia.
- Le velocità di rotta DCS sono lette come velocità vera (TAS) e convertite in KIAS.
- Raggi delle minacce importate: valori nominali approssimati.
- Non ancora scritti nel .miz: zone, minacce, bullseye, ora di decollo, radio.

## Limiti e note importanti
- **Profilo F-16**: i numeri in `src/core/aircraft/f16.ts` sono stime per far girare il programma, NON dati ufficiali.
  Confrontare con voli di prova nel simulatore e regolare `calibration` o la tabella `flowTable`.
- Il calcolo è uno strumento di pianificazione, non certificato: per voli reali usare sempre i dati ufficiali del velivolo.
- La conversione KIAS→TAS ignora la compressibilità (adeguata sotto circa M0.9).
- **Mappe online**: rispettare le condizioni d'uso dei server. Il server tile di OpenStreetMap non è pensato per uso intensivo
  da molte copie dell'app; per una distribuzione più ampia usare un provider con chiave o proprie mappe offline.

## Struttura
    src/core        calcolo (geodesia, atmosfera, vento, carburante, profili) — puro TypeScript, testato
    src/map         sorgenti, MapLibre, lettura GeoTIFF e protocolli mbt:// e gtif://
    src/ui          pannelli
    crates/tilestore  lettura MBTiles e file a intervalli (Rust, testato)
    src-tauri       guscio Tauri (comandi che collegano interfaccia e tilestore)

## Prossimi passi
Caricamento tabelle performance da file e esportazione GPX/KML; import/export `.miz` di DCS; kneeboard e brief in PDF; aeroporti e radioaiuti; meteo reale.
