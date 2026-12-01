// Turns on the Google Pay API in the Android manifest, which Square's
// In-App Payments SDK needs for Google Pay.
const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

module.exports = function withGooglePay(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, "com.google.android.gms.wallet.api.enabled", "true");
    return cfg;
  });
};
