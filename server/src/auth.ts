import { createHmac, timingSafeEqual } from "node:crypto";
import { config, devAuth } from "./config.js";

// Customers sign in with the phone number they already give at the register,
// confirmed by a one-time text code (Twilio Verify). The session token is an
// HMAC-signed "phone.expiry" string; no passwords are stored anywhere.

export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  return null;
}

/** Demo reviewer account, or null when either env var is unset/blank or the phone is invalid. */
export function reviewDemo(): { phone: string; code: string } | null {
  const rawPhone = String(config.reviewDemoPhone ?? "").trim();
  const code = String(config.reviewDemoCode ?? "").trim();
  if (!rawPhone || !code) return null;
  const phone = normalizePhone(rawPhone);
  return phone ? { phone, code } : null;
}

export function isReviewDemoPhone(phone: string): boolean {
  const demo = reviewDemo();
  return !!demo && demo.phone === phone;
}

/** Constant-time string compare that does not leak length via early return. */
export function codesEqual(given: string, expected: string): boolean {
  const a = createHmac("sha256", "review-demo-code").update(given).digest();
  const b = createHmac("sha256", "review-demo-code").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Clean rewards card for reviewers: 5 of 12 points, no Square loyalty lookup. */
export function reviewDemoRewards() {
  const tier = { id: "review-demo-free-drink", name: "Free Drink", points: 12 };
  return {
    enrolled: true,
    balance: 5,
    tiers: [tier],
    available: [] as typeof tier[],
    next: { ...tier, pointsToGo: 7 },
  };
}

const twilioAuth = () => "Basic " + Buffer.from(`${config.twilioSid}:${config.twilioToken}`).toString("base64");
const verifyUrl = (p: string) => `https://verify.twilio.com/v2/Services/${config.twilioVerifyService}/${p}`;

export async function sendCode(phone: string): Promise<void> {
  if (devAuth) { console.warn(`[dev auth] code for ${phone} is 000000`); return; }
  const r = await fetch(verifyUrl("Verifications"), {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: phone, Channel: "sms" }),
  });
  if (!r.ok) {
    const j: any = await r.json().catch(() => ({}));
    // Twilio's own reason (e.g. 20003 bad credentials, 20404 wrong Verify
    // service, 60200 bad number, 60203 too many tries, 21608 trial account).
    const why = `Twilio ${r.status}${j.code ? ` code ${j.code}` : ""}: ${j.message ?? "no message"}`;
    console.error("Could not send the text code:", why, j.more_info ?? "");
    lastSmsError = { at: new Date().toISOString(), why };
    throw new SmsError(j.code);
  }
  lastSmsError = null;
}

export class SmsError extends Error {
  constructor(public twilioCode?: number) { super("Could not send the text code"); }
  /** What the customer sees. */
  get friendly() {
    if (this.twilioCode === 60200 || this.twilioCode === 21211) return "That phone number didn't work. Check it and try again?";
    if (this.twilioCode === 60203) return "Too many codes for that number. Give it a few minutes and try again.";
    return "We couldn't send your code just now. Please try again in a minute.";
  }
}

export let lastSmsError: { at: string; why: string } | null = null;

/** Startup check that the Twilio settings work, without sending a text. */
export async function checkSmsSetup(): Promise<{ ok: boolean; detail: string }> {
  if (devAuth) return { ok: false, detail: "Twilio not configured (test code 000000 in use)" };
  const r = await fetch(`https://verify.twilio.com/v2/Services/${config.twilioVerifyService}`, { headers: { Authorization: twilioAuth() } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, detail: `Twilio ${r.status}${j.code ? ` code ${j.code}` : ""}: ${j.message ?? "no message"}` };
  return { ok: true, detail: `Verify service "${j.friendly_name}" found` };
}

export async function checkCode(phone: string, code: string): Promise<boolean> {
  if (devAuth) return code === "000000";
  const r = await fetch(verifyUrl("VerificationCheck"), {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: phone, Code: code }),
  });
  if (!r.ok) return false;
  const j: any = await r.json();
  return j.status === "approved";
}

const DAY = 24 * 60 * 60 * 1000;
const sign = (s: string) => createHmac("sha256", config.sessionSecret).update(s).digest("base64url");

export function issueToken(phone: string): string {
  const body = Buffer.from(`${phone}.${Date.now() + 90 * DAY}`).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Returns the verified phone for a token, or null. */
export function readToken(token: string | undefined): string | null {
  if (!token) return null;
  const [body, sig] = token.replace(/^Bearer\s+/i, "").split(".");
  if (!body || !sig) return null;
  const good = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  const [phone, exp] = Buffer.from(body, "base64url").toString().split(".");
  return Number(exp) > Date.now() ? phone : null;
}

// Simple per-phone throttle for text codes.
const sent = new Map<string, number[]>();
export function allowSend(phone: string): boolean {
  const now = Date.now();
  const recent = (sent.get(phone) ?? []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 4) return false;
  recent.push(now);
  sent.set(phone, recent);
  return true;
}

// Demo verify has no Twilio lockout, so cap guesses the same way we cap sends.
const verified = new Map<string, number[]>();
export function allowVerify(phone: string): boolean {
  const now = Date.now();
  const recent = (verified.get(phone) ?? []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 8) return false;
  recent.push(now);
  verified.set(phone, recent);
  return true;
}

export function resetAuthThrottles() {
  sent.clear();
  verified.clear();
}
