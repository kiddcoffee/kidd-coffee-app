import { config } from "./config.js";

// Thin wrapper over Square's REST API. We call REST directly (instead of the
// SDK) so responses keep Square's documented snake_case shape everywhere.
const BASE =
  config.squareEnv === "production"
    ? "https://connect.squareup.com/v2"
    : "https://connect.squareupsandbox.com/v2";
const VERSION = "2026-11-18";

export class SquareError extends Error {
  constructor(public status: number, public errors: Array<{ code: string; detail?: string; category?: string }>) {
    super(errors.map((e) => e.detail ?? e.code).join("; ") || `Square error ${status}`);
  }
}

export async function sq<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${config.squareToken}`,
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
export async function fetchCatalog(): Promise<any[]> {
  const all: any[] = [];
  let cursor: string | undefined;
  do {
    const page: any = await sq("POST", "/catalog/search", {
      object_types: ["ITEM", "CATEGORY", "MODIFIER_LIST"],
      include_deleted_objects: false,
      limit: 1000,
      cursor,
    });
    all.push(...(page.objects ?? []));
    cursor = page.cursor;
  } while (cursor);
  return all;
}
