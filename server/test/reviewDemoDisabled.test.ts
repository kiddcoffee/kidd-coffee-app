// With REVIEW_DEMO_* unset, the would-be demo number is a normal customer phone.
import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";

process.env.SQUARE_ACCESS_TOKEN = "t";
process.env.SESSION_SECRET = "s";
process.env.SQUARE_ENVIRONMENT = "sandbox";
process.env.TWILIO_ACCOUNT_SID = "AC_test";
process.env.TWILIO_AUTH_TOKEN = "secret";
process.env.TWILIO_VERIFY_SERVICE_SID = "VA_test";
delete process.env.REVIEW_DEMO_PHONE;
delete process.env.REVIEW_DEMO_CODE;

const twilioCalls: string[] = [];
vi.stubGlobal("fetch", async (url: string, init: any) => {
  if (String(url).startsWith("https://verify.twilio.com/")) {
    twilioCalls.push(String(url));
    if (String(url).endsWith("/Verifications")) return new Response(JSON.stringify({ status: "pending" }), { status: 201 });
    if (String(url).endsWith("/VerificationCheck")) return new Response(JSON.stringify({ status: "approved" }), { status: 200 });
    return new Response("{}", { status: 404 });
  }
  return new Response("{}", { status: 404 });
});

let app: any;
beforeAll(async () => { app = (await import("../src/app.js")).default; });

describe("review demo disabled", () => {
  it("sends a Twilio code when the demo env vars are unset", async () => {
    await request(app).post("/auth/start").send({ phone: "5135550199" }).expect(200);
    expect(twilioCalls.some((u) => u.endsWith("/Verifications"))).toBe(true);
    const v = await request(app).post("/auth/verify").send({ phone: "5135550199", code: "246810" }).expect(200);
    expect(v.body.token).toBeTruthy();
    expect(twilioCalls.some((u) => u.endsWith("/VerificationCheck"))).toBe(true);
  });
});
