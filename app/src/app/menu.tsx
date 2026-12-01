import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Item, Menu } from "@/lib/api";
import { getMenu } from "@/lib/menuCache";
import { linePrice, useStore } from "@/lib/store";
import { C, F, money } from "@/lib/theme";
import { Back, BigButton, ErrorNote, IconBadge, Label } from "@/lib/ui";

const SHORT: Record<string, string> = {
  "Lattes": "Lattes", "Coffee & Espresso": "Coffee", "Drip Coffee": "Drip", "Frappes": "Frappes",
  "Tea, Smoothies & More": "Tea & More", "Breakfast": "Food", "Bakery & Snacks": "Bakery",
};

function fromPrice(item: Item) {
  const prices = item.variations.map((v) => v.price);
  const min = Math.min(...prices);
  return prices.some((p) => p !== min) ? `from ${money(min)}` : money(min);
}

function blurb(item: Item) {
  if (item.description) return item.description;
  const temps = new Set(item.variations.map((v) => v.temp).filter(Boolean));
  const sizes = [...new Set(item.variations.map((v) => v.size).filter(Boolean))];
  const t = temps.size === 2 ? "Hot or iced" : temps.has("iced") ? "Iced" : temps.has("hot") ? "Hot" : "";
  return [t, sizes.length ? sizes.join(" / ") : ""].filter(Boolean).join(" · ");
}

export default function MenuScreen() {
  const insets = useSafeAreaInsets();
  const { cafe, bag } = useStore();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cafe) { router.replace("/"); return; }
    getMenu(cafe.id).then(setMenu).catch((e) => setError(e.message));
  }, [cafe?.id]);

  const section = menu?.sections[tab];
  const count = bag.reduce((n, l) => n + l.quantity, 0);
  const total = useMemo(() => bag.reduce((s, l) => s + linePrice(l), 0), [bag]);

  return (
    <View style={{ flex: 1, backgroundColor: C.cream }}>
      <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 8, paddingHorizontal: 18, gap: 12, borderBottomWidth: 3, borderBottomColor: C.gold }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Back onPress={() => router.back()} />
          <View style={{ flex: 1 }}>
            <Label style={{ color: C.gold, fontSize: 10 }}>Pickup at</Label>
            <Text style={{ fontFamily: F.display, fontSize: 22, color: C.cream }}>{cafe?.name}</Text>
          </View>
          {cafe?.takingOrders ? (
            <Text style={{ fontFamily: F.semibold, fontSize: 11, color: C.cream, backgroundColor: C.pine, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 10, overflow: "hidden" }}>Ready in ~8 min</Text>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
          {menu?.sections.map((s, i) => (
            <Pressable key={s.name} accessibilityRole="tab" accessibilityState={{ selected: i === tab }} onPress={() => setTab(i)}
              style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: C.gold, backgroundColor: i === tab ? C.gold : "transparent", justifyContent: "center" }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: i === tab ? C.navy : C.cream }}>{SHORT[s.name] ?? s.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {!menu && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={C.navy} /> : null}
      <View style={{ padding: 18 }}><ErrorNote message={error} /></View>

      {section ? (
        <FlatList
          data={section.items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 120, gap: 10 }}
          ListHeaderComponent={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <Text style={{ fontFamily: F.display, fontSize: 24, color: C.navy }}>{section.name}</Text>
              <View style={{ height: 1, flex: 1, backgroundColor: C.gold }} />
            </View>
          }
          renderItem={({ item }) => {
            const soldOut = item.variations.every((v) => v.soldOut);
            return (
              <Pressable accessibilityRole="button" disabled={soldOut} onPress={() => router.push(`/item/${item.id}`)}
                style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff", borderRadius: 14, padding: 12, minHeight: 64, opacity: soldOut ? 0.5 : 1 }}>
                <IconBadge kind={item.icon} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{item.name}</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }} numberOfLines={2}>{soldOut ? "Sold out for now" : blurb(item)}</Text>
                </View>
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.navy }}>{fromPrice(item)}</Text>
              </Pressable>
            );
          }}
        />
      ) : null}

      {count ? (
        <View style={{ position: "absolute", left: 18, right: 18, bottom: insets.bottom + 16 }}>
          <BigButton title={`View bag · ${count} item${count === 1 ? "" : "s"}`} right={money(total)} onPress={() => router.push("/bag")} />
        </View>
      ) : null}
    </View>
  );
}
