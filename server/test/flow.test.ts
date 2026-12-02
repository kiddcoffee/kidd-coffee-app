// End-to-end checks of the order server with Square's API faked out.
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync } from "node:fs";
import request from "supertest";

process.env.SQUARE_ACCESS_TOKEN = "test";
process.env.SESSION_SECRET = "test-secret";
process.env.SQUARE_ENVIRONMENT = "sandbox";

const catalog = JSON.parse(readFileSync(new URL("./catalog.fixture.json", import.meta.url), "utf8")).objects;
const VINE = "LHYYEP4EX4CJE";
const allWeek = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => ({ day_of_week: d, start_local_time: "00:00:00", end_local_time: "23:59:00" }));
const calls: Array<{ method: string; path: string; body: any }> = [];
let orderTotal = 735, failPayment = false, loyaltyDown = false, groupMade = false;
const pushes: any[] = [];
const readyOrders: any[] = [];

const ok = (j: any) => new Response(JSON.stringify(j), { status: 200 });
vi.stubGlobal("fetch", async (url: string, init: any) => {
  const path = url.replace(/^https:\/\/connect\.squareupsandbox\.com\/v2/, "");
  init = init ?? {};
  const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ method: init?.method ?? "GET", path, body });
  if (path === "/locations") return ok({ locations: [{ id: VINE, name: "Vine Street", status: "ACTIVE", timezone: "America/New_York", address: { address_line_1: "601 Vine St" }, business_hours: { periods: allWeek } }] });
  if (path === "/catalog/search") return ok({ objects: catalog });
  if (path === "/orders/calculate") return ok({ order: { total_money: { amount: 792 }, total_tax_money: { amount: 57 } } });
  if (path === "/customers/search") return ok({ customers: [{ id: "CUST1" }] });
  if (loyaltyDown && path.startsWith("/loyalty")) return new Response(JSON.stringify({ errors: [{ code: "INTERNAL_SERVER_ERROR" }] }), { status: 500 });
  if (path === "/loyalty/accounts/search") return ok({ loyalty_accounts: [{ id: "LA1", balance: 12 }] });
  if (path === "/loyalty/programs/main") return ok({ program: { id: "P1", status: "ACTIVE", reward_tiers: [{ id: "T12", name: "Free Drink", points: 12 }] } });
  if (path === "/orders" && init.method === "POST") return ok({ order: { id: "ORD1", location_id: VINE, total_money: { amount: orderTotal }, fulfillments: [{ state: "PROPOSED" }] } });
  if (path === "/loyalty/rewards") { orderTotal = 0; return ok({ reward: { id: "RW1" } }); }
  if (path === "/orders/ORD1") return ok({ order: { id: "ORD1", location_id: VINE, total_money: { amount: orderTotal }, fulfillments: [{ state: "PREPARED", pickup_details: {} }], line_items: [] } });
  if (path === "/payments") {
    if (failPayment) return new Response(JSON.stringify({ errors: [{ code: "CARD_DECLINED", category: "PAYMENT_METHOD_ERROR" }] }), { status: 400 });
    return ok({ payment: { id: "PAY1", receipt_url: "https://squareup.com/receipt/x" } });
  }
  if (path.startsWith("/loyalty/accounts/LA1/accumulate")) return ok({ events: [] });
  if (path === "/customers/groups?limit=50") return ok({ groups: groupMade ? [{ id: "G1", name: "App account deletion requests" }] : [] });
  if (path === "/customers/groups") { groupMade = true; return ok({ group: { id: "G1", name: body.group.name } }); }
  if (path === "/customers/CUST1/groups/G1") return ok({});
  if (path === "/orders/search") return ok({ orders: readyOrders });
  if (path.startsWith("/orders/") && init.method === "PUT") { const id = path.split("/")[2]; const o = readyOrders.find((x) => x.id === id); if (o) Object.assign(o.metadata, body.order.metadata); return ok({ order: o }); }
  if (url.startsWith("https://exp.host/")) { pushes.push(body[0]); return ok({ data: [{ status: "ok", id: "t1" }] }); }
  if (path === "/loyalty/rewards/RW1") return ok({});
  return new Response(JSON.stringify({ errors: [{ code: "NOT_MOCKED", detail: path }] }), { status: 404 });
});

let app: any;
let token = "";
beforeAll(async () => {
  app = (await import("../src/app.js")).default;
  await request(app).post("/auth/start").send({ phone: "(513) 555-0142" }).expect(200);
  const v = await request(app).post("/auth/verify").send({ phone: "513-555-0142", code: "000000" }).expect(200);
  token = v.body.token;
});

async function latteLine() {
  const menu = (await request(app).get(`/menu/${VINE}`).expect(200)).body;
  const lat = menu.sections.flatMap((s: any) => s.items).find((i: any) => i.name === "Signature Latte");
  const v = lat.variations.find((x: any) => x.temp === "iced" && x.size === "16 oz");
  const flavor = lat.optionGroups.find((g: any) => g.name === "Kidd Signature Flavors").options[0];
  const oat = lat.optionGroups.find((g: any) => g.name === "Dairy Options").options.find((o: any) => o.name === "Oat Milk");
  return { variationId: v.id, quantity: 1, optionIds: [flavor.id, oat.id], forName: "Lane" };
}
const base = (line: any, extra: any = {}) => ({
  locationId: VINE, lines: [line], pickup: { asap: true }, name: "Lane", tipCents: 110,
  sourceId: "cnon:card-nonce-ok", idempotencyKey: crypto.randomUUID(), ...extra,
});

