// Reviewer demo sign-in: no SMS, isolated from Square, real phones unchanged.
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import request from "supertest";

process.env.SQUARE_ACCESS_TOKEN = "test";
process.env.SESSION_SECRET = "test-secret";
process.env.SQUARE_ENVIRONMENT = "sandbox";
process.env.TWILIO_ACCOUNT_SID = "AC_test";
process.env.TWILIO_AUTH_TOKEN = "secret";
process.env.TWILIO_VERIFY_SERVICE_SID = "VA_test";
process.env.REVIEW_DEMO_PHONE = "(513) 555-0199";
process.env.REVIEW_DEMO_CODE = "246810";

const catalog = JSON.parse(readFileSync(new URL("./catalog.fixture.json", import.meta.url), "utf8")).objects;
const VINE = "LHYYEP4EX4CJE";
const DEMO = "5135550199";
const DEMO_CODE = "246810";
const CUSTOMER = "5135550142";
const allWeek = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => ({ day_of_week: d, start_local_time: "00:00:00", end_local_time: "23:59:00" }));

const twilioCalls: Array<{ path: string; body: string }> = [];
const squareCalls: Array<{ method: string; path: string; body: any }> = [];
const ok = (j: any) => new Response(JSON.stringify(j), { status: 200 });

vi.stubGlobal("fetch", async (url: string, init: any) => {
  init = init ?? {};
  if (String(url).startsWith("https://verify.twilio.com/")) {
    const path = String(url).replace(/^https:\/\/verify\.twilio\.com\/v2\/Services\/VA_test/, "");
    twilioCalls.push({ path, body: String(init.body ?? "") });
    if (path === "/Verifications") return new Response(JSON.stringify({ status: "pending" }), { status: 201 });
    if (path === "/VerificationCheck") {
      const params = new URLSearchParams(String(init.body ?? ""));
      const approved = params.get("Code") === "654321";
      return ok({ status: approved ? "approved" : "pending" });
    }
    if (path === "" || path === "/") return ok({ friendly_name: "Kidd Coffee" });
    return new Response(JSON.stringify({ code: 20404, message: "not mocked" }), { status: 404 });
  }

  const path = String(url).replace(/^https:\/\/connect\.squareupsandbox\.com\/v2/, "");
  const body = init?.body ? JSON.parse(init.body) : undefined;
  squareCalls.push({ method: init?.method ?? "GET", path, body });
  if (path === "/locations") return ok({ locations: [{ id: VINE, name: "Vine Street", status: "ACTIVE", timezone: "America/New_York", address: { address_line_1: "601 Vine St" }, business_hours: { periods: allWeek } }] });
  if (path === "/catalog/search") return ok({ objects: catalog });
  if (path === "/customers/search") return ok({ customers: [{ id: "CUST1" }] });
  if (path === "/loyalty/accounts/search") return ok({ loyalty_accounts: [{ id: "LA1", balance: 12 }] });
  if (path === "/loyalty/programs/main") return ok({ program: { id: "P1", status: "ACTIVE", reward_tiers: [{ id: "T12", name: "Free Drink", points: 12 }] } });
  if (path === "/orders" && init.method === "POST") return ok({ order: { id: "ORD1", location_id: VINE, total_money: { amount: 735 }, fulfillments: [{ state: "PROPOSED" }] } });
  if (path === "/payments") return ok({ payment: { id: "PAY1", receipt_url: "https://squareup.com/receipt/x" } });
  if (path.startsWith("/loyalty/accounts/LA1/accumulate")) return ok({ events: [] });
  if (path === "/customers/groups?limit=50") return ok({ groups: [{ id: "G1", name: "App account deletion requests" }] });
  if (path === "/customers/CUST1/groups/G1") return ok({});
  if (path === "/orders/search") return ok({ orders: [] });
  return new Response(JSON.stringify({ errors: [{ code: "NOT_MOCKED", detail: path }] }), { status: 404 });
});

let app: any;
let resetAuthThrottles: () => void;
beforeAll(async () => {
  app = (await import("../src/app.js")).default;
  resetAuthThrottles = (await import("../src/auth.js")).resetAuthThrottles;
});
beforeEach(() => {
  resetAuthThrottles();
  twilioCalls.length = 0;
  squareCalls.length = 0;
});

async function latteLine() {
  const menu = (await request(app).get(`/menu/${VINE}`).expect(200)).body;
  const lat = menu.sections.flatMap((s: any) => s.items).find((i: any) => i.name === "Signature Latte");
  const v = lat.variations.find((x: any) => x.temp === "iced" && x.size === "16 oz");
  const flavor = lat.optionGroups.find((g: any) => g.name === "Kidd Signature Flavors").options[0];
  const oat = lat.optionGroups.find((g: any) => g.name === "Dairy Options").options.find((o: any) => o.name === "Oat Milk");
  return { variationId: v.id, quantity: 1, optionIds: [flavor.id, oat.id], forName: "Reviewer" };
}

async function demoToken() {
  await request(app).post("/auth/start").send({ phone: DEMO }).expect(200);
  const v = await request(app).post("/auth/verify").send({ phone: DEMO, code: DEMO_CODE }).expect(200);
  return v.body.token as string;
}

