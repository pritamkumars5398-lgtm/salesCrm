/**
 * Client-side API layer. Components must not call fetch("/api/…") directly -
 * they go through these helpers so error handling, parsing, and response
 * shapes live in one place.
 */

export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new ApiError(0, "Network error - check your connection.");
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch { /* non-JSON response */ }

  if (!res.ok) {
    const message =
      (data && typeof data === "object" && "error" in data && typeof data.error === "string")
        ? data.error
        : `Request failed (${res.status})`;
    // A plan limit just blocked something: let the usage banner/popup refresh right away.
    if (typeof window !== "undefined" && /limit (exceeded|reached)/i.test(message)) window.dispatchEvent(new Event("crm:usage-changed"));
    throw new ApiError(res.status, message, data);
  }

  return data as T;
}

export const apiGet = <T>(path: string) => apiFetch<T>(path);

export const apiPost = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export const apiPut = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: "PUT", body: body === undefined ? undefined : JSON.stringify(body) });

export const apiDelete = <T>(path: string) => apiFetch<T>(path, { method: "DELETE" });


/**
 * Drop-in replacement for `fetch("/api/...")` in UI code.
 * Prefer apiGet/apiPost/apiPut/apiDelete when you want parsed JSON + ApiError;
 * use crmFetch when you need the raw Response (status checks, FormData, streams).
 */
export function crmFetch(input: string, init?: RequestInit): Promise<Response> {
  if (typeof init?.body === "string") {
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetch(input, { ...init, headers });
  }
  return fetch(input, init);
}
