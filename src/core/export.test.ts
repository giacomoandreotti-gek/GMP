import { describe, expect, it } from "vitest";
import { newMission, newThreat, newWaypoint, newZone } from "./mission";
import { esc, toGpx, toKml } from "./export";

function sample() {
  const m = newMission();
  m.name = 'Test <&> "uno"';
  const f = m.flights[0];
  f.waypoints = [newWaypoint(36.5, 35.2, 0), newWaypoint(36.9, 36.1, 1), newWaypoint(35.1, 36.4, 2)];
  f.waypoints[1].altFt = 10000;
  m.threats = [{ ...newThreat(36.2, 36.0, 1), name: "SA-6 & co", rangeNm: 12 }];
  m.zones = [{ ...newZone([[36, 35], [37, 35], [37, 36]], 1), name: "ROZ" }];
  m.bullseye = { name: "BULL", lat: 36.0, lon: 35.5, locked: false };
  return m;
}
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe("export", () => {
  it("esc neutralizza i caratteri XML", () => expect(esc(`a<b>&"c"`)).toBe("a&lt;b&gt;&amp;&quot;c&quot;"));

  it("GPX: waypoint, rotta, quote in metri, zone chiuse", () => {
    const g = toGpx(sample());
    expect(g).toContain('<gpx version="1.1"');
    expect(count(g, /<rtept /g)).toBe(3);
    expect(g).toContain("<ele>3048</ele>"); // 10000 ft
    expect(g).toContain("Test &lt;&amp;&gt; &quot;uno&quot;");
    expect(g).toContain("SA-6 &amp; co");
    const z = /<trk><name>Zona ROZ<\/name><trkseg>(.*?)<\/trkseg>/.exec(g)![1];
    expect(count(z, /<trkpt /g)).toBe(4); // chiusa: primo = ultimo
    expect(g.endsWith("</gpx>")).toBe(true);
  });

  it("KML: cartelle, ordine lon,lat,quota, tag bilanciati", () => {
    const k = toKml(sample());
    expect(k).toContain('xmlns="http://www.opengis.net/kml/2.2"');
    expect(k).toContain("35.2,36.5,"); // lon,lat
    expect(k).toContain("<coordinates>35.2,36.5,");
    expect(count(k, /<Folder>/g)).toBe(count(k, /<\/Folder>/g));
    expect(count(k, /<Placemark>/g)).toBe(count(k, /<\/Placemark>/g));
    expect(count(k, /<Polygon>/g)).toBe(2); // cerchio minaccia + zona
    expect(k).toContain("SA-6 &amp; co (12 nm)");
  });

  it("senza dati opzionali non produce errori", () => {
    const m = newMission();
    expect(() => toGpx(m)).not.toThrow();
    expect(toKml(m)).not.toContain("<Folder><name>Minacce");
  });
});

describe("punti catalogati", () => {
  it("GPX e KML includono i punti con categoria, note e colore", async () => {
    const { newPoint } = await import("./mission");
    const m = sample();
    m.points = [{ ...newPoint(36.3, 36.2, 1, "target"), name: "TGT <1>", notes: "ponte & strada", color: "#00ff00" }, newPoint(36.1, 36.0, 2, "intel")];
    const g = toGpx(m), k = toKml(m);
    expect(g).toContain("<type>target</type>");
    expect(g).toContain("ponte &amp; strada");
    expect(k).toContain("<Folder><name>Punti</name>");
    expect(k).toContain("TGT &lt;1&gt;");
    expect(k).toContain("<color>ff00ff00</color>"); // verde in aabbggrr
    expect(k.match(/<Placemark>/g)!.length).toBe(k.match(/<\/Placemark>/g)!.length);
  });
});
