import { describe, expect, it } from "vitest";
import { asTable, bytesOfLatin1, fromBytes, latin1, listOf, parseLua, serializeLua, toBytes } from "./lua";

const SAMPLE = `mission =
{
\t["name"] = "Prova \\"uno\\"\\nriga2",
\t["n"] = -12.5e1, -- commento
\t["flag"] = true,
\t["vuota"] = {},
\t["lista"] =
\t{
\t\t[1] = { ["x"] = 1, },
\t\t[2] = { ["x"] = 2, }, -- end of [2]
\t}, -- end of ["lista"]
\t["utf"] = "caff\\195\\168",
\tnudo = 5,
\t[10] = "dieci",
} -- end`;

describe("lua", () => {
  it("legge tabelle, escape, commenti e chiavi numeriche", () => {
    const { name, value } = parseLua(SAMPLE);
    const t = asTable(value)!;
    expect(name).toBe("mission");
    expect(t.name).toBe('Prova "uno"\nriga2');
    expect(t.n).toBe(-125);
    expect(t.flag).toBe(true);
    expect(Object.keys(asTable(t.vuota)!).length).toBe(0);
    expect(listOf(t.lista).map((x) => x.x)).toEqual([1, 2]);
    expect(t.nudo).toBe(5);
    expect(t["10"]).toBe("dieci");
    expect(fromBytes(t.utf as string)).toBe("caffè");
  });
  it("round trip: serializza e rilegge identico, chiavi numeriche restano numeriche", () => {
    const a = parseLua(SAMPLE);
    const text = serializeLua(a.name, a.value);
    expect(text).toContain("[1] =");
    expect(text).toContain("[10] =");
    expect(text).not.toContain('["1"]');
    const b = parseLua(text);
    expect(JSON.stringify(b.value)).toBe(JSON.stringify(a.value));
  });
  it("byte non-UTF8 e UTF-8 restano intatti via latin1", () => {
    const raw = new Uint8Array([...new TextEncoder().encode('x = { ["a"] = "'), 0xc3, 0xa8, 0xff, ...new TextEncoder().encode('" }')]);
    const { value } = parseLua(latin1(raw));
    const out = bytesOfLatin1(serializeLua("x", value));
    expect([...out].join(",")).toContain("195,168,255");
    expect(fromBytes(toBytes("è"))).toBe("è");
  });
  it("errori chiari", () => {
    expect(() => parseLua("mission = { [1 = 2 }")).toThrow(/riga/);
    expect(() => parseLua('m = { ["a"] = "x }')).toThrow(/stringa/);
    expect(() => parseLua("m = { a = function() end }")).toThrow(/non supportato/);
  });
});
