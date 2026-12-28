// All settings come from environment variables (see .env.example).
// Secrets never live in the code.

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 8787),
  squareToken: need("SQUARE_ACCESS_TOKEN"),
  squareEnv: (process.env.SQUARE_ENVIRONMENT ?? "sandbox") as "sandbox" | "production",
  // The three cafés the app offers, in the order customers see them.
  // Vine Street, Great American Tower, Columbia Plaza. HQ is left out on purpose.
  locationIds: (process.env.APP_LOCATION_IDS ?? "LHYYEP4EX4CJE,L4H4N3DANYQHH,L1XQ4D855T5BH")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  sessionSecret: need("SESSION_SECRET"),
  // Phone verification (Twilio Verify). Without these the server runs in
  // dev mode and accepts the code 000000, which must never ship.
  twilioSid: process.env.TWILIO_ACCOUNT_SID,
  twilioToken: process.env.TWILIO_AUTH_TOKEN,
  twilioVerifyService: process.env.TWILIO_VERIFY_SERVICE_SID,
  // App Store / Play review sign-in. Both must be set; blank disables the demo account.
  reviewDemoPhone: process.env.REVIEW_DEMO_PHONE,
  reviewDemoCode: process.env.REVIEW_DEMO_CODE,
  // Minutes a fresh ASAP order takes before it is ready.
  // One-time: copy the café menu from the live account into the test account.
  copyFromProductionToken: process.env.COPY_FROM_PRODUCTION_TOKEN,
  asapMinutes: Number(process.env.ASAP_MINUTES ?? 8),
};

// Café names, used to find the cafés in Square's test account.
export const CAFE_NAMES = ["Vine Street", "Great American Tower", "Columbia Plaza"];

export const devAuth = !config.twilioSid || !config.twilioToken || !config.twilioVerifyService;
if (devAuth && config.squareEnv === "production") {
  throw new Error("Phone verification must be configured before using production Square.");
}
