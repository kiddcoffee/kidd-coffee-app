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

const twilioAuth = () => "Basic " + Buffer.from(`${config.twilioSid}:${config.twilioToken}`).toString("base64");
const verifyUrl = (p: string) => `https://verify.twilio.com/v2/Services/${config.twilioVerifyService}/${p}`;

export async function sendCode(phone: string): Promise<void> {
  if (devAuth) { console.warn(`[dev auth] code for ${phone} is 000000`); return; }
  const r = await fetch(verifyUrl("Verifications"), {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: phone, Channel: "sms" }),
  });
  if (!r.ok) throw new Error("Could not send the text code");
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
