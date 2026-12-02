import { randomUUID } from "node:crypto";
import { sq } from "./square.js";

// Kidd Coffee's existing Square Loyalty program (the same one baristas use):
// 1 point per visit of $2+ before tax, 12 points = free drink.

let programCache: { at: number; program: any } | null = null;
export async function getProgram(): Promise<any> {
  if (programCache && Date.now() - programCache.at < 10 * 60 * 1000) return programCache.program;
  const { program } = await sq("GET", "/loyalty/programs/main");
  if (program?.status !== "ACTIVE") throw new Error("Loyalty program isn't active");
  programCache = { at: Date.now(), program };
  return program;
}

export async function findAccount(phone: string): Promise<any | null> {
  const r: any = await sq("POST", "/loyalty/accounts/search", { query: { mappings: [{ phone_number: phone }] }, limit: 1 });
  return r.loyalty_accounts?.[0] ?? null;
}

/** Finds the customer's loyalty account, enrolling them if they have none. */
export async function findOrEnroll(phone: string): Promise<any> {
  const existing = await findAccount(phone);
  if (existing) return existing;
  const program = await getProgram();
  const r: any = await sq("POST", "/loyalty/accounts", {
    idempotency_key: randomUUID(),
    loyalty_account: { program_id: program.id, mapping: { phone_number: phone } },
  });
  return r.loyalty_account;
}

/** What the app shows: balance, the next reward, and whether it is ready. */
export async function summary(phone: string) {
  const [program, account] = await Promise.all([getProgram(), findAccount(phone)]);
  const tiers = (program.reward_tiers ?? []).map((t: any) => ({ id: t.id, name: t.name, points: t.points }))
    .sort((a: any, b: any) => a.points - b.points);
  const balance = account?.balance ?? 0;
  const next = tiers.find((t: any) => t.points > balance) ?? tiers[tiers.length - 1];
  return {
    enrolled: !!account,
    balance,
    tiers,
    available: tiers.filter((t: any) => t.points <= balance),
    next: next ? { ...next, pointsToGo: Math.max(0, next.points - balance) } : null,
  };
}

/** Award the visit point for a paid app order. */
export async function accumulate(accountId: string, orderId: string, locationId: string) {
  return sq("POST", `/loyalty/accounts/${accountId}/accumulate`, {
    idempotency_key: `acc-${orderId}`,
    location_id: locationId,
    accumulate_points: { order_id: orderId },
  });
}

/** Applies a reward to an order (points are held until the order is paid). */
export async function createReward(accountId: string, tierId: string, orderId: string) {
  const r: any = await sq("POST", "/loyalty/rewards", {
    idempotency_key: `rw-${orderId}`,
    reward: { loyalty_account_id: accountId, reward_tier_id: tierId, order_id: orderId },
  });
  return r.reward;
}

export async function deleteReward(rewardId: string) {
  return sq("DELETE", `/loyalty/rewards/${rewardId}`);
}