describe("order flow", () => {
  it("lists the café as open and taking orders", async () => {
    const r = await request(app).get("/cafes").expect(200);
    expect(r.body[0]).toMatchObject({ name: "Vine Street", takingOrders: true });
  });

  it("rejects a wrong sign-in code", async () => {
    await request(app).post("/auth/verify").send({ phone: "5135550142", code: "123456" }).expect(401);
  });

  it("places a paid pickup order, sends it to the café, and adds the visit point", async () => {
    calls.length = 0; orderTotal = 735;
    const line = await latteLine();
    const r = await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send(base(line)).expect(201);
    expect(r.body).toMatchObject({ orderId: "ORD1", total: 845, cafe: { name: "Vine Street" } });
    const order = calls.find((c) => c.path === "/orders" && c.method === "POST")!.body.order;
    expect(order.location_id).toBe(VINE);
    expect(order.customer_id).toBe("CUST1");
    expect(order.fulfillments[0]).toMatchObject({ type: "PICKUP", pickup_details: { schedule_type: "ASAP", recipient: { display_name: "Lane", phone_number: "+15135550142" } } });
    expect(order.line_items[0]).toMatchObject({ catalog_object_id: line.variationId, note: "For: Lane" });
    const payment = calls.find((c) => c.path === "/payments")!.body;
    expect(payment).toMatchObject({ amount_money: { amount: 735 }, tip_money: { amount: 110 }, order_id: "ORD1", autocomplete: true });
    expect(calls.some((c) => c.path === "/loyalty/accounts/LA1/accumulate")).toBe(true);
  });

  it("refuses options that don't belong to the drink", async () => {
    const line = await latteLine();
    line.optionIds.push("NOT_A_REAL_OPTION");
    const r = await request(app).post("/orders").send(base(line)).expect(409);
    expect(r.body.message).toMatch(/isn't available/);
  });

  it("needs sign-in to use the free drink, and returns points if the card is declined", async () => {
    const line = await latteLine();
    await request(app).post("/orders").send(base(line, { rewardTierId: "T12" })).expect(409);
    calls.length = 0; orderTotal = 735; failPayment = true;
    const r = await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send(base(line, { rewardTierId: "T12" })).expect(402);
    expect(r.body.message).toMatch(/declined/);
    expect(calls.some((c) => c.path === "/loyalty/rewards/RW1" && c.method === "DELETE")).toBe(true);
    failPayment = false;
  });

  it("still takes the order when rewards are switched off", async () => {
    loyaltyDown = true;
    const line = await latteLine();
    const r = await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send(base(line)).expect(201);
    expect(r.body.pointEarned).toBe(false);
    const rw = await request(app).get("/me/rewards").set("Authorization", `Bearer ${token}`).expect(200);
    expect(rw.body.unavailable).toBe(true);
    await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send(base(line, { rewardTierId: "T12" })).expect(409);
    loyaltyDown = false;
  });

  it("saves the phone's notification token on the Square order", async () => {
    calls.length = 0; orderTotal = 735;
    const line = await latteLine();
    await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send(base(line, { pushToken: "ExponentPushToken[abcdefghijklmnop]" })).expect(201);
    const order = calls.find((c) => c.path === "/orders" && c.method === "POST")!.body.order;
    expect(order.metadata).toEqual({ kidd_push_token: "ExponentPushToken[abcdefghijklmnop]" });
    await request(app).post("/orders").send(base(line, { pushToken: "not-a-token" })).expect(400);
  });

  it("sends one 'it's ready' notification when the crew marks an order ready", async () => {
    const { checkReadyOrders } = await import("../src/notify.js");
    readyOrders.push(
      { id: "R1", version: 3, location_id: VINE, metadata: { kidd_push_token: "ExponentPushToken[abcdefghijklmnop]" }, fulfillments: [{ state: "PREPARED", pickup_details: { recipient: { display_name: "Lane" } } }] },
      { id: "R2", version: 1, location_id: VINE, metadata: {}, fulfillments: [{ state: "PREPARED" }] },
    );
    expect(await checkReadyOrders([VINE], () => "Vine Street")).toBe(1);
    expect(pushes[0]).toMatchObject({ to: "ExponentPushToken[abcdefghijklmnop]", title: "It's ready, Lane!", body: "Come grab it at Vine Street while it's perfect.", data: { orderId: "R1" } });
    expect(readyOrders[0].metadata.kidd_ready_notified).toBe("1");
    expect(await checkReadyOrders([VINE], () => "Vine Street")).toBe(0); // never twice
    expect(pushes).toHaveLength(1);
  });

  it("flags a deletion request on the customer in Square", async () => {
    calls.length = 0;
    await request(app).post("/me/delete-request").expect(401);
    const r = await request(app).post("/me/delete-request").set("Authorization", `Bearer ${token}`).expect(200);
    expect(r.body.ok).toBe(true);
    expect(calls.some((c) => c.path === "/customers/groups" && c.body.group.name === "App account deletion requests")).toBe(true);
    expect(calls.some((c) => c.path === "/customers/CUST1/groups/G1" && c.method === "PUT")).toBe(true);
  });

  it("reports order status from the café's fulfillment state", async () => {
    const r = await request(app).get("/orders/ORD1").expect(200);
    expect(r.body.status).toBe("ready");
  });

  it("shows rewards for a signed-in customer", async () => {
    const r = await request(app).get("/me/rewards").set("Authorization", `Bearer ${token}`).expect(200);
    expect(r.body).toMatchObject({ balance: 12, available: [{ name: "Free Drink" }] });
  });
});
