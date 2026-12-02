// Checks the one-time menu copy into Square's test account, with Square faked.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

process.env.SQUARE_ACCESS_TOKEN = "sandbox-token";
process.env.SESSION_SECRET = "s";
process.env.SQUARE_ENVIRONMENT = "sandbox";
process.env.COPY_FROM_PRODUCTION_TOKEN = "live-token";

const catalog = JSON.parse(readFileSync(new URL("./catalog.fixture.json", import.meta.url), "utf8")).objects
  .map((o: any) => (o.type === "ITEM" ? { ...o, item_data: { ...o.item_data, some_new_setting: true } } : o));
const hours = { periods: [{ day_of_week: "MON", start_local_time: "07:00:00", end_local_time: "15:00:00" }] };
const live = [
  { id: "LHYYEP4EX4CJE", name: "Vine Street" }, { id: "L4H4N3DANYQHH", name: "Great American Tower" },
  { id: "L1XQ4D855T5BH", name: "Columbia Plaza" }, { id: "LNFJAE6Q01SJA", name: "HQ" },
].map((l) => ({ ...l, status: "ACTIVE", timezone: "America/New_York", address: { address_line_1: "x" }, business_hours: hours }));

const calls: { url: string; auth: string; method: string; body: any }[] = [];
const testStore = new Map<string, any>(); // what the fake test account holds
// A leftover from an earlier failed attempt, which the copy must clear.
testStore.set("LEFTOVER1", { type: "CATEGORY", id: "LEFTOVER1", category_data: { name: "Lattes" } });
let n = 0;
vi.stubGlobal("fetch", async (url: string, init: any) => {
  const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, auth: init.headers.Authorization, method: init.method, body });
  const ok = (j: any) => new Response(JSON.stringify(j), { status: 200 });
  const isLive = url.startsWith("https://connect.squareup.com");
  if (isLive && init.method !== "GET" && !url.endsWith("/catalog/search")) throw new Error("wrote to the live account!");
  if (url.endsWith("/locations") && init.method === "GET") return ok({ locations: isLive ? live : [{ id: "DEFAULT", name: "Default Test Account", status: "ACTIVE" }] });
  if (url.endsWith("/locations") && init.method === "POST") return ok({ location: { id: `TEST${++n}`, name: body.location.name } });
  if (url.endsWith("/catalog/search")) return ok(isLive ? { objects: catalog } : { objects: [...testStore.values()] });
  if (url.endsWith("/catalog/batch-delete")) { for (const id of body.object_ids) testStore.delete(id); return ok({ deleted_object_ids: body.object_ids }); }
  if (url.endsWith("/catalog/batch-upsert")) {
    const bad = (detail: string) => new Response(JSON.stringify({ errors: [{ code: "BAD_REQUEST", detail }] }), { status: 400 });
    // Like the real API: refuse a field it doesn't support.
    if (JSON.stringify(body).includes("\"some_new_setting\"")) return bad("Attribute `some_new_setting` is not supported for your API version.");
    const mappings: any[] = [];
    for (const b of body.batches) {
      // Like the real API: "#temp" IDs only resolve inside the same batch.
      const defined = new Set<string>();
      const collect = (o: any) => { defined.add(o.id); for (const v of o.item_data?.variations ?? []) defined.add(v.id); for (const m of o.modifier_list_data?.modifiers ?? []) defined.add(m.id); };
      b.objects.forEach(collect);
      const refs = JSON.stringify(b.objects).match(/"#[A-Z0-9]+"/g) ?? [];
      for (const r of refs) if (!defined.has(JSON.parse(r))) return bad(`references unknown object ${JSON.parse(r)}`);
      // Real IDs for everything, and remember what was written.
      const map = new Map<string, string>();
      for (const id of defined) { const real = "R" + id.slice(1); map.set(id, real); mappings.push({ client_object_id: id, object_id: real }); }
      for (const o of b.objects) {
        const saved = JSON.parse(JSON.stringify(o).replace(/"#([A-Z0-9]+)"/g, (_m, id) => JSON.stringify(map.get("#" + id))));
        for (const ref of JSON.stringify(saved).match(/"R[A-Z0-9]{10,}"/g) ?? []) {
          const id = JSON.parse(ref);
          if (!map.has("#" + id.slice(1)) && ![...testStore.values()].some((s: any) => JSON.stringify(s).includes(`"id":"${id}"`))) return bad(`references unknown object ${id}`);
        }
        testStore.set(saved.id, saved);
      }
    }
    return ok({ objects: [], id_mappings: mappings });
  }
  return new Response("{}", { status: 404 });
});

