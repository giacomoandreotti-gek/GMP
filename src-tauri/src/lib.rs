use std::collections::HashMap;
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::State;
use tilestore::{MbtilesInfo, MbtilesStore};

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

#[tauri::command]
fn file_size(path: String) -> Result<u64, String> {
    tilestore::file_size(&path).map_err(err)
}

/// Lettura a intervalli, usata da geotiff.js per i GeoTIFF.
#[tauri::command]
fn file_read_range(path: String, offset: u64, len: usize) -> Result<Response, String> {
    Ok(Response::new(tilestore::read_range(&path, offset, len).map_err(err)?))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(err)
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(&path, contents).map_err(err)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Stores::default())
        .invoke_handler(tauri::generate_handler![
            mbtiles_open,
            mbtiles_close,
            mbtiles_tile,
            file_size,
            file_read_range,
            read_text_file,
            write_text_file
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di GMP");
}
