import { useEffect, useRef, useState } from "react";
import { Image, Text, View, ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Status } from "@/lib/api";
import { useStore } from "@/lib/store";
import { C, F } from "@/lib/theme";
import { BigButton, Label } from "@/lib/ui";

const STEPS: { key: Status; title: string; sub: string }[] = [
  { key: "received", title: "Order received", sub: "Sent straight to the crew" },
  { key: "making", title: "Making it now", sub: "Your barista is on it" },
  { key: "ready", title: "Ready for pickup", sub: "Grab it from the pickup spot" },
];

export default function OrderStatus() {
  const { id, earned } = useLocalSearchParams<{ id: string; earned?: string }>();
  const insets = useSafeAreaInsets();
  const { name, cafe, token, setLastOrderId } = useStore();
  const [status, setStatus] = useState<Status>("received");
  const [items, setItems] = useState<{ name: string; variation: string; quantity: number; options: string[] }[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const poll = () => api.order(id!).then((o) => {
      setStatus(o.status);
      setItems(o.items);
      if (o.status === "picked_up" || o.status === "canceled") {
        setLastOrderId(null);
        if (timer.current) clearInterval(timer.current);
      }
    }).catch(() => {});
    poll();
    timer.current = setInterval(poll, 10000); // the crew marks it ready on the register
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [id]);

  const at = status === "picked_up" ? 2 : Math.max(0, STEPS.findIndex((s) => s.key === status));
  const first = items[0]?.name;
  const who = name ? `, ${name}` : "";
  const copy: Record<Status, [string, string]> = {
    received: [`Got it${who}!`, `Your order just landed at ${cafe?.name ?? "the café"}. We'll get it going in a sec.`],
    making: [`We're on it${who}.`, first ? `Your ${first} is being made right now.` : "Your order is being made right now."],
    ready: [`It's ready${who}!`, "Come grab it while it's perfect. Thanks for ordering with us."],
    picked_up: ["Enjoy!", "Thanks for stopping by. See you next time."],
    canceled: ["This order was canceled", "If that's a surprise, please let the crew know and we'll make it right."],
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.navy }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 40, paddingHorizontal: 22, paddingBottom: 140, gap: 22 }}>
        <View style={{ alignItems: "center", gap: 12 }}>
          <Image source={require("../../../assets/kidd-logo.png")} accessibilityLabel="The Kidd Coffee Co." style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: "#fff" }} />
          <Label style={{ color: C.gold, letterSpacing: 3 }}>{cafe?.name ?? "Kidd Coffee"}</Label>
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 34, color: C.cream, textAlign: "center" }}>{copy[status][0]}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 21, color: "#E6DCC6", textAlign: "center", maxWidth: 300 }}>{copy[status][1]}</Text>
        </View>

        {status !== "canceled" ? (
          <View style={{ backgroundColor: C.cream, borderRadius: 16, padding: 18 }}>
            {STEPS.map((s, i) => {
              const done = i <= at;
              return (
                <View key={s.key} style={{ flexDirection: "row", gap: 14 }} accessible accessibilityLabel={`${s.title}${done ? ", done" : ""}`}>
                  <View style={{ alignItems: "center" }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: done ? C.pine : "#B9B2A3", backgroundColor: done ? C.pine : "#fff" }} />
                    {i < STEPS.length - 1 ? <View style={{ width: 2, height: 30, backgroundColor: i < at ? C.pine : C.border }} /> : null}
                  </View>
                  <View style={{ gap: 2, paddingBottom: 8 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 15, color: done ? C.navy : "#8A8F99" }}>{s.title}</Text>
                    <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{s.sub}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {items.length ? (
          <View style={{ borderWidth: 1, borderColor: C.gold, borderRadius: 14, padding: 14, gap: 6 }}>
            {items.map((it, i) => (
              <Text key={i} style={{ fontFamily: F.medium, fontSize: 13, color: C.cream }}>
                {it.quantity > 1 ? `${it.quantity} × ` : ""}{it.name}{it.variation && it.variation !== "Regular" ? ` · ${it.variation}` : ""}{it.options.length ? ` (${it.options.join(", ")})` : ""}
              </Text>
            ))}
          </View>
        ) : null}

        {token && earned === "1" ? <Text style={{ textAlign: "center", fontFamily: F.semibold, fontSize: 12, color: C.gold }}>+1 point toward your free drink</Text> : null}
      </ScrollView>

      <View style={{ position: "absolute", left: 22, right: 22, bottom: insets.bottom + 16 }}>
        <BigButton variant="gold" title="Back to home" onPress={() => router.replace("/")} />
      </View>
    </View>
  );
}
