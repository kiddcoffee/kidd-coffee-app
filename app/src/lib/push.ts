import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

// "Your order's ready" notifications. The app asks once, at checkout; if the
// customer says yes, the order carries this phone's push token and the server
// sends the notification when the crew marks the order Ready.

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let channelReady = false;
async function ensureChannel() {
  if (Platform.OS !== "android" || channelReady) return;
  await Notifications.setNotificationChannelAsync("orders", {
    name: "Order ready",
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
  });
  channelReady = true;
}

/** Returns this phone's push token, asking permission the first time. Never throws. */
export async function getPushToken(): Promise<string | undefined> {
  try {
    if (Platform.OS === "web") return undefined;
    await ensureChannel();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return undefined;
    const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return data;
  } catch {
    return undefined; // no notifications is fine; the order still goes through
  }
}

/** Order id from a tapped notification, if any. */
export function orderIdFrom(response: Notifications.NotificationResponse | null): string | undefined {
  const id = response?.notification.request.content.data?.orderId;
  return typeof id === "string" ? id : undefined;
}
