use std::collections::HashMap;
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::State;
use tilestore::hgt::{HgtInfo, HgtSet};
use tilestore::{MbtilesInfo, MbtilesStore};

#[derive(Default)]
struct Hgt(Mutex<Option<HgtSet>>);

#[derive(Default)]
struct Stores(Mutex<HashMap<String, MbtilesStore>>);

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Apre un MBTiles e lo registra con l'id scelto dall'interfaccia.
#[tauri::command]
fn mbtiles_open(stores: State<Stores>, id: String, path: String) -> Result<MbtilesInfo, String> {
    let store = MbtilesStore::open(&path).map_err(err)?;
    let info = store.info().clone();
    stores.0.lock().map_err(err)?.insert(id, store);
    Ok(info)
}

#[tauri::command]
fn mbtiles_close(stores: State<Stores>, id: String) -> Result<(), String> {
    stores.0.lock().map_err(err)?.remove(&id);
    Ok(())
}

/// Restituisce i byte grezzi del tile; risposta vuota = tile assente.
#[tauri::command]
fn mbtiles_tile(stores: State<Stores>, id: String, z: u8, x: u32, y: u32) -> Result<Response, String> {
    let guard = stores.0.lock().map_err(err)?;
    let store = guard.get(&id).ok_or("sorgente non aperta")?;
    let bytes = store.tile(z, x, y).map_err(err)?.unwrap_or_default();
    Ok(Response::new(bytes))
}

/// Apre una cartella di file .hgt (SRTM) come sorgente di quote per il terreno 3D.
#[tauri::command]
fn hgt_open_dir(hgt: State<Hgt>, path: String) -> Result<HgtInfo, String> {
    let set = HgtSet::open(&path).map_err(err)?;
    let info = set.info().clone();
    *hgt.0.lock().map_err(err)? = Some(set);
    Ok(info)
}

#[tauri::command]
fn hgt_close(hgt: State<Hgt>) -> Result<(), String> {
    *hgt.0.lock().map_err(err)? = None;
    Ok(())
}

/// Tile 256x256 RGBA (terrarium); risposta vuota = nessun dato HGT per quel tile.
#[tauri::command]
fn hgt_tile(hgt: State<Hgt>, z: u8, x: u32, y: u32) -> Result<Response, String> {
    let guard = hgt.0.lock().map_err(err)?;
    let set = guard.as_ref().ok_or("cartella HGT non aperta")?;
    Ok(Response::new(set.terrarium_tile(z, x, y, 256).map_err(err)?.unwrap_or_default()))
}

#[tauri::command]
fn file_size(path: String) -> Result<u64, String> {
    tilestore::file_size(&path).map_err(err)
}

/// Lettura a intervalli, usata da geotiff.js per i GeoTIFF.
#[tauri::command]
fn file_read_range(path: String, offset: u64, len: usize) -> Result<Response, String> {
    Ok(Response::new(tilestore::read_range(&path, offset, len).map_err(err)?))
}

/// Origini consentite per i download: (host, prefisso del percorso). Solo HTTPS.
const HTTP_ALLOWED: &[(&str, &str)] = &[
    ("api.open-meteo.com", "/"),
    ("aviationweather.gov", "/"),
    ("raw.githubusercontent.com", "/davidmegginson/ourairports-data/"),
];

fn host_allowed(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let end = rest.find(['?', '#']).unwrap_or(rest.len());
    let (host, path) = match rest[..end].find('/') { Some(i) => (&rest[..i], &rest[i..]), None => (&rest[..end], "/") };
    if host.contains('@') || host.contains(':') || path.contains("..") { return false; }
    HTTP_ALLOWED.iter().any(|(h, p)| *h == host && path.starts_with(p))
}

fn http_agent() -> ureq::Agent {
    ureq::AgentBuilder::new().redirects(0).timeout(std::time::Duration::from_secs(120)).build()
}

