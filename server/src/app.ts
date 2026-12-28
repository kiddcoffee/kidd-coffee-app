import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { z } from "zod";
import { config, CAFE_NAMES } from "./config.js";
import { sq, fetchCatalog, SquareError } from "./square.js";
import { buildMenu, type Menu } from "./menu.js";
import { copyStatus } from "./sandboxCopy.js";
import { isOpen, todayLabel } from "./hours.js";
import { normalizePhone, sendCode, checkCode, issueToken, readToken, allowSend, allowVerify, SmsError, checkSmsSetup, lastSmsError, isReviewDemoPhone, reviewDemo, codesEqual, reviewDemoRewards } from "./auth.js";
import * as loyalty from "./loyalty.js";
import { OrderInput, CartLine, OrderProblem, quote, createOrder, getOrder, pay, statusOf, findOrCreateCustomer } from "./orders.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);
const phoneOf = (req: Request) => readToken(req.header("authorization"));

// ---------- cafés ----------
let locCache: { at: number; list: any[] } | null = null;
async function cafes() {
  if (locCache && Date.now() - locCache.at < 10 * 60 * 1000) return locCache.list;
  const { locations } = await sq("GET", "/locations");
  const active = (locations as any[]).filter((l) => l.status === "ACTIVE");
  let list = config.locationIds.map((id) => active.find((l) => l.id === id)).filter(Boolean);
  // In Square's test account the cafés have different IDs, so match by name.
  if (!list.length && config.squareEnv === "sandbox") list = CAFE_NAMES.map((n) => active.find((l) => l.name === n)).filter(Boolean);
  locCache = { at: Date.now(), list };
  return list;
}

// Names customers see in the app. Square location names stay unchanged.
const DISPLAY_NAMES: Record<string, string> = { L4H4N3DANYQHH: "Great American Bld." };
const displayName = (l: any) => DISPLAY_NAMES[l.id as string] ?? (l.name as string);

const appLocationIds = async () => (await cafes()).map((l) => l.id as string);
export const appCafes = async () => (await cafes()).map((l) => ({ id: l.id as string, name: displayName(l) }));
export const resetLocationCache = () => { locCache = null; catalogCache = null; };

app.get("/cafes", wrap(async (_req, res) => {
  const now = new Date();
  res.json((await cafes()).map((l) => {
    const periods = l.business_hours?.periods ?? [];
    return {
      id: l.id,
      name: displayName(l),
      where: l.address?.address_line_2 ? `${l.address.address_line_2} · ${l.address.address_line_1}` : l.address?.address_line_1,
      description: l.description ?? "",
      hoursToday: todayLabel(periods, now, l.timezone),
      openNow: isOpen(periods, now, l.timezone),
      // Stop taking ASAP orders when there isn't time to make them before close.
      takingOrders: isOpen(periods, now, l.timezone, config.asapMinutes),
      coordinates: l.coordinates ?? null,
      hours: periods,
      timezone: l.timezone,
    };
  }));
}));

// ---------- menu (live from Square, cached 5 min) ----------
let catalogCache: { at: number; objects: any[] } | null = null;
async function menuFor(locationId: string): Promise<Menu> {
  if (!(await appLocationIds()).includes(locationId)) throw new OrderProblem("That café isn't in the app.");
  if (!catalogCache || Date.now() - catalogCache.at > 5 * 60 * 1000) catalogCache = { at: Date.now(), objects: await fetchCatalog() };
  return buildMenu(catalogCache.objects, locationId);
}
app.get("/menu/:locationId", wrap(async (req, res) => res.json(await menuFor(String(req.params.locationId)))));

// ---------- sign in with a text code ----------
app.post("/auth/start", wrap(async (req, res) => {
  const phone = normalizePhone(String(req.body?.phone ?? ""));
  if (!phone) return res.status(400).json({ message: "That doesn't look like a phone number." });
  if (!allowSend(phone)) return res.status(429).json({ message: "Too many codes. Give it a few minutes and try again." });
  // Reviewer demo account: succeed without a Twilio text so store review can sign in.
  if (!isReviewDemoPhone(phone)) {
    try {
      await sendCode(phone);
    } catch (e) {
      if (e instanceof SmsError) return res.status(502).json({ message: e.friendly });
      throw e;
    }
  }
  res.json({ ok: true });
}));

