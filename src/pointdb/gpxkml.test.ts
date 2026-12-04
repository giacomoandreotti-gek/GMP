import { describe, expect, it } from "vitest";
import { decodeXml, parseGpx, parseKml, parsePointFile } from "./gpxkml";

const GPX = `<?xml version="1.0"?><gpx version="1.1"><wpt lat="41.5" lon="12.25"><ele>120.5</ele><name>Alpha &amp; Co</name><desc><![CDATA[Ponte <b>nord</b>]]></desc><type>Ponti</type></wpt>
<wpt lon='-3.5' lat='40.0'/><wpt lat="95" lon="0"><name>bad</name></wpt><wpt lat="x" lon="1"/></gpx>`;
const KML = `<kml><Document><name>Doc</name><Style id="a"><name>st</name></Style><Folder><name>Target</name>
<Placemark><name>T1</name><description>&lt;p&gt;obiettivo&lt;/p&gt;</description><Point><coordinates>12.5,41.9,50</coordinates></Point></Placemark>
<Placemark><name>Line</name><LineString><coordinates>1,2 3,4</coordinates></LineString></Placemark></Folder>
<Folder><name>Basi</name><Placemark><name>B1</name><Point><coordinates> 8.0 , 45.0 </coordinates></Point></Placemark></Folder>
<Placemark><name>Fuori</name><Point><coordinates>1,2</coordinates></Point></Placemark></Document></kml>`;

describe("gpx/kml", () => {
  it("decodifica entità e CDATA", () => {
    expect(decodeXml("a &amp; b &#65; &#x42; &lt;")).toBe("a & b A B <");
    expect(decodeXml("<![CDATA[x < y]]>")).toBe("x < y");
  });
  it("GPX: legge wpt, scarta coordinate non valide", () => {
    const r = parseGpx(GPX);
    expect(r.points).toHaveLength(2);
    expect(r.skipped).toBe(2);
    expect(r.points[0]).toMatchObject({ name: "Alpha & Co", lat: 41.5, lon: 12.25, eleM: 120.5, group: "Ponti" });
    expect(r.points[0].desc).toContain("Ponte");
    expect(r.points[1]).toMatchObject({ lat: 40, lon: -3.5 });
  });
  it("KML: cartelle come gruppo, scarta linee, ordine lon,lat", () => {
    const r = parseKml(KML);
    expect(r.points.map((p) => [p.name, p.group])).toEqual([["T1", "Target"], ["B1", "Basi"], ["Fuori", "Doc"]]);
    expect(r.skipped).toBe(1);
    expect(r.points[0]).toMatchObject({ lat: 41.9, lon: 12.5, eleM: 50, desc: "obiettivo" });
    expect(r.points[1]).toMatchObject({ lat: 45, lon: 8 });
  });
  it("riconosce il formato dal contenuto", () => {
    expect(parsePointFile(GPX).format).toBe("gpx");
    expect(parsePointFile(KML).format).toBe("kml");
    expect(() => parsePointFile("ciao")).toThrow();
  });
});
