import { requireNativeView } from "expo";
import type { ComponentType } from "react";
import type { ViewProps } from "react-native";

export type GooglePayButtonViewProps = ViewProps & {
  allowedPaymentMethods: string;
  cornerRadius?: number;
  disabled?: boolean;
  onButtonPress?: () => void;
};

const NativeView: ComponentType<GooglePayButtonViewProps> = requireNativeView("GooglePayButton");

export default function GooglePayButtonView(props: GooglePayButtonViewProps) {
  return <NativeView {...props} />;
}
