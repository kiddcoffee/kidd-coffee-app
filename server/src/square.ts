import { config } from "./config.js";

// Thin wrapper over Square's REST API. We call REST directly (instead of the
// SDK) so responses keep Square's documented snake_case shape everywhere.
const BASES = { production: "https://connect.squareup.com/v2", sandbox: "https://connect.squareupsandbox.com/v2" };
const BASE = BASES[config.squareEnv];
const VERSION = "2026-11-18";

export class SquareError extends Error {
  constructor(public status: number, public errors: Array<{ code: string; detail?: string; category?: string }>) {
    super(errors.map((e) => e.detail ?? e.code).join("; ") || `Square error ${status}`);
  }
}

type Method = "GET" | "POST" | "PUT" | "DELETE";
export async function sq<T = any>(method: Method, path: string, body?: unknown): Promise<T> {
  return sqWith(BASE, config.squareToken, method, path, body);
}

/** Read-only calls to the live account, used once to copy the menu into the test account. */
export function sqProduction<T = any>(token: string, path: string, body?: unknown): Promise<T> {
  return sqWith(BASES.production, token, body === undefined ? "GET" : "POST", path, body);
}

async function sqWith<T>(base: string, token: string, method: Method, path: string, body?: unknown): Promise<T> {
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Square-Version": VERSION,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SquareError(res.status, json.errors ?? []);
  return json as T;
}

/** Pages through SearchCatalogObjects and returns every object. */
export async function fetchCatalog(call: (path: string, body: unknown) => Promise<any> = (p, b) => sq("POST", p, b),
  types = ["ITEM", "CATEGORY", "MODIFIER_LIST"]): Promise<any[]> {
  const all: any[] = [];
  let cursor: string | undefined;
  do {
    const page: any = await call("/catalog/search", {
      object_types: types,
      include_deleted_objects: false,
      limit: 1000,
      cursor,
    });
    all.push(...(page.objects ?? []));
    cursor = page.cursor;
  } while (cursor);
  return all;
}