describe("review demo account", () => {
  it("starts sign-in for the demo phone without sending a Twilio text", async () => {
    const r = await request(app).post("/auth/start").send({ phone: "(513) 555-0199" }).expect(200);
    expect(r.body).toEqual({ ok: true });
    expect(twilioCalls.filter((c) => c.path === "/Verifications")).toHaveLength(0);
  });

  it("still rate-limits demo start requests", async () => {
    for (let i = 0; i < 4; i++) await request(app).post("/auth/start").send({ phone: DEMO }).expect(200);
    const r = await request(app).post("/auth/start").send({ phone: DEMO }).expect(429);
    expect(r.body.message).toMatch(/Too many codes/);
    expect(twilioCalls.filter((c) => c.path === "/Verifications")).toHaveLength(0);
  });

  it("issues a session for the demo code and rejects a wrong code", async () => {
    await request(app).post("/auth/verify").send({ phone: DEMO, code: "000000" }).expect(401);
    const r = await request(app).post("/auth/verify").send({ phone: "513-555-0199", code: DEMO_CODE }).expect(200);
    expect(r.body.token).toBeTruthy();
    expect(twilioCalls.filter((c) => c.path === "/VerificationCheck")).toHaveLength(0);
  });

  it("rate-limits demo verify guesses", async () => {
    for (let i = 0; i < 8; i++) await request(app).post("/auth/verify").send({ phone: DEMO, code: "111111" }).expect(401);
    const r = await request(app).post("/auth/verify").send({ phone: DEMO, code: DEMO_CODE }).expect(429);
    expect(r.body.message).toMatch(/Too many codes/);
  });

  it("returns a clean demo rewards summary without touching Square loyalty", async () => {
    const token = await demoToken();
    squareCalls.length = 0;
    const r = await request(app).get("/me/rewards").set("Authorization", `Bearer ${token}`).expect(200);
    expect(r.body).toMatchObject({ enrolled: true, balance: 5, next: { points: 12, pointsToGo: 7, name: "Free Drink" } });
    expect(r.body.available).toEqual([]);
    expect(squareCalls.some((c) => c.path.startsWith("/loyalty"))).toBe(false);
  });

  it("returns no usual order and does not search Square customers", async () => {
    const token = await demoToken();
    squareCalls.length = 0;
    const r = await request(app).get("/me/usual").set("Authorization", `Bearer ${token}`).expect(200);
    expect(r.body).toBeNull();
    expect(squareCalls.some((c) => c.path === "/customers/search" || c.path === "/orders/search")).toBe(false);
  });

  it("confirms demo account deletion without touching Square customers or groups", async () => {
    const token = await demoToken();
    squareCalls.length = 0;
    const r = await request(app).post("/me/delete-request").set("Authorization", `Bearer ${token}`).expect(200);
    expect(r.body).toEqual({ ok: true, message: "Got it. We'll delete your account and rewards within 30 days. You've been signed out." });
    expect(squareCalls.some((c) => c.path.startsWith("/customers"))).toBe(false);
  });

  it("places a demo order without creating a Square customer or loyalty account", async () => {
    const token = await demoToken();
    squareCalls.length = 0;
    const line = await latteLine();
    const r = await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send({
      locationId: VINE, lines: [line], pickup: { asap: true }, name: "Reviewer", tipCents: 0,
      sourceId: "cnon:card-nonce-ok", idempotencyKey: crypto.randomUUID(),
    }).expect(201);
    expect(r.body.pointEarned).toBe(false);
    const order = squareCalls.find((c) => c.path === "/orders" && c.method === "POST")!.body.order;
    expect(order.customer_id).toBeUndefined();
    expect(squareCalls.some((c) => c.path === "/customers/search" || c.path === "/customers")).toBe(false);
    expect(squareCalls.some((c) => c.path.startsWith("/loyalty"))).toBe(false);
    const payment = squareCalls.find((c) => c.path === "/payments")!.body;
    expect(payment.customer_id).toBeUndefined();
  });

  it("leaves normal customer sign-in, rewards, usual, and orders unchanged", async () => {
    await request(app).post("/auth/start").send({ phone: CUSTOMER }).expect(200);
    expect(twilioCalls.some((c) => c.path === "/Verifications" && c.body.includes("15135550142"))).toBe(true);
    await request(app).post("/auth/verify").send({ phone: CUSTOMER, code: DEMO_CODE }).expect(401);
    const v = await request(app).post("/auth/verify").send({ phone: CUSTOMER, code: "654321" }).expect(200);
    const token = v.body.token as string;

    squareCalls.length = 0;
    const rewards = await request(app).get("/me/rewards").set("Authorization", `Bearer ${token}`).expect(200);
    expect(rewards.body).toMatchObject({ enrolled: true, balance: 12 });
    expect(squareCalls.some((c) => c.path === "/loyalty/accounts/search")).toBe(true);

    const usual = await request(app).get("/me/usual").set("Authorization", `Bearer ${token}`).expect(200);
    expect(usual.body).toBeNull();
    expect(squareCalls.some((c) => c.path === "/customers/search")).toBe(true);

    squareCalls.length = 0;
    const line = await latteLine();
    const order = await request(app).post("/orders").set("Authorization", `Bearer ${token}`).send({
      locationId: VINE, lines: [line], pickup: { asap: true }, name: "Lane", tipCents: 0,
      sourceId: "cnon:card-nonce-ok", idempotencyKey: crypto.randomUUID(),
    }).expect(201);
    expect(order.body.pointEarned).toBe(true);
    expect(squareCalls.some((c) => c.path === "/customers/search")).toBe(true);
    expect(squareCalls.find((c) => c.path === "/orders" && c.method === "POST")!.body.order.customer_id).toBe("CUST1");
    expect(squareCalls.some((c) => c.path.startsWith("/loyalty/accounts/LA1/accumulate"))).toBe(true);
  });
});
