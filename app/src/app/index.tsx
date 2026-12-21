import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Cafe, type Rewards, type Usual } from "@/lib/api";
import { savedCafeId, useStore } from "@/lib/store";
import { C, F } from "@/lib/theme";
import { BigButton, ErrorNote, GoldRule, Label } from "@/lib/ui";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { cafe, setCafe, token, name, lastOrderId } = useStore();
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const [usual, setUsual] = useState<Usual | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const list = await api.cafes();
      setCafes(list);
      if (!cafe) {
        const saved = await savedCafeId();
        const pick = list.find((c) => c.id === saved) ?? list.find((c) => c.takingOrders) ?? list[0];
        if (pick) setCafe(pick);
      } else {
        const fresh = list.find((c) => c.id === cafe.id);
        if (fresh) setCafe(fresh);
      }
    } catch (e: any) { setError(e.message); }
    if (token) {
      api.rewards(token).then(setRewards).catch(() => setRewards(null));
      api.usual(token).then(setUsual).catch(() => setUsual(null));
    } else { setRewards(null); setUsual(null); }
    setLoading(false);
  }, [cafe?.id, token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const next = rewards?.next;
  const progress = next ? Math.min(1, rewards!.balance / next.points) : 0;
  const usualLine = usual?.lines?.[0];
  const usualHere = usual && cafe && usual.locationId === cafe.id;

  return (
    <View style={{ flex: 1, backgroundColor: C.cream }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 16, paddingHorizontal: 22, paddingBottom: 24, gap: 18, borderBottomWidth: 3, borderBottomColor: C.gold }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Image source={require("../../assets/kidd-logo.png")} accessibilityLabel="Kidd Coffee" style={{ width: 52, height: 52, borderRadius: 26 }} />
            <View style={{ flex: 1 }}>
              <Label style={{ color: C.gold, letterSpacing: 3 }}>{greeting()}{name ? `, ${name}` : ""}</Label>
              <Text style={{ fontFamily: F.display, fontSize: 26, color: C.cream }}>What are we sipping?</Text>
            </View>
            {token ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Your account" onPress={() => router.push("/signin")} hitSlop={8}
                style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.gold }}>Account</Text>
              </Pressable>
            ) : null}
          </View>

          {token && rewards?.unavailable ? null : token && rewards ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.pine, borderWidth: 1, borderColor: C.gold, borderRadius: 14, padding: 14, gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Label style={{ color: C.gold }}>Rewards</Label>
                <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.cream }}>
                  {rewards.available.length
                    ? `You've earned a ${rewards.available[0].name.toLowerCase()}!`
                    : next ? `${rewards.balance} of ${next.points} · ${next.pointsToGo} more to a ${next.name.toLowerCase()}` : `${rewards.balance} points`}
                </Text>
              </View>
              <View style={{ width: 80, height: 8, borderRadius: 4, backgroundColor: "rgba(245,238,223,.2)", overflow: "hidden" }}>
                <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: C.gold }} />
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => router.push("/signin")}
              style={{ backgroundColor: C.pine, borderWidth: 1, borderColor: C.gold, borderRadius: 14, padding: 14, minHeight: 44 }}>
              <Label style={{ color: C.gold }}>Rewards</Label>
              <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.cream, marginTop: 2 }}>Sign in with your phone to earn your free drinks</Text>
            </Pressable>
          )}
        </View>

        {lastOrderId ? (
          <Pressable onPress={() => router.push(`/order/${lastOrderId}`)} accessibilityRole="button"
            style={{ margin: 22, marginBottom: 0, backgroundColor: C.gold, borderRadius: 12, padding: 14, minHeight: 44 }}>
            <Text style={{ fontFamily: F.bold, color: C.navy, fontSize: 14 }}>Check on your order →</Text>
          </Pressable>
        ) : null}

        <View style={{ paddingHorizontal: 22, paddingTop: 20, gap: 12 }}>
          <GoldRule label="Pick up at" />
          <ErrorNote message={error} />
          {cafes.map((c) => {
            const on = c.id === cafe?.id;
            return (
              <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setCafe(c)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 14, backgroundColor: "#fff", borderWidth: 2, borderColor: on ? C.gold : "transparent" }}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontFamily: F.display, fontSize: 20, color: C.navy }}>{c.name}</Text>
                  {c.where ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{c.where}</Text> : null}
                  <Text style={{ fontFamily: F.semibold, fontSize: 12, color: c.takingOrders ? C.pine : C.error }}>
                    {c.takingOrders ? c.hoursToday : c.openNow ? "Closing soon · schedule for tomorrow" : `Closed now · ${c.hoursToday}`}
                  </Text>
                </View>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? C.pine : "#B9B2A3", alignItems: "center", justifyContent: "center" }}>
                  {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.pine }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        {/* Garfield opens later. Shown so customers know it's coming; it can't be picked or ordered from. */}
          <View accessible accessibilityLabel="Garfield, coming soon"
            style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 14, backgroundColor: "#fff", borderWidth: 2, borderColor: "transparent", opacity: 0.6 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontFamily: F.display, fontSize: 20, color: C.navy }}>Garfield</Text>Text>
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.muted }}>Coming soon</Text>Text>
            </View>View>
          </View>View>

        {usualHere && usualLine ? (
          <View style={{ paddingHorizontal: 22, paddingTop: 18, gap: 10 }}>
            <Label>Your usual</Label>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/bag", params: { reorder: "1" } })}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 14, padding: 14 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>{usualLine.name}{usualLine.variationName && usualLine.variationName !== "Regular" ? ` · ${usualLine.variationName}` : ""}</Text>
                {usualLine.optionNames.length ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{usualLine.optionNames.join(", ")}</Text> : null}
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.navy, letterSpacing: 1 }}>ORDER AGAIN</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <View style={{ position: "absolute", left: 22, right: 22, bottom: insets.bottom + 16 }}>
        <BigButton title={cafe ? `Start an order at ${cafe.name}` : "Pick a café"} disabled={!cafe} onPress={() => router.push("/menu")} />
      </View>
    </View>
  );
}