app.post("/auth/verify", wrap(async (req, res) => {
  const phone = normalizePhone(String(req.body?.phone ?? ""));
  const code = String(req.body?.code ?? "");
  if (phone && isReviewDemoPhone(phone)) {
    if (!allowVerify(phone)) return res.status(429).json({ message: "Too many codes. Give it a few minutes and try again." });
    const demo = reviewDemo();
    if (!demo || !codesEqual(code, demo.code)) return res.status(401).json({ message: "That code didn't work. Try again?" });
    return res.json({ token: issueToken(phone) });
  }
  if (!phone || !(await checkCode(phone, code))) return res.status(401).json({ message: "That code didn't work. Try again?" });
  res.json({ token: issueToken(phone) });
}));

// ---------- rewards ----------
app.get("/me/rewards", wrap(async (req, res) => {
  const phone = phoneOf(req);
  if (!phone) return res.status(401).json({ message: "Sign in to see your rewards." });
  if (isReviewDemoPhone(phone)) return res.json(reviewDemoRewards());
  try {
    res.json(await loyalty.summary(phone));
  } catch (e) {
    // Rewards switched off or Square's loyalty service down: the app hides rewards.
    console.error("rewards unavailable", e);
    res.json({ enrolled: false, balance: 0, tiers: [], available: [], next: null, unavailable: true });
  }
}));

// The customer's most recent app/register order at our cafés, for "your usual".
app.get("/me/usual", wrap(async (req, res) => {
  const phone = phoneOf(req);
  if (!phone) return res.status(401).json({ message: "Sign in first." });
  if (isReviewDemoPhone(phone)) return res.json(null);
  const s: any = await sq("POST", "/customers/search", { query: { filter: { phone_number: { exact: phone } } }, limit: 1 });
  const customerId = s.customers?.[0]?.id;
  if (!customerId) return res.json(null);
  const r: any = await sq("POST", "/orders/search", {
    location_ids: await appLocationIds(),
    query: { filter: { customer_filter: { customer_ids: [customerId] }, state_filter: { states: ["COMPLETED"] } },
             sort: { sort_field: "CLOSED_AT", sort_order: "DESC" } },
    limit: 1,
  });
  const o = r.orders?.[0];
  if (!o) return res.json(null);
  res.json({
    locationId: o.location_id,
    lines: (o.line_items ?? []).filter((li: any) => li.catalog_object_id).map((li: any) => ({
      variationId: li.catalog_object_id, quantity: Number(li.quantity) || 1, name: li.name, variationName: li.variation_name,
      optionIds: (li.modifiers ?? []).map((m: any) => m.catalog_object_id).filter(Boolean),
      optionNames: (li.modifiers ?? []).map((m: any) => m.name),
    })),
  });
}));

// Apple requires a way to delete your account from inside the app. Lane's
// choice: the request is flagged in Square (customer group "App account
// deletion requests") and the team handles it within 30 days, so in-store
// points can be checked first.
const DELETE_GROUP = "App account deletion requests";
app.post("/me/delete-request", wrap(async (req, res) => {
  const phone = phoneOf(req);
  if (!phone) return res.status(401).json({ message: "Sign in first." });
  if (isReviewDemoPhone(phone)) {
    return res.json({ ok: true, message: "Got it. We'll delete your account and rewards within 30 days. You've been signed out." });
  }
  const s: any = await sq("POST", "/customers/search", { query: { filter: { phone_number: { exact: phone } } }, limit: 10 });
  const customers: any[] = s.customers ?? [];
  if (customers.length) {
    const g: any = await sq("GET", "/customers/groups?limit=50");
    let group = (g.groups ?? []).find((x: any) => x.name === DELETE_GROUP);
    if (!group) group = (await sq("POST", "/customers/groups", { idempotency_key: `grp-${DELETE_GROUP}`, group: { name: DELETE_GROUP } })).group;
    for (const c of customers) await sq("PUT", `/customers/${c.id}/groups/${group.id}`);
  }
  console.log("account deletion requested", customers.map((c) => c.id).join(",") || "(no Square profile)");
  res.json({ ok: true, message: "Got it. We'll delete your account and rewards within 30 days. You've been signed out." });
}));

// ---------- checkout ----------
const QuoteInput = z.object({ locationId: z.string(), lines: z.array(CartLine).min(1).max(30), rewardTierId: z.string().optional() });
app.post("/orders/quote", wrap(async (req, res) => {
  const input = QuoteInput.parse(req.body);
  const menu = await menuFor(input.locationId);
  res.json(await quote(menu, input.locationId, input.lines,
    input.rewardTierId ? { id: "preview", tierId: input.rewardTierId } : undefined));
}));