let upsert: any;
const ids0 = (objs: any[]) => new Set(objs.map((o: any) => o.id));
beforeAll(async () => {
  const { copyMenuToSandboxIfNeeded, copyStatus } = await import("../src/sandboxCopy.js");
  await copyMenuToSandboxIfNeeded();
  expect(copyStatus.state).toBe("done");
  expect(copyStatus.detail).toContain("some_new_setting");
  // What ended up in the fake test account, as Square would return it.
  upsert = { batches: [{ objects: [...testStore.values()] }] };
});

describe("copy menu to the test account", () => {
  it("clears leftovers from an earlier attempt", () => {
    expect(testStore.has("LEFTOVER1")).toBe(false);
  });

  it("only reads from the live account, with the live token", () => {
    for (const c of calls.filter((c) => c.url.startsWith("https://connect.squareup.com"))) {
      expect(c.auth).toBe("Bearer live-token");
      expect(c.method === "GET" || c.url.endsWith("/catalog/search")).toBe(true);
    }
  });

  it("creates the three cafés (not HQ) in the test account", () => {
    const made = calls.filter((c) => c.method === "POST" && c.url.endsWith("/locations")).map((c) => c.body.location.name);
    expect(made).toEqual(["Vine Street", "Great American Tower", "Columbia Plaza"]);
  });

  it("copies the app menu with every reference pointing at copied objects", () => {
    const objs = upsert.batches.flatMap((b: any) => b.objects);
    const text = JSON.stringify(objs);
    for (const liveId of ["LHYYEP4EX4CJE", "L4H4N3DANYQHH", "L1XQ4D855T5BH", "LNFJAE6Q01SJA"]) expect(text).not.toContain(liveId);
    expect(text).not.toContain("use_location_fulfillment_methods");
    expect(text).not.toContain("some_new_setting");
    const names = objs.filter((o: any) => o.type === "ITEM").map((o: any) => o.item_data.name);
    expect(names).toContain("Signature Latte");
    expect(names).not.toContain("Heineken");
    expect(names.some((x: string) => x.startsWith("*"))).toBe(false);
    for (const o of objs.filter((o: any) => o.type === "CATEGORY")) {
      expect(o.present_at_all_locations).toBeUndefined();
      expect(o.present_at_location_ids).toBeUndefined();
      expect(o.category_data.location_overrides).toBeUndefined();
      expect(o.category_data.category_type ?? "REGULAR_CATEGORY").toBe("REGULAR_CATEGORY");
      expect(["Lattes", "Classic Coffee & Espresso", "Drip Coffee", "Frappes", "Coffee Alternatives", "Prepared Food", "Quick Food"]).toContain(o.category_data.name);
    }
    for (const o of objs) {
      expect(o.id.startsWith("R")).toBe(true);
      expect(o.version).toBeUndefined();
      for (const m of o.item_data?.modifier_list_info ?? []) expect(m.modifier_list_id.startsWith("R")).toBe(true);
      for (const c of o.item_data?.categories ?? []) expect(ids0(objs).has(c.id)).toBe(true);
      for (const v of o.item_data?.variations ?? []) expect(v.item_variation_data.item_id).toBe(o.id);
    }
    const ids = new Set(objs.map((o: any) => o.id));
    for (const o of objs) for (const m of o.item_data?.modifier_list_info ?? []) expect(ids.has(m.modifier_list_id)).toBe(true);
  });

  it("builds the same app menu in the test account as the live one", async () => {
    const { buildMenu } = await import("../src/menu.js");
    const objs = upsert.batches.flatMap((b: any) => b.objects);
    const pairs: [string, string][] = [["LHYYEP4EX4CJE", "TEST1"], ["L4H4N3DANYQHH", "TEST2"], ["L1XQ4D855T5BH", "TEST3"]];
    for (const [liveLoc, testLoc] of pairs) {
      const liveMenu = buildMenu(catalog, liveLoc);
      const testMenu = buildMenu(objs, testLoc);
      const shape = (m: any) => m.sections.map((s: any) => `${s.name}:${s.items.map((i: any) => `${i.name}/${i.variations.length}/${i.optionGroups.map((g: any) => g.options.length).join(".")}`).sort().join(",")}`);
      expect(shape(testMenu)).toEqual(shape(liveMenu));
    }
  });

  it("keeps Columbia Plaza without the sandwiches", () => {
    const objs = upsert.batches.flatMap((b: any) => b.objects);
    const bec = objs.find((o: any) => o.item_data?.name === "Bacon, Egg, & Cheese Sandwich");
    expect(bec.present_at_location_ids).not.toContain("TEST3");
    expect(bec.present_at_location_ids).toEqual(expect.arrayContaining(["TEST1", "TEST2"]));
  });
});
