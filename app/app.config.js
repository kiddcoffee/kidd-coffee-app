const fs = require("fs");
const path = require("path");
// Firebase config for Android notifications. Expo's docs say google-services.json
// holds only public identifiers and can be committed: put it at app/google-services.json.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON
  ?? (fs.existsSync(path.join(__dirname, "google-services.json")) ? "./google-services.json" : undefined);

// Settings that change between test and live builds come from environment
// variables (set in eas.json or EAS secrets), never hard-coded.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  extra: {
    ...config.extra,
    apiUrl: process.env.KIDD_API_URL ?? "http://localhost:8787",
    squareApplicationId: process.env.SQUARE_APPLICATION_ID ?? "",
    squareEnvironment: process.env.SQUARE_ENVIRONMENT ?? "sandbox",
    applePayMerchantId: "merchant.com.kiddcoffee.app",
  },
});
