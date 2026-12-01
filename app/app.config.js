// Settings that change between test and live builds come from environment
// variables (set in eas.json or EAS secrets), never hard-coded.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    apiUrl: process.env.KIDD_API_URL ?? "http://localhost:8787",
    squareApplicationId: process.env.SQUARE_APPLICATION_ID ?? "",
    squareEnvironment: process.env.SQUARE_ENVIRONMENT ?? "sandbox",
    applePayMerchantId: "merchant.com.kiddcoffee.app",
  },
});
