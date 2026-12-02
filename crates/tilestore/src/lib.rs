//! Accesso a mappe offline: archivi MBTiles (SQLite) e lettura a intervalli di file.

pub mod hgt;

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("errore SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("errore di I/O: {0}")]
    Io(#[from] std::io::Error),
    #[error("formato tile non supportato: {0} (sono supportati png, jpg, webp)")]
    UnsupportedFormat(String),
    #[error("file non valido: {0}")]
    Invalid(String),
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct MbtilesInfo {
    pub name: String,
    pub format: String,
    pub min_zoom: u8,
    pub max_zoom: u8,
    /// [west, south, east, north] se presente nei metadati.
    pub bounds: Option<[f64; 4]>,
    pub tile_size: u32,
}

pub struct MbtilesStore {
    conn: Connection,
    info: MbtilesInfo,
}

impl MbtilesStore {
    /// Apre un file `.mbtiles` in sola lettura.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let conn = Connection::open_with_flags(
            path.as_ref(),
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        // Verifica che sia davvero un MBTiles.
        let has_tiles: bool = conn
            .query_row(
                "SELECT count(*) > 0 FROM sqlite_master WHERE name IN ('tiles','metadata')",
                [],
                |r| r.get(0),
            )
            .map_err(|_| Error::Invalid("non è un database SQLite".into()))?;
        if !has_tiles {
            return Err(Error::Invalid("tabelle 'tiles'/'metadata' mancanti".into()));
        }
        let info = read_info(&conn)?;
        Ok(Self { conn, info })
    }

    pub fn info(&self) -> &MbtilesInfo {
        &self.info
    }

    /// Restituisce i byte del tile (coordinate XYZ, origine in alto a sinistra).
    /// MBTiles usa lo schema TMS, quindi la riga Y va ribaltata.
    pub fn tile(&self, z: u8, x: u32, y: u32) -> Result<Option<Vec<u8>>> {
        if z > 30 || y >= (1u32 << z.min(31)) {
            return Ok(None);
        }
        let tms_y = (1u32 << z) - 1 - y;
        let data = self
            .conn
            .query_row(
                "SELECT tile_data FROM tiles WHERE zoom_level=?1 AND tile_column=?2 AND tile_row=?3",
                (z, x, tms_y),
                |r| r.get::<_, Vec<u8>>(0),
            )
            .optional()?;
        Ok(data)
    }
}

fn meta(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM metadata WHERE name=?1", [key], |r| r.get(0))
        .optional()?)
}

