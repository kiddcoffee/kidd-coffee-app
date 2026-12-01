import { Platform } from "react-native";
import Constants from "expo-constants";
import {
  SQIPCore, SQIPCardEntry, SQIPApplePay, SQIPGooglePay,
  GooglePayEnvironment, GooglePayPriceStatus, ApplePayNonceSuccessState,
  type CardDetails,
} from "react-native-square-in-app-payments";

// Square In-App Payments: card entry, Apple Pay and Google Pay all hand back a
// one-time token ("nonce"). The app never sees or stores card numbers; the
// server turns the nonce into a payment on the café's Square account.

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;
let initializedFor: string | null = null;

export async function initPayments(locationId: string) {
  if (initializedFor === locationId) return;
  SQIPCore.setSquareApplicationId(extra.squareApplicationId);
  if (Platform.OS === "ios") SQIPApplePay.initializeApplePay(extra.applePayMerchantId);
  if (Platform.OS === "android") {
    SQIPGooglePay.initializeGooglePay(
      locationId,
      extra.squareEnvironment === "production" ? GooglePayEnvironment.EnvironmentProduction : GooglePayEnvironment.EnvironmentTest,
    );
  }
  initializedFor = locationId;
}

export async function walletAvailable(): Promise<"apple" | "google" | null> {
  try {
    if (Platform.OS === "ios" && (await SQIPApplePay.canUseApplePay())) return "apple";
    if (Platform.OS === "android" && (await SQIPGooglePay.canUseGooglePay())) return "google";
  } catch {}
  return null;
}

type Charge = (nonce: string) => Promise<{ ok: true } | { ok: false; message: string }>;
const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Card entry sheet. Resolves true when paid, false if the customer backs out. */
export function payWithCard(charge: Charge): Promise<boolean> {
  return new Promise((resolve) => {
    let paid = false;
    SQIPCardEntry.startCardEntryFlow(
      true,
      async (card: CardDetails) => {
        const r = await charge(card.nonce!);
        if (r.ok) { paid = true; return { success: true, onCardEntryComplete: () => resolve(true) }; }
        return { success: false, errorMessage: r.message };
      },
      () => { if (!paid) resolve(false); },
    );
  });
}

export function payWithApplePay(totalCents: number, charge: Charge): Promise<boolean> {
  return new Promise((resolve) => {
    let paid = false;
    SQIPApplePay.requestApplePayNonce(
      { price: dollars(totalCents), summaryLabel: "Kidd Coffee", countryCode: "US", currencyCode: "USD" },
      async (card: CardDetails) => {
        const r = await charge(card.nonce!);
        if (r.ok) { paid = true; return { state: ApplePayNonceSuccessState.Succeeded }; }
        return { state: ApplePayNonceSuccessState.Failure, errorMessage: r.message };
      },
      () => resolve(false),
      () => resolve(paid),
    ).catch(() => resolve(false));
  });
}

export function payWithGooglePay(totalCents: number, charge: Charge): Promise<{ paid: boolean; message?: string }> {
  return new Promise((resolve) => {
    SQIPGooglePay.requestGooglePayNonce(
      { price: dollars(totalCents), currencyCode: "USD", priceStatus: GooglePayPriceStatus.TotalPriceStatusFinal },
      async (card: CardDetails) => {
        const r = await charge(card.nonce!);
        resolve(r.ok ? { paid: true } : { paid: false, message: r.message });
      },
      () => resolve({ paid: false, message: "Google Pay didn't go through. Try a card instead?" }),
      () => resolve({ paid: false }),
    ).catch(() => resolve({ paid: false }));
  });
}
