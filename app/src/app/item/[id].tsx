import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Item, OptionGroup } from "@/lib/api";
import { findItem, getMenu } from "@/lib/menuCache";
import { useStore } from "@/lib/store";
import { C, F, money } from "@/lib/theme";
import { Back, BigButton, ErrorNote, IconBadge, Label, Pill } from "@/lib/ui";

// Friendlier names for Square's option lists.
const GROUP_LABEL: Record<string, string> = {
  "Kidd Signature Flavors": "Signature flavor", "Single Flavors": "Add a flavor", "Sugar Free Flavors": "Sugar-free flavor",
  "Winter Seasonal Flavors": "Seasonal flavor", "Spring Seasonal Flavors": "Seasonal flavor", "Dairy Options": "Milk",
  "Splash Dairy": "Splash of milk", "Extra Espresso": "Extra espresso", "Toppers": "Toppings", "Sweetness": "Sweetness",
  "Caffeine": "Caffeine", "Drink Temperature": "Temperature", "Ice": "Ice", "Medium Roast": "Medium roast origin",
  "Flavored Roast": "Flavored roast", "Drip Option": "Roast", "Teas": "Tea", "Tea Options": "Tea extras",
};
const ORDER = ["Kidd Signature Flavors", "Winter Seasonal Flavors", "Spring Seasonal Flavors", "Drip Option", "Medium Roast", "Flavored Roast", "Teas",
  "Single Flavors", "Sugar Free Flavors", "Dairy Options", "Extra Espresso", "Toppers", "Sweetness", "Caffeine", "Ice", "Drink Temperature"];
