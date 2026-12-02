// Turns Kidd Coffee's raw Square catalog into the customer menu for one café.
// Pure function: no network, so it is tested against a real catalog snapshot.

export type Money = number; // cents

export interface MenuOption { id: string; name: string; price: Money }
export interface MenuOptionGroup {
  id: string; name: string; multiple: boolean; min: number; max: number | null; options: MenuOption[];
}
export interface MenuVariation { id: string; name: string; temp: "hot" | "iced" | null; size: string | null; price: Money; soldOut: boolean }
export interface MenuItem {
  id: string; name: string; section: string; description: string;
  variations: MenuVariation[]; optionGroups: MenuOptionGroup[]; icon: IconKind;
}
export type IconKind = "hot" | "iced" | "frappe" | "tea" | "smoothie" | "espresso" | "sandwich" | "bakery" | "bottle";
export interface Menu { locationId: string; sections: { name: string; items: MenuItem[] }[] }

// Square category → app section, in the order customers see them.
export const SECTIONS: Array<[string, string[]]> = [
  ["Lattes", ["Lattes"]],
  ["Coffee & Espresso", ["Classic Coffee & Espresso"]],
  ["Drip Coffee", ["Drip Coffee"]],
  ["Frappes", ["Frappes"]],
  ["Tea, Smoothies & More", ["Coffee Alternatives"]],
  ["Breakfast", ["Prepared Food"]],
  ["Bakery & Snacks", ["Quick Food"]],
];

// Register-only items that make no sense to order ahead.
const SKIP_ITEMS = new Set([
  "$2 Mug Refill", "$1 Drip Same Day Refill", "Box of Coffee", "Espresso Shot", "Milk Cup", "Water Cup",
  "Lunchables", "String Cheese Stick", "Pickle Pack", "Sea Salt Kettle Cooked Chips",
]);
// Lane chose: no alcohol in the app.
const ALCOHOL = /heineken|white claw|rhinegeist|beer|seltzer|wine/i;
// Barista shortcut lists (🐐) and placeholders stay on the register.
const SKIP_LIST = (name: string) => name.startsWith("🐐") || name === "All Mods" || name === "Kidd Limited";
// Register-only option entries. (Options marked "hide online" in Square are
// also left out, the same as Cash App ordering; Lane's choice.)
const SKIP_OPTION = new Set(["Charge Flavor", "Flavoring", "No Flavoring", "---", "Extra Extra", "Surprise Me", "test 1", "Placeholder"]);

function presentAt(obj: any, loc: string): boolean {
  if (obj.present_at_all_locations) return !(obj.absent_at_location_ids ?? []).includes(loc);
  return (obj.present_at_location_ids ?? []).includes(loc);
}

function parseVariationName(name: string): { temp: "hot" | "iced" | null; size: string | null } {
  const m = /^(Hot|Iced)\s*-\s*(.+)$/i.exec(name.trim());
  if (!m) return { temp: null, size: null };
  return { temp: m[1].toLowerCase() as "hot" | "iced", size: m[2].replace(/oz$/i, " oz").replace(/\s+/g, " ").trim() };
}

function iconFor(section: string, name: string, temps: Set<string>): IconKind {
  if (section === "Breakfast") return /bagel|oatmeal/i.test(name) ? "bakery" : "sandwich";
  if (section === "Bakery & Snacks") return /yogurt|water|soda/i.test(name) ? "bottle" : "bakery";
  if (section === "Frappes") return "frappe";
  if (/smoothie|shake|blast/i.test(name)) return "smoothie";
  if (/tea|chai|matcha|fog|refresher|spark/i.test(name)) return "tea";
  if (/espresso|cortado|macchiato|flat white/i.test(name) && !temps.size) return "espresso";
  return temps.has("hot") ? "hot" : "iced";
}

