// One-time copy of the café menu from Kidd's live Square account into the
// Square test (Sandbox) account, so the app can be tested with fake cards.
//
// Runs at server start only when ALL of these hold:
//   - SQUARE_ENVIRONMENT=sandbox
//   - COPY_FROM_PRODUCTION_TOKEN is set (the live token; it is only READ from)
//   - the test account doesn't have the three cafés yet
// It never writes to the live account. Remove COPY_FROM_PRODUCTION_TOKEN
// from Render once the copy is done.

import { config, CAFE_NAMES } from "./config.js";
import { sq, sqProduction, fetchCatalog } from "./square.js";
import { buildMenu, SECTIONS } from "./menu.js";

const LIVE_IDS = ["LHYYEP4EX4CJE", "L4H4N3DANYQHH", "L1XQ4D855T5BH"]; // Vine, Great American, Columbia Plaza

export interface CopyStatus { state: "idle" | "running" | "done" | "skipped" | "failed"; detail: string; at: string }
export const copyStatus: CopyStatus = { state: "idle", detail: "", at: new Date().toISOString() };
const set = (state: CopyStatus["state"], detail: string) => {
  Object.assign(copyStatus, { state, detail, at: new Date().toISOString() });
  console.log(`[menu copy] ${state}: ${detail}`);
};

// Fields Square sets itself, or that point at things we don't copy.
const DROP_KEYS = new Set(["version", "updated_at", "created_at", "catalog_v1_ids", "image_ids", "channels",
  "ecom_uri", "ecom_image_uris", "is_deleted", "present_at_all_locations_v2", "location_overrides_v2", "image_id",
  "team_member_ids", "item_variation_vendor_info_ids", "item_variation_vendor_infos", "measurement_unit_id",
  "item_options", "item_option_values", "custom_attribute_values",
  // Newer live-account settings the public API won't accept.
  "use_location_fulfillment_methods"]);

/** Removes every key with this name, at any depth. */
function stripKey(value: any, key: string): any {
  if (Array.isArray(value)) return value.map((v) => stripKey(v, key));
  if (value && typeof value === "object") {
    const out: any = {};
    for (const [k, v] of Object.entries(value)) if (k !== key) out[k] = stripKey(v, key);
    return out;
  }
  return value;
}

