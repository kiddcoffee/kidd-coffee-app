import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildMenu } from "../src/menu.js";

const catalog = JSON.parse(readFileSync(new URL("./catalog.fixture.json", import.meta.url), "utf8")).objects;
const VINE = "LHYYEP4EX4CJE", GA = "L4H4N3DANYQHH", CP = "L1XQ4D855T5BH";
const names = (m: ReturnType<typeof buildMenu>) => m.sections.flatMap((s) => s.items.map((i) => i.name));
const find = (m: ReturnType<typeof buildMenu>, n: string) => m.sections.flatMap((s) => s.items).find((i) => i.name === n)!;

describe("buildMenu from the real Kidd catalog", () => {
  const vine = buildMenu(catalog, VINE);
  const cp = buildMenu(catalog, CP);
  const ga = buildMenu(catalog, GA);

  it("has the expected sections", () => {
    expect(vine.sections.map((s) => s.name)).toEqual(expect.arrayContaining(["Lattes", "Coffee & Espresso", "Drip Coffee", "Frappes", "Breakfast"]));
  });

  it("leaves out alcohol, supplies, archived and register duplicates", () => {
    const n = names(vine);
    for (const bad of ["Heineken", "White Claw", "Rhinegeist Truth", "Napkins - White", "*Americano", "$2 Mug Refill"]) expect(n).not.toContain(bad);
    expect(n.filter((x) => x === "Americano")).toHaveLength(1);
  });

  it("only shows sandwiches where the café carries them", () => {
    expect(names(ga)).toContain("Bacon, Egg, & Cheese Sandwich");
    expect(names(cp)).not.toContain("Bacon, Egg, & Cheese Sandwich");
    expect(names(cp)).toContain("Bacon Egg Bites");
  });

  it("splits hot/iced sizes and keeps real prices", () => {
    const lat = find(vine, "Signature Latte");
    const iced16 = lat.variations.find((v) => v.temp === "iced" && v.size === "16 oz")!;
    expect(iced16.price).toBe(560);
    expect(lat.variations.filter((v) => v.temp === "hot").map((v) => v.price)).toEqual([470, 520, 570]);
  });

  it("hides barista shortcut lists but keeps real options", () => {
    const lat = find(vine, "Signature Latte");
    const g = lat.optionGroups.map((x) => x.name);
    expect(g.some((x) => x.startsWith("🐐"))).toBe(false);
    expect(g).toContain("Kidd Signature Flavors");
    const milk = lat.optionGroups.find((x) => x.name === "Dairy Options")!;
    expect(milk.options.find((o) => o.name === "Oat Milk")!.price).toBe(75);
  });

  it("hides what Square marks hide-online, like Cash App does", () => {
    const lat = find(vine, "Signature Latte");
    const sig = lat.optionGroups.find((x) => x.name === "Kidd Signature Flavors")!.options.map((o) => o.name);
    expect(sig).not.toContain("Buckeye Candy");
    expect(sig.length).toBe(16);
    const top = lat.optionGroups.find((x) => x.name === "Toppers")?.options.map((o) => o.name) ?? [];
    expect(top).not.toContain("Caramel Drizzle");
  });

  it("charges for flavors the way the register does", () => {
    const amer = find(vine, "Americano");
    const flavors = amer.optionGroups.filter((x) => x.name === "Single Flavors");
    expect(flavors).toHaveLength(1);
    expect(flavors[0].options.find((o) => o.name === "Vanilla")!.price).toBe(70);
  });
});