/// Cartella dei dati aeronautici dell'app (creata se manca).
#[tauri::command]
fn aero_dir(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(err)?.join("aero");
    std::fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[derive(serde::Serialize)]
struct AircraftDirs { bundled: String, user: String }

/// Cartelle dei file velivolo: quella distribuita col programma e quella dell'utente (Documenti/GMPS/Velivoli, creata se manca).
#[tauri::command]
fn aircraft_dirs(app: tauri::AppHandle) -> Result<AircraftDirs, String> {
    use tauri::Manager;
    let bundled = app.path().resource_dir().map_err(err)?.join("aircraft");
    let user = app.path().document_dir().or_else(|_| app.path().app_data_dir()).map_err(err)?.join("GMPS").join("Velivoli");
    std::fs::create_dir_all(&user).map_err(err)?;
    Ok(AircraftDirs { bundled: bundled.to_string_lossy().into_owned(), user: user.to_string_lossy().into_owned() })
}

#[derive(serde::Serialize)]
struct AircraftFileText { name: String, text: String }

/// Legge tutti i file .json di una cartella (ordinati per nome); una cartella inesistente dà un elenco vuoto.
#[tauri::command]
fn aircraft_read_dir(path: String) -> Result<Vec<AircraftFileText>, String> {
    let rd = match std::fs::read_dir(&path) { Ok(r) => r, Err(_) => return Ok(Vec::new()) };
    let mut out = Vec::new();
    for e in rd.flatten() {
        let p = e.path();
        if p.extension().and_then(|x| x.to_str()).map(|x| x.eq_ignore_ascii_case("json")) != Some(true) { continue; }
        if e.metadata().map(|m| m.len() > 4 * 1024 * 1024).unwrap_or(true) { continue; }
        if let Ok(text) = std::fs::read_to_string(&p) {
            out.push(AircraftFileText { name: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), text });
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// Apre una cartella nel file manager del sistema.
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    if !std::path::Path::new(&path).is_dir() { return Err("cartella inesistente".into()); }
    #[cfg(target_os = "windows")]
    let cmd = "explorer";
    #[cfg(target_os = "macos")]
    let cmd = "open";
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let cmd = "xdg-open";
    std::process::Command::new(cmd).arg(&path).spawn().map(|_| ()).map_err(err)
}

const AERO_FILES: &[&str] = &["airports.csv", "runways.csv", "airport-frequencies.csv", "navaids.csv"];

/// Scarica uno dei file CSV del database aeroporti nella cartella dati; restituisce i byte scritti.
#[tauri::command]
fn aero_download(app: tauri::AppHandle, url: String, name: String) -> Result<u64, String> {
    use std::io::Read;
    if !AERO_FILES.contains(&name.as_str()) { return Err("nome file non consentito".into()); }
    if !host_allowed(&url) { return Err("indirizzo non consentito".into()); }
    let dir = std::path::PathBuf::from(aero_dir(app)?);
    let resp = http_agent().get(&url).set("User-Agent", "GekMissionPlanner/0.5").call().map_err(|e| match e {
        ureq::Error::Status(c, _) => format!("HTTP {c}"), other => err(other) })?;
    let tmp = dir.join(format!("{name}.part"));
    let mut out = std::fs::File::create(&tmp).map_err(err)?;
    let n = std::io::copy(&mut resp.into_reader().take(100 * 1024 * 1024), &mut out).map_err(err)?;
    drop(out);
    std::fs::rename(&tmp, dir.join(&name)).map_err(err)?;
    Ok(n)
}

/// Scarica un testo (JSON) da un host consentito. Fatto in Rust per evitare i limiti CORS del webview.
#[tauri::command]
fn http_get_text(url: String) -> Result<String, String> {
    if !host_allowed(&url) { return Err("indirizzo non consentito".into()); }
    match http_agent().get(&url).set("User-Agent", "GekMissionPlanner/0.4").call() {
        Ok(r) => r.into_string().map_err(err),
        Err(ureq::Error::Status(code, r)) => Err(format!("HTTP {code}: {}", r.into_string().unwrap_or_default().chars().take(200).collect::<String>())),
        Err(e) => Err(err(e)),
    }
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(err)
}

/// Scrive byte grezzi (PDF, PNG): il percorso arriva nell'intestazione `x-path` (codificato URI), il contenuto nel corpo.
#[tauri::command]
fn write_bytes_file(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("corpo non binario".into()) };
    let raw = request.headers().get("x-path").ok_or("percorso mancante")?.to_str().map_err(err)?;
    let path = percent_decode(raw)?;
    std::fs::write(path, data).map_err(err)
}

fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let h = s.get(i + 1..i + 3).ok_or("percorso non valido")?;
            out.push(u8::from_str_radix(h, 16).map_err(err)?);
            i += 3;
        } else { out.push(b[i]); i += 1; }
    }
    String::from_utf8(out).map_err(err)
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(&path, contents).map_err(err)
}

#[cfg(test)]
mod tests {
    use super::{host_allowed, percent_decode};
    #[test]
    fn http_allowlist() {
        assert!(host_allowed("https://api.open-meteo.com/v1/forecast?x=1"));
        assert!(host_allowed("https://aviationweather.gov/api/data/metar?ids=LICJ"));
        assert!(!host_allowed("http://api.open-meteo.com/v1/forecast"));
        assert!(!host_allowed("https://evil.com/api.open-meteo.com"));
        assert!(!host_allowed("https://api.open-meteo.com@evil.com/"));
        assert!(!host_allowed("https://api.open-meteo.com:8443/"));
        assert!(!host_allowed("https://api.open-meteo.com.evil.com/"));
        assert!(host_allowed("https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv"));
        assert!(!host_allowed("https://raw.githubusercontent.com/altro/repo/main/airports.csv"));
        assert!(!host_allowed("https://raw.githubusercontent.com/davidmegginson/ourairports-data/../x"));
    }

    #[test]
    fn decodes_paths() {
        assert_eq!(percent_decode("C%3A%5CUsers%5Cdi%20Gek%5Cfile%C3%A8.pdf").unwrap(), "C:\\Users\\di Gek\\fileè.pdf");
        assert!(percent_decode("%zz").is_err());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Stores::default())
        .manage(Hgt::default())
        .invoke_handler(tauri::generate_handler![
            mbtiles_open,
            mbtiles_close,
            mbtiles_tile,
            hgt_open_dir,
            hgt_close,
            hgt_tile,
            file_size,
            file_read_range,
            http_get_text,
            aero_dir,
            aircraft_dirs,
            aircraft_read_dir,
            open_folder,
            aero_download,
            read_text_file,
            write_text_file,
            write_bytes_file
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di GMPS");
}
