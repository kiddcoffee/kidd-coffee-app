// Sign-in texts with Twilio configured, Twilio faked.
import { describe, it, expect, vi, beforeAll } from "vitest";
import request from "supertest";

process.env.SQUARE_ACCESS_TOKEN = "t";
process.env.SESSION_SECRET = "s";
process.env.SQUARE_ENVIRONMENT = "sandbox";
process.env.TWILIO_ACCOUNT_SID = "AC_test";
process.env.TWILIO_AUTH_TOKEN = "secret";
process.env.TWILIO_VERIFY_SERVICE_SID = "VA_test";

let twilio = { status: 401, body: { code: 20003, message: "Authenticate" } as any };
vi.stubGlobal("fetch", async (url: string) => {
  if (url.startsWith("https://verify.twilio.com/")) return new Response(JSON.stringify(twilio.body), { status: twilio.status });
  return new Response("{}", { status: 404 });
});

let app: any, mod: any;
beforeAll(async () => { mod = await import("../src/app.js"); app = mod.default; });

describe("sign-in texts", () => {
  it("shows Twilio's real reason on /health, and a kind message to the customer", async () => {
    const r = await request(app).post("/auth/start").send({ phone: "513-555-0101" }).expect(502);
    expect(r.body.message).toMatch(/couldn't send your code/);
    const h = await request(app).get("/health").expect(200);
    expect(h.body.sms.lastError.why).toBe("Twilio 401 code 20003: Authenticate");
    expect(JSON.stringify(h.body)).not.toContain("secret");
    expect(JSON.stringify(h.body)).not.toContain("5550101");
  });

  it("checks the Twilio settings at startup", async () => {
    twilio = { status: 404, body: { code: 20404, message: "The requested resource was not found" } };
    await mod.refreshSmsSetup();
    const h = await request(app).get("/health").expect(200);
    expect(h.body.sms.setup).toMatchObject({ ok: false, detail: "Twilio 404 code 20404: The requested resource was not found" });
  });

  it("clears the error once a text goes through", async () => {
    twilio = { status: 201, body: { status: "pending" } };
    await request(app).post("/auth/start").send({ phone: "513-555-0102" }).expect(200);
    const h = await request(app).get("/health").expect(200);
    expect(h.body.sms.lastError).toBeNull();
  });
});
