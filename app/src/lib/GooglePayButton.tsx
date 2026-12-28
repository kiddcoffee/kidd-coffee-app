// iOS and web keep the existing checkout buttons. The native Google Pay
// PayButton is Android-only and lives in GooglePayButton.android.tsx.
export function GooglePayButton(_props: {
  onPress: () => void; disabled?: boolean; busy?: boolean;
}) {
  return null;
}
