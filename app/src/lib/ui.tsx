import React from "react";
import { Pressable, Text, View, type ViewStyle, type TextStyle, ActivityIndicator } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { C, F } from "./theme";
import type { IconKind } from "./api";

export function Label({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return <Text style={[{ fontFamily: F.bold, fontSize: 11, letterSpacing: 2.5, textTransform: "uppercase", color: C.goldDark }, style]}>{children}</Text>;
}

export function GoldRule({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ height: 1, flex: 1, backgroundColor: C.gold }} />
      <Label>{label}</Label>
      <View style={{ height: 1, flex: 1, backgroundColor: C.gold }} />
    </View>
  );
}

export function BigButton({ title, right, onPress, disabled, busy, variant = "navy", style }: {
  title: string; right?: string; onPress: () => void; disabled?: boolean; busy?: boolean; variant?: "navy" | "gold" | "black"; style?: ViewStyle;
}) {
  const bg = variant === "gold" ? C.gold : variant === "black" ? "#000" : C.navy;
  const fg = variant === "gold" ? C.navy : variant === "black" ? "#fff" : C.cream;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [{
        height: 56, borderRadius: 14, backgroundColor: bg, borderWidth: variant === "navy" ? 2 : 0, borderColor: C.gold,
        flexDirection: "row", alignItems: "center", justifyContent: right ? "space-between" : "center", paddingHorizontal: 18,
        opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
      }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          <Text style={{ color: fg, fontFamily: F.bold, fontSize: 13, letterSpacing: 2, textTransform: "uppercase" }}>{title}</Text>
          {right ? <Text style={{ color: fg, fontFamily: F.bold, fontSize: 16 }}>{right}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

export function Pill({ label, sub, on, onPress, style }: { label: string; sub?: string; on: boolean; onPress: () => void; style?: ViewStyle }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[{
        minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: on ? C.navy : C.border, backgroundColor: on ? C.navy : C.white,
        alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6,
      }, style]}
    >
      <Text style={{ color: on ? C.cream : C.ink, fontFamily: F.semibold, fontSize: 13 }}>{label}</Text>
      {sub ? <Text style={{ color: on ? C.cream : C.muted, fontFamily: F.medium, fontSize: 11 }}>{sub}</Text> : null}
    </Pressable>
  );
}

export function Back({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} hitSlop={8}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.gold} strokeWidth={2}><Path d="M15 5l-7 7 7 7" /></Svg>
    </Pressable>
  );
}

// Simple deco-style line icons in navy and gold (no photos in Square yet).
export function ItemIcon({ kind, size = 26 }: { kind: IconKind; size?: number }) {
  const s = { stroke: C.navy, strokeWidth: 1.8, fill: "none" } as const;
  const g = { stroke: C.gold, strokeWidth: 1.8, fill: "none" } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 34 34">
      {kind === "hot" && (<><Path {...s} d="M8 12h18l-2 17H10z" /><Path {...s} d="M7 9h20v3H7z" /><Path {...s} d="M14 4h6l1 5h-8z" /><Path {...g} d="M12 18h10" /></>)}
      {kind === "iced" && (<><Path {...s} d="M9 10h16l-2 20H11z" /><Path {...s} d="M8 7h18v3H8z" /><Path {...s} d="M19 7l3-5" /><Path {...g} d="M13 16h3v3h-3zM18 20h3v3h-3z" /></>)}
      {kind === "frappe" && (<><Path {...s} d="M9 13h16l-2 17H11z" /><Path {...s} d="M8 13c0-5 4-8 9-8s9 3 9 8z" /><Path {...s} d="M17 5V1" /><Path {...g} d="M12 19h10" /></>)}
      {kind === "tea" && (<><Path {...s} d="M6 13h18v7a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7z" /><Path {...s} d="M24 15h3a3 3 0 0 1 0 6h-3" /><Path {...g} d="M13 13V8l3-3" /></>)}
      {kind === "smoothie" && (<><Path {...s} d="M9 11h16l-3 19H12z" /><Path {...s} d="M18 11l4-9" /><Circle {...g} cx={14} cy={18} r={2} /><Circle {...g} cx={19} cy={23} r={2} /></>)}
      {kind === "espresso" && (<><Path {...s} d="M7 14h16v5a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" /><Path {...s} d="M23 16h2a2.5 2.5 0 0 1 0 5h-2" /><Path {...g} d="M5 28h22" /></>)}
      {kind === "sandwich" && (<><Path {...s} d="M5 16c0-6 5-9 12-9s12 3 12 9z" /><Path {...g} d="M5 19h24" /><Path {...s} d="M5 22h24v4H5z" /></>)}
      {kind === "bakery" && (<><Path {...s} d="M8 15h18l-2 12H10z" /><Path {...s} d="M7 15c0-5 4-8 10-8s10 3 10 8z" /><Path {...g} d="M13 19v6M17 19v6M21 19v6" /></>)}
      {kind === "bottle" && (<><Path {...s} d="M14 3h6v5l3 4v18H11V12l3-4z" /><Path {...g} d="M11 17h12" /></>)}
    </Svg>
  );
}

export function IconBadge({ kind, size = 46 }: { kind: IconKind; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.cream, borderWidth: 1.5, borderColor: C.gold, alignItems: "center", justifyContent: "center" }}>
      <ItemIcon kind={kind} size={size * 0.58} />
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text accessibilityRole="alert" style={{ color: C.error, fontFamily: F.semibold, fontSize: 13, textAlign: "center" }}>{message}</Text>;
}
