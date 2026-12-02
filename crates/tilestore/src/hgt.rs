//! Lettura di file HGT (SRTM) e produzione di tile DEM "terrarium" per la mappa 3D.
//!
//! Un file HGT copre un grado per un grado, con campioni i16 big-endian dal nord verso sud.
//! Nome: N37E032.hgt (angolo sud-ovest). Dimensioni supportate: 1201² (3") e 3601² (1").

use crate::{Error, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

const VOID: i16 = i16::MIN; // -32768

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct HgtInfo {
    pub files: usize,
    /// [ovest, sud, est, nord] dell'insieme dei file.
    pub bounds: [f64; 4],
    /// Dimensione del lato (1201 o 3601) di ogni file, senza duplicati.
    pub sizes: Vec<usize>,
}

struct Entry {
    path: PathBuf,
    n: usize,
}

pub struct HgtSet {
    entries: HashMap<(i32, i32), Entry>, // (lat_sud, lon_ovest)
    cache: Mutex<Vec<((i32, i32), Arc<Vec<i16>>)>>,
    info: HgtInfo,
}

const CACHE_CAP: usize = 4;

/// Legge "N37E032" (anche minuscolo, con suffissi tipo ".SRTMGL1") e restituisce (lat, lon) dell'angolo SO.
pub fn parse_name(file_name: &str) -> Option<(i32, i32)> {
    let up = file_name.to_ascii_uppercase();
    let b = up.as_bytes();
    if b.len() < 7 { return None; }
    let ns = b[0];
    let ew = b[3];
    if !(ns == b'N' || ns == b'S') || !(ew == b'E' || ew == b'W') { return None; }
    let lat: i32 = up.get(1..3)?.parse().ok()?;
    let lon: i32 = up.get(4..7)?.parse().ok()?;
    if lat > 90 || lon > 180 { return None; }
    Some((if ns == b'S' { -lat } else { lat }, if ew == b'W' { -lon } else { lon }))
}

fn side_for_len(len: u64) -> Option<usize> {
    [1201usize, 3601].into_iter().find(|n| (*n as u64) * (*n as u64) * 2 == len)
}

impl HgtSet {
    /// Cerca i file `.hgt` nella cartella (non ricorsivo).
    pub fn open(dir: impl AsRef<Path>) -> Result<Self> {
        let mut entries = HashMap::new();
        for ent in std::fs::read_dir(dir.as_ref())? {
            let ent = ent?;
            let path = ent.path();
            let name = match path.file_name().and_then(|s| s.to_str()) { Some(n) => n.to_string(), None => continue };
            if !name.to_ascii_lowercase().ends_with(".hgt") { continue; }
            let Some(key) = parse_name(&name) else { continue };
            let Some(n) = side_for_len(ent.metadata()?.len()) else { continue };
            entries.insert(key, Entry { path, n });
        }
        if entries.is_empty() {
            return Err(Error::Invalid("nessun file .hgt valido nella cartella (nomi tipo N37E032.hgt, 1201² o 3601² campioni)".into()));
        }
        let (mut w, mut s, mut e, mut nn) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
        let mut sizes: Vec<usize> = Vec::new();
        for (&(la, lo), en) in &entries {
            w = w.min(lo); e = e.max(lo + 1); s = s.min(la); nn = nn.max(la + 1);
            if !sizes.contains(&en.n) { sizes.push(en.n); }
        }
        sizes.sort();
        let info = HgtInfo { files: entries.len(), bounds: [w as f64, s as f64, e as f64, nn as f64], sizes };
        Ok(Self { entries, cache: Mutex::new(Vec::new()), info })
    }

    pub fn info(&self) -> &HgtInfo { &self.info }

    fn load(&self, key: (i32, i32)) -> Result<Option<(Arc<Vec<i16>>, usize)>> {
        let Some(en) = self.entries.get(&key) else { return Ok(None) };
        {
            let mut c = self.cache.lock().map_err(|_| Error::Invalid("cache avvelenata".into()))?;
            if let Some(pos) = c.iter().position(|(k, _)| *k == key) {
                let hit = c.remove(pos);
                let data = hit.1.clone();
                c.push(hit); // più recente in coda
                return Ok(Some((data, en.n)));
            }
        }
        let raw = std::fs::read(&en.path)?;
        let data: Vec<i16> = raw.chunks_exact(2).map(|b| i16::from_be_bytes([b[0], b[1]])).collect();
        let data = Arc::new(data);
        let mut c = self.cache.lock().map_err(|_| Error::Invalid("cache avvelenata".into()))?;
        if c.len() >= CACHE_CAP { c.remove(0); }
        c.push((key, data.clone()));
        Ok(Some((data, en.n)))
    }

    /// Quota in metri (interpolazione bilineare). None se il punto è fuori dai file disponibili.
    pub fn elevation(&self, lat: f64, lon: f64) -> Result<Option<f32>> {
        let (la, lo) = (lat.floor() as i32, lon.floor() as i32);
        let Some((data, n)) = self.load((la, lo))? else { return Ok(None) };
        let last = (n - 1) as f64;
        let fx = ((lon - lo as f64) * last).clamp(0.0, last);
        let fy = (((la + 1) as f64 - lat) * last).clamp(0.0, last);
        let (x0, y0) = (fx.floor() as usize, fy.floor() as usize);
        let (x1, y1) = ((x0 + 1).min(n - 1), (y0 + 1).min(n - 1));
        let (tx, ty) = ((fx - x0 as f64) as f32, (fy - y0 as f64) as f32);
        let g = |x: usize, y: usize| data[y * n + x];
        let c = [g(x0, y0), g(x1, y0), g(x0, y1), g(x1, y1)];
        if c.iter().any(|&v| v == VOID) {
            let valid: Vec<f32> = c.iter().filter(|&&v| v != VOID).map(|&v| v as f32).collect();
            return Ok(Some(if valid.is_empty() { 0.0 } else { valid.iter().sum::<f32>() / valid.len() as f32 }));
        }
        let top = c[0] as f32 * (1.0 - tx) + c[1] as f32 * tx;
        let bot = c[2] as f32 * (1.0 - tx) + c[3] as f32 * tx;
        Ok(Some(top * (1.0 - ty) + bot * ty))
    }

    /// Tile XYZ come immagine RGBA `size`×`size` in codifica "terrarium" (m = R*256 + G + B/256 - 32768).
    /// None se nessun pixel del tile cade nei file disponibili (l'interfaccia può usare un'altra fonte).
    pub fn terrarium_tile(&self, z: u8, x: u32, y: u32, size: usize) -> Result<Option<Vec<u8>>> {
        let n = 2f64.powi(z as i32);
        let mut out = vec![0u8; size * size * 4];
        let mut any = false;
        for j in 0..size {
            let ty = y as f64 + (j as f64 + 0.5) / size as f64;
            let lat = (std::f64::consts::PI * (1.0 - 2.0 * ty / n)).sinh().atan().to_degrees();
            for i in 0..size {
                let tx = x as f64 + (i as f64 + 0.5) / size as f64;
                let lon = tx / n * 360.0 - 180.0;
                let e = match self.elevation(lat, lon)? { Some(v) => { any = true; v } None => 0.0 };
                let v = (e + 32768.0).clamp(0.0, 65535.99);
                let iv = v.floor();
                let o = (j * size + i) * 4;
                out[o] = (iv / 256.0).floor() as u8;
                out[o + 1] = (iv % 256.0) as u8;
                out[o + 2] = ((v - iv) * 256.0).floor() as u8;
                out[o + 3] = 255;
            }
        }
        Ok(if any { Some(out) } else { None })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("hgt-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    /// File sintetico 1201²: quota = 100 + colonna (metri), cioè cresce di 1 m per campione verso est.
    fn write_hgt(dir: &Path, name: &str, f: impl Fn(usize, usize) -> i16) {
        let n = 1201;
        let mut buf = Vec::with_capacity(n * n * 2);
        for r in 0..n { for c in 0..n { buf.extend_from_slice(&f(r, c).to_be_bytes()); } }
        std::fs::write(dir.join(name), buf).unwrap();
    }

    fn decode(px: &[u8]) -> f64 { px[0] as f64 * 256.0 + px[1] as f64 + px[2] as f64 / 256.0 - 32768.0 }

    #[test]
    fn parses_names() {
        assert_eq!(parse_name("N37E032.hgt"), Some((37, 32)));
        assert_eq!(parse_name("s33w070.hgt"), Some((-33, -70)));
        assert_eq!(parse_name("N00E000.SRTMGL1.hgt"), Some((0, 0)));
        assert_eq!(parse_name("pippo.hgt"), None);
        assert_eq!(parse_name("N99E000.hgt"), None);
    }

    #[test]
    fn rejects_empty_or_wrong_size() {
        let d = temp_dir("empty");
        assert!(HgtSet::open(&d).is_err());
        std::fs::write(d.join("N10E020.hgt"), vec![0u8; 1000]).unwrap(); // dimensione errata
        assert!(HgtSet::open(&d).is_err());
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn info_and_elevation() {
        let d = temp_dir("elev");
        write_hgt(&d, "N10E020.hgt", |_r, c| 100 + c as i16);
        write_hgt(&d, "N10E021.hgt", |_r, _c| 500);
        let s = HgtSet::open(&d).unwrap();
        assert_eq!(s.info().files, 2);
        assert_eq!(s.info().bounds, [20.0, 10.0, 22.0, 11.0]);
        assert_eq!(s.info().sizes, vec![1201]);
        // colonna 600 su 1200 intervalli = metà: 100 + 600
        assert!((s.elevation(10.5, 20.5).unwrap().unwrap() - 700.0).abs() < 0.01);
        // bordo sud-ovest e interpolazione tra campioni
        assert!((s.elevation(10.0, 20.0).unwrap().unwrap() - 100.0).abs() < 0.01);
        assert!((s.elevation(10.3, 20.0 + 0.5 / 1200.0).unwrap().unwrap() - 100.5).abs() < 0.01);
        assert_eq!(s.elevation(10.5, 21.5).unwrap().unwrap(), 500.0);
        // fuori copertura
        assert!(s.elevation(50.0, 20.5).unwrap().is_none());
        assert!(s.elevation(10.5, 22.5).unwrap().is_none());
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn north_is_up() {
        let d = temp_dir("north");
        write_hgt(&d, "N10E020.hgt", |r, _c| 2000 - r as i16); // riga 0 = nord = 2000 m
        let s = HgtSet::open(&d).unwrap();
        let north = s.elevation(10.999, 20.5).unwrap().unwrap();
        let south = s.elevation(10.001, 20.5).unwrap().unwrap();
        assert!(north > south, "nord {north} dovrebbe superare sud {south}");
        assert!((north - 2000.0).abs() < 2.0);
        assert!((south - 800.0).abs() < 2.0);
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn voids_are_handled() {
        let d = temp_dir("void");
        write_hgt(&d, "N10E020.hgt", |r, c| if r < 600 && c < 600 { i16::MIN } else { 300 });
        let s = HgtSet::open(&d).unwrap();
        assert_eq!(s.elevation(10.75, 20.25).unwrap().unwrap(), 0.0); // tutta zona vuota (nord-ovest)
        let edge = s.elevation(10.0 + (1200.0 - 599.5) / 1200.0, 20.0 + 599.5 / 1200.0).unwrap().unwrap();
        assert!(edge > 0.0 && edge <= 300.0); // media dei campioni validi, non -32768
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn terrarium_tile_matches_elevation() {
        let d = temp_dir("tile");
        write_hgt(&d, "N10E020.hgt", |_r, c| 100 + c as i16);
        let s = HgtSet::open(&d).unwrap();
        // tile z=10 che contiene (10.5, 20.5)
        let z = 10u8;
        let n = 2f64.powi(z as i32);
        let tx = ((20.5 + 180.0) / 360.0 * n).floor() as u32;
        let lat_r = 10.5f64.to_radians();
        let ty = ((1.0 - (lat_r.tan() + 1.0 / lat_r.cos()).ln() / std::f64::consts::PI) / 2.0 * n).floor() as u32;
        let t = s.terrarium_tile(z, tx, ty, 64).unwrap().expect("il tile deve avere dati");
        assert_eq!(t.len(), 64 * 64 * 4);
        assert!(t.chunks(4).all(|p| p[3] == 255));
        // il centro del tile si decodifica come la quota nello stesso punto
        let (i, j) = (32usize, 32usize);
        let txf = tx as f64 + (i as f64 + 0.5) / 64.0;
        let tyf = ty as f64 + (j as f64 + 0.5) / 64.0;
        let lon = txf / n * 360.0 - 180.0;
        let lat = (std::f64::consts::PI * (1.0 - 2.0 * tyf / n)).sinh().atan().to_degrees();
        let expect = s.elevation(lat, lon).unwrap().unwrap() as f64;
        let got = decode(&t[(j * 64 + i) * 4..]);
        assert!((got - expect).abs() < 0.05, "atteso {expect}, letto {got}");
        // la quota cresce verso est: pixel a destra > pixel a sinistra
        assert!(decode(&t[(32 * 64 + 60) * 4..]) > decode(&t[(32 * 64 + 4) * 4..]));
        // tile fuori copertura
        assert!(s.terrarium_tile(10, 0, 0, 16).unwrap().is_none());
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn negative_elevations_encode() {
        let d = temp_dir("neg");
        write_hgt(&d, "N10E020.hgt", |_r, _c| -200);
        let s = HgtSet::open(&d).unwrap();
        let n = 2f64.powi(9);
        let tx = ((20.5 + 180.0) / 360.0 * n).floor() as u32;
        let lat_r = 10.5f64.to_radians();
        let ty = ((1.0 - (lat_r.tan() + 1.0 / lat_r.cos()).ln() / std::f64::consts::PI) / 2.0 * n).floor() as u32;
        let t = s.terrarium_tile(9, tx, ty, 8).unwrap().unwrap();
        assert!((decode(&t[(4 * 8 + 4) * 4..]) + 200.0).abs() < 0.01);
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn cache_keeps_working_past_capacity() {
        let d = temp_dir("cache");
        for k in 0..6 { write_hgt(&d, &format!("N1{k}E020.hgt"), move |_r, _c| 10 * k as i16); }
        let s = HgtSet::open(&d).unwrap();
        for _ in 0..2 { for k in 0..6 { assert_eq!(s.elevation(10.0 + k as f64 + 0.5, 20.5).unwrap().unwrap(), 10.0 * k as f32); } }
        std::fs::remove_dir_all(d).ok();
    }
}
