import { api, type Item, type Menu } from "./api";
import type { BagLine } from "./store";

let cache: { locationId: string; at: number; menu: Menu } | null = null;

export async function getMenu(locationId: string, force = false): Promise<Menu> {
  if (!force && cache && cache.locationId === locationId && Date.now() - cache.at < 3 * 60 * 1000) return cache.menu;
  const menu = await api.menu(locationId);
  cache = { locationId, at: Date.now(), menu };
  return menu;
}

export function findItem(menu: Menu, itemId: string): Item | undefined {
  for (const s of menu.sections) for (const i of s.items) if (i.id === itemId) return i;
}

/** Turns a past order's lines into bag lines, skipping anything no longer on the menu. */
export function linesFromOrder(menu: Menu, lines: { variationId: string; quantity: number; optionIds: string[] }[]): Omit<BagLine, "key">[] {
  const out: Omit<BagLine, "key">[] = [];
  for (const l of lines) {
    for (const s of menu.sections) for (const item of s.items) {
      const variation = item.variations.find((v) => v.id === l.variationId);
      if (!variation || variation.soldOut) continue;
      const options = item.optionGroups.flatMap((g) => g.options).filter((o) => l.optionIds.includes(o.id));
      out.push({ itemId: item.id, itemName: item.name, variation, options, quantity: l.quantity });
    }
  }
  return out;
}