app.post("/orders", wrap(async (req, res) => {
  const input = OrderInput.parse(req.body);
  const phone = phoneOf(req);
  const cafe = (await cafes()).find((l) => l.id === input.locationId);
  if (!cafe) throw new OrderProblem("That café isn't in the app.");
  const periods = cafe.business_hours?.periods ?? [];
  const when = "asap" in input.pickup ? new Date() : new Date(input.pickup.at);
  if (!isOpen(periods, when, cafe.timezone, "asap" in input.pickup ? config.asapMinutes : 0) || when.getTime() < Date.now() - 60000)
    throw new OrderProblem(`${displayName(cafe)} isn't open for that pickup time. Pick another time or café?`);
  if (input.rewardTierId && !phone) throw new OrderProblem("Sign in to use your free drink.");

  const menu = await menuFor(input.locationId);
  // Reviewer demo orders stay guest-style: no Square customer or loyalty account.
  const attachCustomer = !!phone && !isReviewDemoPhone(phone);
  const customerId = attachCustomer ? await findOrCreateCustomer(phone!, input.name) : null;
  // Rewards never block an order: if loyalty isn't available, the coffee still goes through.
  const account = attachCustomer ? await loyalty.findOrEnroll(phone!).catch((e) => { console.error("rewards unavailable", e); return null; }) : null;
  if (input.rewardTierId && !account) throw new OrderProblem("Rewards aren't available right now, so the free drink can't be used. Your order wasn't charged.");

  let order = await createOrder(menu, input, phone, customerId);
  let reward: any = null;
  if (input.rewardTierId && account) {
    reward = await loyalty.createReward(account.id, input.rewardTierId, order.id);
    order = await getOrder(order.id); // now includes the free-drink discount
  }

  let payment: any;
  try {
    payment = await pay(order, input, customerId);
  } catch (e) {
    if (reward) await loyalty.deleteReward(reward.id).catch(() => {}); // give the points back
    throw e;
  }

  if (account) {
    // Visit point for this order ($2+ before tax, per the program rules). A
    // failure here never blocks the coffee; it is logged to fix by hand.
    await loyalty.accumulate(account.id, order.id, input.locationId).catch((e) => console.error("loyalty accumulate failed", order.id, e));
  }

  res.status(201).json({
    pointEarned: !!account,
    orderId: order.id,
    status: statusOf(order),
    total: Number(order.total_money.amount) + input.tipCents,
    receiptUrl: payment.receipt_url ?? null,
    cafe: { id: cafe.id, name: displayName(cafe) },
  });
}));

app.get("/orders/:id", wrap(async (req, res) => {
  const order = await getOrder(String(req.params.id));
  if (!(await appLocationIds()).includes(order.location_id)) return res.status(404).json({ message: "Order not found." });
  res.json({
    orderId: order.id,
    status: statusOf(order),
    locationId: order.location_id,
    pickupAt: order.fulfillments?.[0]?.pickup_details?.pickup_at ?? null,
    items: (order.line_items ?? []).map((li: any) => ({
      name: li.name, variation: li.variation_name, quantity: Number(li.quantity),
      options: (li.modifiers ?? []).map((m: any) => m.name),
    })),
  });
}));

let smsSetup: { ok: boolean; detail: string; at: string } | null = null;
export async function refreshSmsSetup() {
  smsSetup = { ...(await checkSmsSetup().catch((e) => ({ ok: false, detail: String(e?.message ?? e) }))), at: new Date().toISOString() };
}
app.get("/health", (_req, res) => res.json({
  ok: true, env: config.squareEnv,
  ...(copyStatus.state !== "idle" && copyStatus.state !== "skipped" ? { menuCopy: copyStatus } : {}),
  // Sign-in texts: whether Twilio accepts our settings, and the last failure (no secrets, no phone numbers).
  sms: { setup: smsSetup, lastError: lastSmsError },
}));

// ---------- errors: friendly words for customers, details in the log ----------
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof z.ZodError) return res.status(400).json({ message: "Something in that order didn't look right." });
  if (err instanceof OrderProblem) return res.status(409).json({ message: err.message });
  if (err instanceof SquareError) {
    console.error("Square error", err.status, JSON.stringify(err.errors));
    const card = err.errors.find((e) => e.category === "PAYMENT_METHOD_ERROR");
    if (card) return res.status(402).json({ message: "Your card was declined. Try another card or Apple Pay / Google Pay." });
    return res.status(502).json({ message: "We couldn't reach the café just now. Please try again." });
  }
  console.error(err);
  res.status(500).json({ message: "Something went wrong on our end. Please try again." });
});

export default app;