/** Deep copy that swaps live IDs for "#temp" IDs (catalog) or test IDs (locations). */
function remap(value: any, ids: Set<string>, locs: Map<string, string>): any {
  if (Array.isArray(value)) return value.map((v) => remap(v, ids, locs)).filter((v) => v !== undefined);
  if (value && typeof value === "object") {
    // A per-café setting for a café we don't copy (e.g. HQ): leave it out.
    if (typeof value.location_id === "string" && !locs.has(value.location_id)) return undefined;
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      if (DROP_KEYS.has(k)) continue;
      const r = remap(v, ids, locs);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  if (typeof value === "string") {
    if (ids.has(value)) return "#" + value;
    if (locs.has(value)) return locs.get(value);
  }
  return value;
}

/** Presence at the test cafés, computed from presence at the live ones. */
function presence(obj: any, locs: Map<string, string>) {
  const at = LIVE_IDS.filter((id) =>
    obj.present_at_all_locations ? !(obj.absent_at_location_ids ?? []).includes(id) : (obj.present_at_location_ids ?? []).includes(id));
  return { present_at_all_locations: false, present_at_location_ids: at.map((id) => locs.get(id)!), absent_at_location_ids: [] };
}

export async function copyMenuToSandboxIfNeeded(): Promise<void> {
  const token = config.copyFromProductionToken;
  if (config.squareEnv !== "sandbox" || !token) { set("skipped", "not configured"); return; }
  try {
    set("running", "checking the test account");
    const { locations: testLocs = [] } = await sq("GET", "/locations");

    // 1. Cafés
    set("running", "copying cafés");
    const { locations: liveLocs } = await sqProduction(token, "/locations");
    const locMap = new Map<string, string>();
    for (const id of LIVE_IDS) {
      const live = (liveLocs as any[]).find((l) => l.id === id);
      if (!live) throw new Error(`live café ${id} not found`);
      const existing = (testLocs as any[]).find((l) => l.name === live.name);
      if (existing) { locMap.set(id, existing.id); continue; }
      const { location } = await sq("POST", "/locations", { location: {
        name: live.name, type: "PHYSICAL", address: live.address, timezone: live.timezone,
        business_hours: live.business_hours, description: live.description, phone_number: live.phone_number,
        business_email: live.business_email, coordinates: live.coordinates,
      } });
      locMap.set(id, location.id);
    }

    // 2. Menu: exactly what the app shows at any of the three cafés,
    //    plus the option lists, categories and taxes those items use.
    set("running", "reading the live menu");
    const all = await fetchCatalog((p, b) => sqProduction(token, p, b), ["ITEM", "CATEGORY", "MODIFIER_LIST", "TAX"]);
    const byId = new Map(all.map((o) => [o.id, o]));
    const keepItems = new Set<string>();
    for (const loc of LIVE_IDS) for (const s of buildMenu(all, loc).sections) for (const i of s.items) keepItems.add(i.id);

    const items = all.filter((o) => keepItems.has(o.id));

    // Already fully copied? Then nothing to do. Otherwise clear the TEST
    // account's menu (left over from an earlier attempt) and copy fresh.
    const testCatalog = await fetchCatalog(undefined, ["ITEM", "CATEGORY", "MODIFIER_LIST", "TAX"]);
    const testItemNames = new Set(testCatalog.filter((o) => o.type === "ITEM").map((o) => o.item_data?.name));
    if (items.every((i) => testItemNames.has(i.item_data.name)) && testItemNames.size === items.length) {
      set("done", `test account already has the cafés and all ${items.length} menu items`);
      return;
    }
    if (testCatalog.length) {
      set("running", `clearing ${testCatalog.length} leftover test-menu objects`);
      const ids = testCatalog.map((o) => o.id);
      for (let i = 0; i < ids.length; i += 200) await sq("POST", "/catalog/batch-delete", { object_ids: ids.slice(i, i + 200) });
    }
    const lists = new Set<string>(), cats = new Set<string>(), taxes = new Set<string>();
    for (const it of items) {
      const d = it.item_data;
      for (const m of d.modifier_list_info ?? []) lists.add(m.modifier_list_id);
      for (const c of d.categories ?? []) cats.add(c.id);
      if (d.category_id) cats.add(d.category_id);
      if (d.reporting_category?.id) cats.add(d.reporting_category.id);
      for (const t of d.tax_ids ?? []) taxes.add(t);
    }
    // Only the categories the app sorts its menu by (Lattes, Frappes, ...).
    const sectionCats = new Set(SECTIONS.flatMap(([, c]) => c));
    for (const id of [...cats]) if (!sectionCats.has(byId.get(id)?.category_data?.name)) cats.delete(id);
    const pick = (set: Set<string>) => [...set].map((id) => byId.get(id)).filter(Boolean);
    const objects = [...pick(taxes), ...pick(cats), ...pick(lists), ...items];

    // Every live ID that will exist in the copy (top-level + nested variations/modifiers).
    const ids = new Set<string>();
    for (const o of objects) {
      ids.add(o.id);
      for (const v of o.item_data?.variations ?? []) ids.add(v.id);
      for (const m of o.modifier_list_data?.modifiers ?? []) ids.add(m.id);
    }

    const prepared = objects.map((o) => {
      const copy = remap(o, ids, locMap);
      if (o.type === "CATEGORY") {
        // Categories are shared by every café in Square: no per-café settings.
        delete copy.present_at_all_locations; delete copy.present_at_location_ids; delete copy.absent_at_location_ids;
        if (copy.category_data) {
          delete copy.category_data.location_overrides;
          delete copy.category_data.parent_category; delete copy.category_data.root_category; delete copy.category_data.path_to_root;
          // Square's "menu" categories hang off online menus that the test
          // account doesn't have, so every copied category is a plain one.
          copy.category_data.category_type = "REGULAR_CATEGORY";
          delete copy.category_data.is_top_level;
        }
        return copy;
      }
      Object.assign(copy, presence(o, locMap));
      const testLocIds = new Set(locMap.values());
      for (const [i, v] of (copy.item_data?.variations ?? []).entries()) {
        Object.assign(v, presence(o.item_data.variations[i], locMap));
        const vd = v.item_variation_data;
        if (vd?.location_overrides) vd.location_overrides = vd.location_overrides.filter((x: any) => testLocIds.has(x.location_id));
      }
      for (const [i, m] of (copy.modifier_list_data?.modifiers ?? []).entries()) Object.assign(m, presence(o.modifier_list_data.modifiers[i], locMap));
      // Drop references to anything we didn't copy (e.g. a category only used elsewhere).
      if (copy.item_data?.categories) copy.item_data.categories = copy.item_data.categories.filter((c: any) => String(c.id).startsWith("#"));
      if (copy.item_data?.reporting_category && !String(copy.item_data.reporting_category.id).startsWith("#")) delete copy.item_data.reporting_category;
      if (copy.item_data?.category_id && !String(copy.item_data.category_id).startsWith("#")) delete copy.item_data.category_id;
      if (copy.item_data?.tax_ids) copy.item_data.tax_ids = copy.item_data.tax_ids.filter((t: string) => t.startsWith("#"));
      if (copy.category_data?.parent_category) delete copy.category_data.parent_category;
      if (copy.category_data?.root_category) delete copy.category_data.root_category;
      if (copy.category_data?.path_to_root) delete copy.category_data.path_to_root;
      return copy;
    });

    // Write in stages, because Square only links temporary "#" IDs within a
    // single batch: first taxes, categories and option lists, then the items
    // (pointing at the real IDs Square handed back), a few at a time.
    const skipped: string[] = [];
    const realId = new Map<string, string>();
    const swapIds = (v: any): any =>
      Array.isArray(v) ? v.map(swapIds)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swapIds(x)]))
      : typeof v === "string" && realId.has(v) ? realId.get(v) : v;
    const applySkips = (o: any) => {
      let c = o;
      for (const sk of skipped) {
        const [type, key] = sk.includes(".") ? sk.split(".") : [null, sk];
        if (type) { if (c.type === type) { c = { ...c }; delete c[key]; } }
        else c = stripKey(c, key);
      }
      return c;
    };

    // If Square refuses a setting it doesn't support, drop that setting and retry.
    async function upsert(objects: any[], label: string) {
      for (let attempt = 0; ; attempt++) {
        const batch = objects.map((o) => applySkips(swapIds(o)));
        try {
          const r: any = await sq("POST", "/catalog/batch-upsert", {
            idempotency_key: `kidd-copy-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            batches: [{ objects: batch }],
          });
          for (const m of r.id_mappings ?? []) realId.set(m.client_object_id, m.object_id);
          return;
        } catch (e: any) {
          const msg: string = e?.message ?? "";
          const attr = /Attribute `([a-z0-9_]+)` is not supported/i.exec(msg)?.[1];
          const def = /Invalid attribute for definition ([a-z0-9_]+) .*?of type ([A-Z_]+)/.exec(msg);
          const key = attr ?? (def ? `${def[2]}.${def[1]}` : null);
          if (!key || skipped.includes(key) || attempt >= 15) throw new Error(`${label}: ${msg}`);
          skipped.push(key);
          set("running", `Square doesn't accept "${key}"; leaving it out and retrying`);
        }
      }
    }

    const base = prepared.filter((o) => o.type !== "ITEM");
    const itemObjs = prepared.filter((o) => o.type === "ITEM");
    set("running", `writing ${base.length} categories, option lists and taxes`);
    for (let i = 0; i < base.length; i += 200) await upsert(base.slice(i, i + 200), "categories/options");
    for (let i = 0; i < itemObjs.length; i += 20) {
      set("running", `writing menu items ${i + 1}–${Math.min(i + 20, itemObjs.length)} of ${itemObjs.length}`);
      await upsert(itemObjs.slice(i, i + 20), "items");
    }

    set("done", `copied 3 cafés and ${items.length} menu items (${lists.size} option lists, ${cats.size} categories, ${taxes.size} taxes)` +
      (skipped.length ? `; left out unsupported settings: ${skipped.join(", ")}` : ""));
  } catch (e: any) {
    set("failed", e?.message ?? String(e));
  }
}
