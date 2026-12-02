import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { C, F } from "@/lib/theme";
import { Back, BigButton, ErrorNote, Label } from "@/lib/ui";

// Same phone number customers give at the register, so app and café
// rewards are one balance. Confirmed with a one-time text code.
export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { signIn, signOut, token, phone: savedPhone } = useStore();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true); setError(null);
    try { await api.startSignIn(phone); setSent(true); } catch (e: any) { setError(e.message); }
    setBusy(false);
  };
  const verify = async () => {
    setBusy(true); setError(null);
    try {
      const { token } = await api.verify(phone, code);
      signIn(token, phone);
      router.back();
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  // Signed in: this screen is the customer's account page.
  const requestDeletion = () => {
    Alert.alert(
      "Delete your account?",
      "We'll delete your Kidd Coffee app account, your Square customer profile and your rewards points, including points earned at the register. This can't be undone. It's done within 30 days.",
      [
        { text: "Keep my account", style: "cancel" },
        {
          text: "Delete my account", style: "destructive", onPress: async () => {
            setBusy(true); setError(null);
            try {
              const r = await api.requestDeletion(token!);
              signOut();
              Alert.alert("Request received", r.message);
              router.back();
            } catch (e: any) { setError(e.message); }
            setBusy(false);
          },
        },
      ],
    );
  };

  if (token) {
    return (
      <View style={{ flex: 1, backgroundColor: C.cream }}>
        <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 18, borderBottomWidth: 3, borderBottomColor: C.gold }}>
          <Back onPress={() => router.back()} />
          <Text style={{ fontFamily: F.display, fontSize: 28, color: C.cream, marginTop: 6 }}>Your account</Text>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: "#E6DCC6", marginTop: 4 }}>Signed in as {savedPhone}</Text>
        </View>
        <View style={{ padding: 22, gap: 14 }}>
          <BigButton title="Sign out" onPress={() => { signOut(); router.back(); }} />
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 8 }} />
          <Label>Delete my account</Label>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: C.muted, lineHeight: 19 }}>
            Removes your app account, your Square customer profile and your rewards. Questions first? Email info@kiddcoffee.com.
          </Text>
          <BigButton variant="black" title="Delete my account" onPress={requestDeletion} busy={busy} />
          <ErrorNote message={error} />
        </View>
      </View>
    );
  }

  const input = { backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14, minHeight: 52, fontFamily: F.semibold, fontSize: 18, color: C.ink } as const;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.cream }}>
      <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 18, borderBottomWidth: 3, borderBottomColor: C.gold }}>
        <Back onPress={() => router.back()} />
        <Text style={{ fontFamily: F.display, fontSize: 28, color: C.cream, marginTop: 6 }}>Your rewards</Text>
        <Text style={{ fontFamily: F.body, fontSize: 14, color: "#E6DCC6", marginTop: 4 }}>
          Use the phone number you give us at the register, and your points follow you, in the app and in the café.
        </Text>
      </View>
      <View style={{ padding: 22, gap: 14 }}>
        {!sent ? (
          <>
            <Label>Phone number</Label>
            <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel"
              placeholder="(513) 555-0100" placeholderTextColor="#8A8F99" accessibilityLabel="Phone number" style={input} />
            <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>We'll text you a 6-digit code. Message and data rates may apply.</Text>
            <BigButton title="Text me a code" onPress={send} busy={busy} disabled={phone.replace(/\D/g, "").length < 10} />
          </>
        ) : (
          <>
            <Label>Enter the code we texted you</Label>
            <TextInput value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6}
              placeholder="123456" placeholderTextColor="#8A8F99" accessibilityLabel="Text code" style={[input, { letterSpacing: 6, textAlign: "center" }]} />
            <BigButton title="Sign in" onPress={verify} busy={busy} disabled={code.length < 6} />
            <BigButton variant="gold" title="Send a new code" onPress={send} disabled={busy} />
          </>
        )}
        <ErrorNote message={error} />
      </View>
    </KeyboardAvoidingView>
  );
}