const rank = (g: OptionGroup) => { const i = ORDER.indexOf(g.name); return i < 0 ? 99 : i; };
const PREVIEW = 8;

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { cafe, addToBag, name } = useStore();
  const [item, setItem] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [temp, setTemp] = useState<"hot" | "iced" | null>(null);
  const [variationId, setVariationId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [qty, setQty] = useState(1);
  const [forName, setForName] = useState(name);

  useEffect(() => {
    if (!cafe) return;
    getMenu(cafe.id).then((m) => {
      const it = findItem(m, id!);
      if (!it) { setError("This item isn't on the menu right now."); return; }
      setItem(it);
      const first = it.variations.find((v) => !v.soldOut) ?? it.variations[0];
      setTemp(first.temp);
      setVariationId(first.id);
    }).catch((e) => setError(e.message));
  }, [id, cafe?.id]);

  const temps = useMemo(() => [...new Set(item?.variations.map((v) => v.temp).filter(Boolean) as ("hot" | "iced")[])], [item]);
  const sizes = useMemo(() => item?.variations.filter((v) => v.temp === temp) ?? [], [item, temp]);
  const variation = item?.variations.find((v) => v.id === variationId);
  const groups = useMemo(() => [...(item?.optionGroups ?? [])].sort((a, b) => rank(a) - rank(b)), [item]);

  const options = groups.flatMap((g) => g.options.filter((o) => (picked[g.id] ?? []).includes(o.id)));
  const unit = (variation?.price ?? 0) + options.reduce((s, o) => s + o.price, 0);
  const missing = groups.find((g) => (picked[g.id] ?? []).length < g.min);

  const toggle = (g: OptionGroup, optionId: string) => setPicked((p) => {
    const cur = p[g.id] ?? [];
    if (cur.includes(optionId)) return { ...p, [g.id]: cur.filter((x) => x !== optionId) };
    if (!g.multiple || g.max === 1) return { ...p, [g.id]: [optionId] };
    if (g.max != null && cur.length >= g.max) return p;
    return { ...p, [g.id]: [...cur, optionId] };
  });

  const add = () => {
    if (!item || !variation) return;
    addToBag({ itemId: item.id, itemName: item.name, variation, options, quantity: qty, forName: forName.trim() || undefined });
    router.back();
  };

  if (!item) {
    return (
      <View style={{ flex: 1, backgroundColor: C.cream, paddingTop: insets.top + 40, padding: 24 }}>
        {error ? <ErrorNote message={error} /> : <ActivityIndicator color={C.navy} />}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.cream }}>
      <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 18, borderBottomWidth: 3, borderBottomColor: C.gold, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Back onPress={() => router.back()} />
        <IconBadge kind={item.icon} size={58} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.cream }}>{item.name}</Text>
          {item.description ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.gold }} numberOfLines={2}>{item.description}</Text> : null}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 130, gap: 18 }}>
        {temps.length > 1 ? (
          <View style={{ flexDirection: "row", backgroundColor: "#fff", borderRadius: 12, padding: 4, gap: 4 }}>
            {temps.map((t) => (
              <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: t === temp }}
                onPress={() => { setTemp(t); const v = item.variations.find((x) => x.temp === t && !x.soldOut); if (v) setVariationId(v.id); }}
                style={{ flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: t === temp ? C.pine : "transparent" }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14, letterSpacing: 1, color: t === temp ? C.cream : C.ink }}>{t === "hot" ? "Hot" : "Iced"}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {(temp ? sizes : item.variations).length > 1 ? (
          <View style={{ gap: 8 }}>
            <Label>{temp ? "Size" : "Choose"}</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(temp ? sizes : item.variations).map((v) => (
                <Pill key={v.id} label={v.size ?? v.name} sub={v.soldOut ? "Sold out" : money(v.price)} on={v.id === variationId}
                  onPress={() => !v.soldOut && setVariationId(v.id)} style={{ flexGrow: 1, minWidth: 90, minHeight: 56 }} />
              ))}
            </View>
          </View>
        ) : null}

        {groups.map((g) => {
          const chosen = picked[g.id] ?? [];
          const open = expanded[g.id] || g.options.length <= PREVIEW + 2;
          const shown = open ? g.options : g.options.filter((o, i) => i < PREVIEW || chosen.includes(o.id));
          return (
            <View key={g.id} style={{ gap: 8 }}>
              <Label>{GROUP_LABEL[g.name] ?? g.name}{g.min ? " · required" : ""}</Label>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {shown.map((o) => (
                  <Pill key={o.id} label={o.name} sub={o.price ? `+${money(o.price)}` : undefined} on={chosen.includes(o.id)}
                    onPress={() => toggle(g, o.id)} style={{ borderRadius: 19, minHeight: 40 }} />
                ))}
                {!open ? (
                  <Pressable accessibilityRole="button" onPress={() => setExpanded((e) => ({ ...e, [g.id]: true }))}
                    style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1.5, borderStyle: "dashed", borderColor: C.goldDark, justifyContent: "center" }}>
                    <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.goldDark }}>See all {g.options.length}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}

        <View style={{ gap: 8 }}>
          <Label>Name for the cup</Label>
          <TextInput value={forName} onChangeText={setForName} placeholder="Who's it for?" placeholderTextColor="#8A8F99" maxLength={40}
            accessibilityLabel="Name for the cup"
            style={{ backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontFamily: F.medium, fontSize: 15, color: C.ink }} />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18 }}>
          <Pill label="–" on={false} onPress={() => setQty((q) => Math.max(1, q - 1))} style={{ width: 48 }} />
          <Text accessibilityLabel={`Quantity ${qty}`} style={{ fontFamily: F.bold, fontSize: 18, color: C.navy, minWidth: 24, textAlign: "center" }}>{qty}</Text>
          <Pill label="+" on={false} onPress={() => setQty((q) => Math.min(20, q + 1))} style={{ width: 48 }} />
        </View>
      </ScrollView>

      <View style={{ position: "absolute", left: 18, right: 18, bottom: insets.bottom + 16, gap: 6 }}>
        {missing ? <ErrorNote message={`Pick a ${(GROUP_LABEL[missing.name] ?? missing.name).toLowerCase()} first`} /> : null}
        <BigButton title="Add to bag" right={money(unit * qty)} onPress={add} disabled={!variation || variation.soldOut || !!missing} />
      </View>
    </View>
  );
}
