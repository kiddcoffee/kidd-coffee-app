import Constants from "expo-constants";

const BASE: string = (Constants.expoConfig?.extra as any)?.apiUrl ?? "http://localhost:8787";

// Shapes returned by the Kidd order server.
export interface Cafe {
  id: string; name: string; where: string; hoursToday: string; openNow: boolean; takingOrders: boolean; timezone: string;
  hours: { day_of_week: string; start_local_time: string; end_local_time: string }[];
}
export interface Option { id: string; name: string; price: number }
export interface OptionGroup { id: string; name: string; multiple: boolean; min: number; max: number | null; options: Option[] }
export interface Variation { id: string; name: string; temp: "hot" | "iced" | null; size: string | null; price: number; soldOut: boolean }
export type IconKind = "hot" | "iced" | "frappe" | "tea" | "smoothie" | "espresso" | "sandwich" | "bakery" | "bottle";
export interface Item { id: string; name: string; section: string; description: string; variations: Variation[]; optionGroups: OptionGroup[]; icon: IconKind }
export interface Menu { locationId: string; sections: { name: string; items: Item[] }[] }
export interface Rewards {
  unavailable?: boolean; // rewards switched off: the app hides them
  enrolled: boolean; balance: number;
  tiers: { id: string; name: string; points: number }[];
  available: { id: string; name: string; points: number }[];
  next: { id: string; name: string; points: number; pointsToGo: number } | null;
}
export interface CartLine { variationId: string; quantity: number; optionIds: string[]; forName?: string }
export interface Quote { subtotal: number; discount: number; tax: number; total: number }
export type Status = "received" | "making" | "ready" | "picked_up" | "canceled";
export interface Usual { locationId: string; lines: (CartLine & { name: string; variationName: string; optionNames: string[] })[] }

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

async function call<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
    });
  } catch {
    throw new ApiError(0, "Can't reach Kidd Coffee right now. Check your connection and try again.");
  }
  const body: any = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.message ?? "Something went wrong. Please try again.");
  return body as T;
}

export const api = {
  cafes: () => call<Cafe[]>("/cafes"),
  menu: (locationId: string) => call<Menu>(`/menu/${locationId}`),
  startSignIn: (phone: string) => call<{ ok: true }>("/auth/start", { method: "POST", body: JSON.stringify({ phone }) }),
  verify: (phone: string, code: string) => call<{ token: string }>("/auth/verify", { method: "POST", body: JSON.stringify({ phone, code }) }),
  requestDeletion: (token: string) => call<{ ok: true; message: string }>("/me/delete-request", { method: "POST", token }),
  rewards: (token: string) => call<Rewards>("/me/rewards", { token }),
  usual: (token: string) => call<Usual | null>("/me/usual", { token }),
  quote: (locationId: string, lines: CartLine[], rewardTierId?: string) =>
    call<Quote>("/orders/quote", { method: "POST", body: JSON.stringify({ locationId, lines, rewardTierId }) }),
  placeOrder: (body: unknown, token: string | null) =>
    call<{ orderId: string; status: Status; total: number; pointEarned?: boolean; cafe: { id: string; name: string } }>("/orders", { method: "POST", body: JSON.stringify(body), token }),
  order: (id: string) =>
    call<{ orderId: string; status: Status; locationId: string; pickupAt: string | null; items: { name: string; variation: string; quantity: number; options: string[] }[] }>(`/orders/${id}`),
};
