import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import type { Cafe, Item, Variation, Option } from "./api";

// One line in the bag, with enough detail to show it without the menu.
export interface BagLine {
  key: string;
  itemId: string;
  itemName: string;
  variation: Variation;
  options: Option[];
  quantity: number;
  forName?: string;
}
export const linePrice = (l: BagLine) => (l.variation.price + l.options.reduce((s, o) => s + o.price, 0)) * l.quantity;

interface Store {
  ready: boolean;
  cafe: Cafe | null;
  setCafe: (c: Cafe) => void;
  bag: BagLine[];
  addToBag: (l: Omit<BagLine, "key">) => void;
  removeFromBag: (key: string) => void;
  clearBag: () => void;
  token: string | null;
  phone: string | null;
  name: string;
  setName: (n: string) => void;
  signIn: (token: string, phone: string) => void;
  signOut: () => void;
  lastOrderId: string | null;
  setLastOrderId: (id: string | null) => void;
}

const Ctx = createContext<Store | null>(null);
const K = { token: "kidd.token", phone: "kidd.phone", name: "kidd.name", cafe: "kidd.cafeId", order: "kidd.lastOrder" };

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [cafe, setCafeState] = useState<Cafe | null>(null);
  const [bag, setBag] = useState<BagLine[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [name, setNameState] = useState("");
  const [lastOrderId, setLastOrderIdState] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [t, p, n, o] = await Promise.all([K.token, K.phone, K.name, K.order].map((k) => SecureStore.getItemAsync(k)));
      setToken(t); setPhone(p); setNameState(n ?? ""); setLastOrderIdState(o);
      setReady(true);
    })();
  }, []);

  const setCafe = useCallback((c: Cafe) => {
    setCafeState((prev) => {
      if (prev && prev.id !== c.id) setBag([]); // menus differ by café
      return c;
    });
    SecureStore.setItemAsync(K.cafe, c.id);
  }, []);

  const value = useMemo<Store>(() => ({
    ready, cafe, setCafe, bag,
    addToBag: (l) => setBag((b) => [...b, { ...l, key: Math.random().toString(36).slice(2) }]),
    removeFromBag: (key) => setBag((b) => b.filter((x) => x.key !== key)),
    clearBag: () => setBag([]),
    token, phone, name,
    setName: (n) => { setNameState(n); SecureStore.setItemAsync(K.name, n); },
    signIn: (t, p) => { setToken(t); setPhone(p); SecureStore.setItemAsync(K.token, t); SecureStore.setItemAsync(K.phone, p); },
    signOut: () => { setToken(null); setPhone(null); SecureStore.deleteItemAsync(K.token); SecureStore.deleteItemAsync(K.phone); },
    lastOrderId,
    setLastOrderId: (id) => { setLastOrderIdState(id); id ? SecureStore.setItemAsync(K.order, id) : SecureStore.deleteItemAsync(K.order); },
  }), [ready, cafe, setCafe, bag, token, phone, name, lastOrderId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

/** The café the customer picked last time, so Home can preselect it. */
export async function savedCafeId() { return SecureStore.getItemAsync(K.cafe); }

export type { Item };
