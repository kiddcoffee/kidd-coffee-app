import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sq } from "./square.js";
import { indexMenu, type Menu } from "./menu.js";
import { config } from "./config.js";
import { PUSH_TOKEN_KEY, isPushToken } from "./notify.js";

export const CartLine = z.object({
  variationId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
  optionIds: z.array(z.string()).max(30).default([]),
  forName: z.string().max(40).optional(), // "For: Lane" on the cup
});

export const OrderInput = z.object({
  locationId: z.string(),
  lines: z.array(CartLine).min(1).max(30),
  pickup: z.union([z.object({ asap: z.literal(true) }), z.object({ at: z.string().datetime() })]),
  name: z.string().min(1).max(40),
  tipCents: z.number().int().min(0).max(10000).default(0),
  rewardTierId: z.string().optional(),
  sourceId: z.string().min(1), // card / Apple Pay / Google Pay token from In-App Payments
  verificationToken: z.string().optional(),
  idempotencyKey: z.string().uuid(),
  pushToken: z.string().max(200).refine(isPushToken).optional(), // "order ready" notification
});
export type OrderInput = z.infer<typeof OrderInput>;

export class OrderProblem extends Error {}

/** Checks every line against the café's live menu and builds Square line items. */
export function toLineItems(menu: Menu, lines: z.infer<typeof CartLine>[]) {
  const idx = indexMenu(menu);
  return lines.map((l) => {
    const hit = idx.get(l.variationId);
    if (!hit) throw new OrderProblem("Something in your bag isn't on this café's menu anymore.");
    if (hit.variation.soldOut) throw new OrderProblem(`Sorry, ${hit.item.name} is sold out right now.`);
    const chosen = new Set(l.optionIds);
    for (const g of hit.item.optionGroups) {
      const n = g.options.filter((o) => chosen.has(o.id)).length;
      if (n < g.min) throw new OrderProblem(`Pick a ${g.name.toLowerCase()} for your ${hit.item.name}.`);
      if (g.max != null && n > g.max) throw new OrderProblem(`Too many ${g.name.toLowerCase()} picked for your ${hit.item.name}.`);
    }
    const allowed = new Set(hit.item.optionGroups.flatMap((g) => g.options.map((o) => o.id)));
    for (const id of chosen) if (!allowed.has(id)) throw new OrderProblem(`That option isn't available for ${hit.item.name}.`);
    return {
      catalog_object_id: l.variationId,
      quantity: String(l.quantity),
      modifiers: [...chosen].map((id) => ({ catalog_object_id: id, quantity: "1" })),
      note: l.forName ? `For: ${l.forName}` : undefined,
    };
  });
}

function pickupDetails(input: Pick<OrderInput, "pickup" | "name">, phone: string | null) {
  const asap = "asap" in input.pickup;
  const at = asap ? new Date(Date.now() + config.asapMinutes * 60000) : new Date((input.pickup as { at: string }).at);
  return {
    recipient: { display_name: input.name, ...(phone ? { phone_number: phone } : {}) },
    schedule_type: asap ? "ASAP" : "SCHEDULED",
    pickup_at: at.toISOString(),
    prep_time_duration: `PT${config.asapMinutes}M`,
    note: "Ordered in the Kidd Coffee app",
  };
}

/** Real totals (with Square's tax and any reward) before paying. */
export async function quote(menu: Menu, locationId: string, lines: z.infer<typeof CartLine>[], reward?: { id: string; tierId: string }) {
  const r: any = await sq("POST", "/orders/calculate", {
    order: { location_id: locationId, line_items: toLineItems(menu, lines), pricing_options: { auto_apply_taxes: true } },
    ...(reward ? { proposed_rewards: [{ id: reward.id, reward_tier_id: reward.tierId }] } : {}),
  });
  const o = r.order;
  return {
    subtotal: Number(o.total_money.amount) - Number(o.total_tax_money?.amount ?? 0) + Number(o.total_discount_money?.amount ?? 0),
    discount: Number(o.total_discount_money?.amount ?? 0),
    tax: Number(o.total_tax_money?.amount ?? 0),
    total: Number(o.total_money.amount),
  };
}

export async function createOrder(menu: Menu, input: OrderInput, phone: string | null, customerId: string | null) {
  const r: any = await sq("POST", "/orders", {
    idempotency_key: `ord-${input.idempotencyKey}`,
    order: {
      location_id: input.locationId,
      ...(customerId ? { customer_id: customerId } : {}),
      source: { name: "Kidd Coffee App" },
      ...(input.pushToken ? { metadata: { [PUSH_TOKEN_KEY]: input.pushToken } } : {}),
      line_items: toLineItems(menu, input.lines),
      fulfillments: [{ type: "PICKUP", state: "PROPOSED", pickup_details: pickupDetails(input, phone) }],
      pricing_options: { auto_apply_taxes: true },
    },
  });
  return r.order;
}

export async function getOrder(orderId: string) {
  const r: any = await sq("GET", `/orders/${orderId}`);
  return r.order;
}

export async function pay(order: any, input: OrderInput, customerId: string | null) {
  const r: any = await sq("POST", "/payments", {
    idempotency_key: `pay-${input.idempotencyKey}`,
    source_id: input.sourceId,
    ...(input.verificationToken ? { verification_token: input.verificationToken } : {}),
    amount_money: { amount: Number(order.total_money.amount), currency: "USD" },
    ...(input.tipCents ? { tip_money: { amount: input.tipCents, currency: "USD" } } : {}),
    order_id: order.id,
    location_id: input.locationId,
    ...(customerId ? { customer_id: customerId } : {}),
    autocomplete: true,
    note: "Kidd Coffee App",
  });
  return r.payment;
}

/** Square fulfillment state → what the customer sees. */
export function statusOf(order: any): "received" | "making" | "ready" | "picked_up" | "canceled" {
  const f = order.fulfillments?.[0];
  switch (f?.state) {
    case "RESERVED": return "making";
    case "PREPARED": return "ready";
    case "COMPLETED": return "picked_up";
    case "CANCELED": case "FAILED": return "canceled";
    default: return "received";
  }
}

export async function findOrCreateCustomer(phone: string, name: string): Promise<string> {
  const s: any = await sq("POST", "/customers/search", { query: { filter: { phone_number: { exact: phone } } }, limit: 1 });
  if (s.customers?.[0]) return s.customers[0].id;
  const c: any = await sq("POST", "/customers", {
    idempotency_key: randomUUID(), given_name: name, phone_number: phone, note: "Joined through the Kidd Coffee app",
  });
  return c.customer.id;
}
