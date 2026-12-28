import { ActivityIndicator, View } from "react-native";
import NativeGooglePayButton from "../../modules/google-pay-button";

// Matches Square In-App Payments SDK 1.7.0 GooglePay.CARD_NETWORKS, minus OTHER
// (Google Pay's JSON API has no OTHER network). Auth methods are the standard
// pair Square's Google Pay sheet accepts.
const SQUARE_ALLOWED_PAYMENT_METHODS = JSON.stringify([
  {
    type: "CARD",
    parameters: {
      allowedAuthMethods: ["PAN_ONLY", "CRYPTOGRAM_3DS"],
      allowedCardNetworks: ["AMEX", "DISCOVER", "JCB", "MASTERCARD", "VISA"],
    },
  },
]);

export function GooglePayButton({ onPress, disabled, busy }: {
  onPress: () => void; disabled?: boolean; busy?: boolean;
}) {
  const blocked = !!disabled || !!busy;
  return (
    <View
      accessibilityRole="button"
      accessibilityLabel="Pay with Google Pay"
      accessibilityState={{ disabled: blocked, busy: !!busy }}
      style={{ height: 56, opacity: disabled ? 0.45 : 1 }}
      pointerEvents={blocked ? "none" : "auto"}
    >
      <NativeGooglePayButton
        allowedPaymentMethods={SQUARE_ALLOWED_PAYMENT_METHODS}
        cornerRadius={14}
        disabled={blocked}
        onButtonPress={blocked ? undefined : onPress}
        style={{ width: "100%", height: 56 }}
      />
      {busy ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
    </View>
  );
}