export function buildMenu(objects: any[], locationId: string): Menu {
  const categories = new Map<string, string>();
  const lists = new Map<string, any>();
  for (const o of objects) {
    if (o.is_deleted) continue;
    // Categories are shared by every café; only items and options vary by café.
    if (o.type === "CATEGORY") categories.set(o.id, o.category_data?.name);
    if (o.type === "MODIFIER_LIST" && presentAt(o, locationId)) lists.set(o.id, o);
  }
  const sectionOf = (catNames: string[]) => SECTIONS.find(([, cats]) => cats.some((c) => catNames.includes(c)))?.[0];

  const seen = new Set<string>();
  const bySection = new Map<string, MenuItem[]>();
  for (const o of objects) {
    if (o.type !== "ITEM" || o.is_deleted) continue;
    const d = o.item_data ?? {};
    const name: string = (d.name ?? "").trim();
    if (!name || d.is_archived || name.startsWith("*") || SKIP_ITEMS.has(name) || ALCOHOL.test(name)) continue;
    if (!presentAt(o, locationId)) continue;
    const catNames = (d.categories ?? []).map((c: any) => categories.get(c.id)).filter(Boolean);
    if (d.category_id) catNames.push(categories.get(d.category_id));
    const section = sectionOf(catNames);
    if (!section) continue;
    const key = section + "|" + name.toLowerCase();
    if (seen.has(key)) continue; // register duplicates

    const variations: MenuVariation[] = [];
    let unpriced = false;
    for (const v of d.variations ?? []) {
      if (v.is_deleted || !presentAt(v, locationId)) continue;
      const vd = v.item_variation_data ?? {};
      const amount = vd.price_money?.amount;
      if (vd.pricing_type === "VARIABLE_PRICING" || amount == null) { unpriced = true; continue; }
      const override = (vd.location_overrides ?? []).find((x: any) => x.location_id === locationId);
      const { temp, size } = parseVariationName(vd.name ?? "");
      variations.push({
        id: v.id, name: vd.name || "Regular", temp, size,
        price: Number(override?.price_money?.amount ?? amount),
        soldOut: !!override?.sold_out,
      });
    }
    if (!variations.length || (unpriced && !variations.length)) continue;

    // Option groups. When an item carries two lists with the same name
    // (e.g. a free "Single Flavors" and a +$0.70 one), keep the priced one so
    // the app never gives away what the register charges for.
    const groups: MenuOptionGroup[] = [];
    for (const info of d.modifier_list_info ?? []) {
      if (info.enabled === false) continue;
      const ml = lists.get(info.modifier_list_id);
      if (!ml) continue;
      const md = ml.modifier_list_data ?? {};
      if (SKIP_LIST(md.name ?? "")) continue;
      const options: MenuOption[] = (md.modifiers ?? [])
        .filter((m: any) => !m.is_deleted && presentAt(m, locationId) && !m.modifier_data?.hidden_online && !SKIP_OPTION.has(m.modifier_data?.name))
        .map((m: any) => ({ id: m.id, name: m.modifier_data.name, price: Number(m.modifier_data.price_money?.amount ?? 0) }));
      if (!options.length) continue;
      const g: MenuOptionGroup = {
        id: ml.id, name: md.name, multiple: md.selection_type === "MULTIPLE",
        min: Math.max(0, Number(info.min_selected_modifiers ?? md.min_selected_modifiers ?? 0)),
        max: (() => { const x = Number(info.max_selected_modifiers ?? md.max_selected_modifiers ?? -1); return x > 0 ? x : (md.selection_type === "MULTIPLE" ? null : 1); })(),
        options,
      };
      const twin = groups.findIndex((x) => x.name === g.name);
      if (twin >= 0) {
        const pricey = (x: MenuOptionGroup) => x.options.filter((o) => o.price > 0).length;
        if (pricey(g) > pricey(groups[twin])) groups[twin] = g;
        continue;
      }
      groups.push(g);
    }

    seen.add(key);
    const temps = new Set(variations.map((v) => v.temp).filter(Boolean) as string[]);
    const item: MenuItem = {
      id: o.id, name, section, description: d.description_plaintext ?? "",
      variations, optionGroups: groups, icon: iconFor(section, name, temps),
    };
    if (!bySection.has(section)) bySection.set(section, []);
    bySection.get(section)!.push(item);
  }

  return {
    locationId,
    sections: SECTIONS.map(([s]) => ({ name: s, items: bySection.get(s) ?? [] })).filter((s) => s.items.length),
  };
}

/** Index for validating an incoming order against the live menu. */
export function indexMenu(menu: Menu) {
  const variations = new Map<string, { item: MenuItem; variation: MenuVariation }>();
  for (const s of menu.sections) for (const item of s.items) for (const v of item.variations) variations.set(v.id, { item, variation: v });
  return variations;
}