fn read_info(conn: &Connection) -> Result<MbtilesInfo> {
    let mut format = meta(conn, "format")?.unwrap_or_default().to_lowercase();
    if format == "jpeg" {
        format = "jpg".into();
    }
    if format.is_empty() {
        // Metadato assente: deduce dal primo tile (firme PNG / JPEG / WEBP).
        let first: Option<Vec<u8>> = conn
            .query_row("SELECT tile_data FROM tiles LIMIT 1", [], |r| r.get(0))
            .optional()?;
        format = match first.as_deref() {
            Some(b) if b.starts_with(&[0x89, b'P', b'N', b'G']) => "png".into(),
            Some(b) if b.starts_with(&[0xFF, 0xD8]) => "jpg".into(),
            Some(b) if b.len() > 12 && &b[8..12] == b"WEBP" => "webp".into(),
            _ => String::new(),
        };
    }
    if !matches!(format.as_str(), "png" | "jpg" | "webp") {
        return Err(Error::UnsupportedFormat(if format.is_empty() { "sconosciuto".into() } else { format }));
    }

    let (db_min, db_max): (Option<u8>, Option<u8>) = conn.query_row(
        "SELECT min(zoom_level), max(zoom_level) FROM tiles",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let min_zoom = meta(conn, "minzoom")?.and_then(|s| s.parse().ok()).or(db_min).unwrap_or(0);
    let max_zoom = meta(conn, "maxzoom")?.and_then(|s| s.parse().ok()).or(db_max).unwrap_or(18);

    let bounds = meta(conn, "bounds")?.and_then(|s| {
        let v: Vec<f64> = s.split(',').filter_map(|p| p.trim().parse().ok()).collect();
        (v.len() == 4).then(|| [v[0], v[1], v[2], v[3]])
    });

    Ok(MbtilesInfo {
        name: meta(conn, "name")?.unwrap_or_else(|| "MBTiles".into()),
        format,
        min_zoom,
        max_zoom,
        bounds,
        tile_size: 256,
    })
}

/// Dimensione di un file in byte.
pub fn file_size(path: impl AsRef<Path>) -> Result<u64> {
    Ok(std::fs::metadata(path)?.len())
}

/// Legge fino a `len` byte a partire da `offset` (serve a geotiff.js).
pub fn read_range(path: impl AsRef<Path>, offset: u64, len: usize) -> Result<Vec<u8>> {
    const MAX_CHUNK: usize = 64 * 1024 * 1024;
    if len > MAX_CHUNK {
        return Err(Error::Invalid(format!("richiesta troppo grande ({len} byte)")));
    }
    let mut f = File::open(path)?;
    f.seek(SeekFrom::Start(offset))?;
    let mut buf = Vec::with_capacity(len);
    f.take(len as u64).read_to_end(&mut buf)?;
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("tilestore-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_file(&p);
        p
    }

    const PNG: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

    fn make_mbtiles(path: &Path, with_format: bool) {
        let c = Connection::open(path).unwrap();
        c.execute_batch(
            "CREATE TABLE metadata (name TEXT, value TEXT);
             CREATE TABLE tiles (zoom_level INT, tile_column INT, tile_row INT, tile_data BLOB);",
        )
        .unwrap();
        c.execute("INSERT INTO metadata VALUES ('name','Prova')", []).unwrap();
        c.execute("INSERT INTO metadata VALUES ('bounds','10.0,40.0,12.5,42')", []).unwrap();
        if with_format {
            c.execute("INSERT INTO metadata VALUES ('format','png')", []).unwrap();
        }
        // Tile XYZ z=2 x=1 y=0 -> riga TMS = 3
        c.execute("INSERT INTO tiles VALUES (2,1,3,?1)", [PNG.to_vec()]).unwrap();
    }

    #[test]
    fn reads_tile_with_tms_flip() {
        let p = temp("a.mbtiles");
        make_mbtiles(&p, true);
        let s = MbtilesStore::open(&p).unwrap();
        assert_eq!(s.tile(2, 1, 0).unwrap().unwrap(), PNG.to_vec());
        assert!(s.tile(2, 1, 3).unwrap().is_none()); // senza flip sarebbe qui
        assert!(s.tile(9, 0, 0).unwrap().is_none());
        assert!(s.tile(2, 0, 99).unwrap().is_none());
        let i = s.info();
        assert_eq!((i.min_zoom, i.max_zoom), (2, 2));
        assert_eq!(i.bounds, Some([10.0, 40.0, 12.5, 42.0]));
        assert_eq!(i.name, "Prova");
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn detects_format_when_metadata_missing() {
        let p = temp("b.mbtiles");
        make_mbtiles(&p, false);
        assert_eq!(MbtilesStore::open(&p).unwrap().info().format, "png");
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn rejects_non_mbtiles() {
        let p = temp("c.mbtiles");
        std::fs::write(&p, b"questo non e' sqlite").unwrap();
        assert!(MbtilesStore::open(&p).is_err());
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn rejects_vector_tiles() {
        let p = temp("d.mbtiles");
        make_mbtiles(&p, true);
        Connection::open(&p).unwrap().execute("UPDATE metadata SET value='pbf' WHERE name='format'", []).unwrap();
        assert!(matches!(MbtilesStore::open(&p), Err(Error::UnsupportedFormat(_))));
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn range_reads() {
        let p = temp("e.bin");
        std::fs::write(&p, b"0123456789").unwrap();
        assert_eq!(file_size(&p).unwrap(), 10);
        assert_eq!(read_range(&p, 3, 4).unwrap(), b"3456");
        assert_eq!(read_range(&p, 8, 100).unwrap(), b"89"); // oltre la fine: tronca
        assert!(read_range(&p, 0, 1 << 30).is_err());
        std::fs::remove_file(p).ok();
    }
}
