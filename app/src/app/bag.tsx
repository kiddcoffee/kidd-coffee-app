import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, Platform } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Crypto from "expo-crypto";
import { api, type Quote, type Rewards } from "@/lib/api";
import { getMenu, linesFromOrder } from "@/lib/menuCache";
import { pickupSlots, type Slot } from "@/lib/slots";
import { getPushToken } from "@/lib/push";
import { initPayments, payWithApplePay, payWithCard, payWithGooglePay, walletAvailable } from "@/lib/payments";
import { linePrice, useStore } from "@/lib/store";
import { C, F, money } from "@/lib/theme";
import { Back, BigButton, ErrorNote, Label, Pill } from "@/lib/ui";
import { GooglePayButton } from "@/lib/GooglePayButton";

const TIPS = [0, 15, 20, 25];

export default function Bag() {
  const insets = useSafeAreaInsets();
  const { reorder } = useLocalSearchParams<{ reorder?: string }>();
  const s = useStore();
  const { cafe, bag, token } = s;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const [useReward, setUseReward] = useState(false);
  const [asap, setAsap] = useState(true);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [tipPct, setTipPct] = useState(15);
  const [name, setName] = useState(s.name);
  const [wallet, setWallet] = useState<"apple" | "google" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // "Order again" from Home fills the bag from the customer's last order.
  useEffect(() => {
    if (reorder !== "1" || !cafe || !token || bag.length) return;
    Promise.all([api.usual(token), getMenu(cafe.id)]).then(([usual, menu]) => {
      if (!usual) return;
      const lines = linesFromOrder(menu, usual.lines);
      if (!lines.length) setError("Your usual isn't on today's menu here. Pick something new?");
      lines.forEach(s.addToBag);
    }).catch((e) => setError(e.message));
  }, [reorder, cafe?.id, token]);

  useEffect(() => { if (cafe) { initPayments(cafe.id).then(walletAvailable).then(setWallet).catch(() => setWallet(null)); } }, [cafe?.id]);
  useEffect(() => { if (token) api.rewards(token).then(setRewards).catch(() => setRewards(null)); }, [token]);

  const reward = useReward ? rewards?.available[0] : undefined;
  const lines = useMemo(() => bag.map((l) => ({ variationId: l.variation.id, quantity: l.quantity, optionIds: l.options.map((o) => o.id), forName: l.forName })), [bag]);

  useEffect(() => {
    if (!cafe || !lines.length) { setQuote(null); return; }
    setQuote(null);
    api.quote(cafe.id, lines, reward?.id).then(setQuote).catch((e) => setError(e.message));
  }, [cafe?.id, lines, reward?.id]);

  const slots = useMemo(() => (cafe ? pickupSlots(cafe) : []), [cafe]);
  const canAsap = !!cafe?.takingOrders;
  useEffect(() => { if (!canAsap) { setAsap(false); setSlot((x) => x ?? slots[0] ?? null); } }, [canAsap, slots]);

  const tipCents = quote ? Math.round((quote.subtotal - quote.discount) * tipPct / 100) : 0;
  const grand = quote ? quote.total + tipCents : 0;

  let earned = false;
  let pushToken: string | undefined;
  async function charge(nonce: string) {
    try {
      const r = await api.placeOrder({
        locationId: cafe!.id,
        lines,
        pickup: asap ? { asap: true } : { at: slot!.at.toISOString() },
        name: name.trim(),
        tipCents,
        rewardTierId: reward?.id,
        sourceId: nonce,
        idempotencyKey: Crypto.randomUUID(),
        pushToken,
      }, token);
      s.setName(name.trim());
      s.setLastOrderId(r.orderId);
      earned = !!r.pointEarned;
      return { ok: true as const, orderId: r.orderId };
    } catch (e: any) {
      return { ok: false as const, message: e.message as string };
    }
  }

  async function checkout(method: "card" | "wallet") {
    setError(null);
    if (!name.trim()) { setError("Add a name so the crew knows whose order it is."); return; }
    if (!asap && !slot) { setError("Pick a pickup time."); return; }
    if (!quote) return;
    setBusy(true);
    pushToken = await getPushToken(); // asks once: "Kidd Coffee would like to send you notifications"
    let orderId: string | null = null;
    const run = async (nonce: string) => { const r = await charge(nonce); if (r.ok) orderId = r.orderId; return r; };
    try {
      if (method === "card") await payWithCard(run);
      else if (wallet === "apple") await payWithApplePay(grand, run);
      else if (wallet === "google") { const r = await payWithGooglePay(grand, run); if (!r.paid && r.message) setError(r.message); }
    } finally { setBusy(false); }
    if (orderId) { s.clearBag(); router.replace({ pathname: "/order/[id]", params: { id: orderId, earned: earned ? "1" : "0" } }); }
  }

  if (!bag.length) {
    return (
      <View style={{ flex: 1, backgroundColor: C.cream, paddingTop: insets.top + 8, paddingHorizontal: 18 }}>
        <Back onPress={() => router.back()} />
        <Text style={{ fontFamily: F.display, fontSize: 26, color: C.navy, marginTop: 20 }}>Your bag is empty</Text>
        <Text style={{ fontFamily: F.body, fontSize: 14, color: C.muted, marginTop: 6 }}>Let's fix that. The menu's right this way.</Text>
        <ErrorNote message={error} />
        <BigButton title="See the menu" onPress={() => router.replace("/menu")} style={{ marginTop: 24 }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.cream }}>
      <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 3, borderBottomColor: C.gold, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Back onPress={() => router.back()} />
        <Text style={{ fontFamily: F.display, fontSize: 24, color: C.cream }}>Your bag</Text>
        <Text style={{ marginLeft: "auto", fontFamily: F.semibold, fontSize: 12, color: C.gold }}>{cafe?.name}</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: "#fff", borderRadius: 14 }}>
          {bag.map((l, i) => (
            <View key={l.key} style={{ flexDirection: "row", gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink }}>
                  {l.quantity > 1 ? `${l.quantity} × ` : ""}{l.itemName}{l.variation.temp ? ` · ${l.variation.temp === "hot" ? "Hot" : "Iced"} ${l.variation.size}` : l.variation.name !== "Regular" ? ` · ${l.variation.name}` : ""}
                </Text>
                {l.options.length ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{l.options.map((o) => o.name).join(" · ")}</Text> : null}
                {l.forName ? <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.goldDark }}>For: {l.forName}</Text> : null}
                <Pressable accessibilityRole="button" onPress={() => s.removeFromBag(l.key)} hitSlop={10}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.error, marginTop: 4 }}>Remove</Text>
                </Pressable>
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink }}>{money(linePrice(l))}</Text>
            </View>
          ))}
        </View>

        <View style={{ gap: 8 }}>
          <Label>Name for the order</Label>
          <TextInput value={name} onChangeText={setName} placeholder="First name" placeholderTextColor="#8A8F99" maxLength={40} accessibilityLabel="Name for the order"
            style={{ backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontFamily: F.medium, fontSize: 15, color: C.ink }} />
        </View>

        <View style={{ gap: 8 }}>
          <Label>Pickup time</Label>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pill label="ASAP" sub={canAsap ? "Ready in ~8 min" : "Not taking orders now"} on={asap} onPress={() => canAsap && setAsap(true)} style={{ flex: 1, minHeight: 56 }} />
            <Pill label="Schedule" sub={slot && !asap ? `${slot.dayLabel} ${slot.label}` : "Pick a time"} on={!asap} onPress={() => { setAsap(false); setSlot((x) => x ?? slots[0] ?? null); }} style={{ flex: 1, minHeight: 56 }} />
          </View>
          {!asap ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {slots.map((x) => (
                <Pill key={x.at.toISOString()} label={x.label} sub={x.dayLabel} on={slot?.at.getTime() === x.at.getTime()} onPress={() => setSlot(x)} style={{ minWidth: 84 }} />
              ))}
            </ScrollView>
          ) : null}
        </View>

        {rewards?.available.length ? (
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: useReward }} onPress={() => setUseReward((u) => !u)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.pine, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.gold }}>
            <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: C.gold, backgroundColor: useReward ? C.gold : "transparent" }} />
            <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 14, color: C.cream }}>Use my {rewards.available[0].name.toLowerCase()} ({rewards.available[0].points} points)</Text>
          </Pressable>
        ) : null}

        <View style={{ gap: 8 }}>
          <Label>Tip the crew</Label>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {TIPS.map((p) => <Pill key={p} label={p ? `${p}%` : "No tip"} on={tipPct === p} onPress={() => setTipPct(p)} style={{ flex: 1 }} />)}
          </View>
        </View>

        <View style={{ backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 8 }}>
          <Row label="Subtotal" value={quote ? money(quote.subtotal) : "…"} />
          {quote?.discount ? <Row label="Free drink" value={`–${money(quote.discount)}`} /> : null}
          <Row label="Tax" value={quote ? money(quote.tax) : "…"} />
          <Row label="Tip" value={money(tipCents)} />
          <View style={{ height: 1, backgroundColor: C.gold }} />
          <Row label="Total" value={quote ? money(grand) : "…"} bold />
          <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.pine }}>
            {rewards?.unavailable ? "" : token ? "This order earns a point toward your free drink." : "Sign in to earn a point toward a free drink."}
          </Text>
          {!token && !rewards?.unavailable ? (
            <Pressable accessibilityRole="button" onPress={() => router.push("/signin")} hitSlop={8}>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.navy, textDecorationLine: "underline" }}>Sign in with your phone</Text>
            </Pressable>
          ) : null}
        </View>

        <ErrorNote message={error} />
      </ScrollView>

      <View style={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 14, gap: 8, borderTopWidth: 1, borderTopColor: "#E2D7C1", backgroundColor: C.cream }}>
        {wallet === "apple" ? (
          <BigButton variant="black" title="Pay with Apple Pay" onPress={() => checkout("wallet")} disabled={!quote} busy={busy} />
        ) : wallet === "google" ? (
          <GooglePayButton onPress={() => checkout("wallet")} disabled={!quote} busy={busy} />
        ) : null}
        <BigButton title={`Pay with card${quote ? ` · ${money(grand)}` : ""}`} onPress={() => checkout("card")} disabled={!quote} busy={busy && !wallet} />
        {Platform.OS === "web" ? <Text style={{ textAlign: "center", fontFamily: F.body, fontSize: 12, color: C.muted }}>Payments work in the phone app.</Text> : null}
      </View>
    </View>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const st = { fontFamily: bold ? F.bold : F.medium, fontSize: bold ? 16 : 14, color: bold ? C.navy : C.ink };
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={st}>{label}</Text>
      <Text style={st}>{value}</Text>
    </View>
  );
}
