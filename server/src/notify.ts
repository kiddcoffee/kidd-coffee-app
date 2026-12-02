// "Your order's ready" phone notifications.
//
// When a customer allows notifications, the app sends its Expo push token
// with the order, and we save it on the Square order itself (order metadata),
// so nothing is lost if the server restarts. Every 30 seconds we look for app
// orders the crew has marked Ready on the register, send the notification
// once, and mark the order so it is never sent twice.

import { sq } from "./square.js";

export const PUSH_TOKEN_KEY = "kidd_push_token";
const NOTIFIED_KEY = "kidd_ready_notified";
const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
export const isPushToken = (t: string) => /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,}\]$/.test(t);

const sentHere = new Set<string>(); // backup in case marking the order fails

export async function sendPush(to: string, title: string, body: string, data: Record<string, string>) {
  const r = await fetch(EXPO_PUSH, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify([{ to, title, body, data, sound: "default", priority: "high", channelId: "orders" }]),
  });
  if (!r.ok) throw new Error(`push send failed ${r.status}`);
  const j: any = await r.json().catch(() => ({}));
  const ticket = j.data?.[0];
  if (ticket?.status === "error") throw new Error(`push refused: ${ticket.message}`);
}

/** The friendly words, in Kidd's voice. */
export function readyMessage(order: any, cafeName: string) {
  const name = order.fulfillments?.[0]?.pickup_details?.recipient?.display_name?.split(" ")[0];
  return {
    title: name ? `It's ready, ${name}!` : "Your order's ready!",
    body: `Come grab it at ${cafeName} while it's perfect.`,
  };
}

export async function checkReadyOrders(locationIds: string[], cafeName: (id: string) => string) {
  if (!locationIds.length) return 0;
  const since = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  const r: any = await sq("POST", "/orders/search", {
    location_ids: locationIds,
    query: {
      filter: {
        state_filter: { states: ["OPEN", "COMPLETED"] },
        fulfillment_filter: { fulfillment_types: ["PICKUP"], fulfillment_states: ["PREPARED"] },
        date_time_filter: { updated_at: { start_at: since } },
      },
      sort: { sort_field: "UPDATED_AT", sort_order: "DESC" },
    },
    limit: 100,
  });
  let sent = 0;
  for (const o of r.orders ?? []) {
    const token = o.metadata?.[PUSH_TOKEN_KEY];
    if (!token || o.metadata?.[NOTIFIED_KEY] || sentHere.has(o.id)) continue;
    if (o.fulfillments?.[0]?.state !== "PREPARED") continue;
    const msg = readyMessage(o, cafeName(o.location_id));
    try {
      await sendPush(token, msg.title, msg.body, { orderId: o.id });
      sentHere.add(o.id);
      sent++;
    } catch (e) {
      console.error("ready push failed", o.id, e);
      continue;
    }
    // Mark it on the order so a restart never sends it twice.
    await sq("PUT", `/orders/${o.id}`, {
      idempotency_key: `ready-${o.id}`,
      order: { location_id: o.location_id, version: o.version, metadata: { ...o.metadata, [NOTIFIED_KEY]: "1" } },
      fields_to_clear: [],
    }).catch((e) => console.error("could not mark order notified", o.id, e));
  }
  return sent;
}

export function startNotifier(getCafes: () => Promise<{ id: string; name: string }[]>) {
  const tick = async () => {
    try {
      const cafes = await getCafes();
      await checkReadyOrders(cafes.map((c) => c.id), (id) => cafes.find((c) => c.id === id)?.name ?? "the café");
    } catch (e) {
      console.error("ready check failed", e);
    }
  };
  setInterval(tick, 30_000);
  tick();
}
