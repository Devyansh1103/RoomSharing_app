import type { ApiErrorBody, ApiErrorCode } from "@/lib/auth/types";

/**
 * Small fetch wrapper for the auth API. Credentials travel only in the HttpOnly cookie
 * (same-origin requests include it automatically); nothing is stored in localStorage.
 */
export type ApiFailure = {
  ok: false;
  status: number;
  code: ApiErrorCode | "NETWORK_ERROR";
  message: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
};

export type ApiResult<T> = { ok: true; status: number; data: T } | ApiFailure;

const NETWORK_MESSAGE = "We couldn't reach the server. Check your connection and try again.";
const TIMEOUT_MS = 15_000;

async function request<T>(
  url: string,
  init: RequestInit,
  timeoutMs = TIMEOUT_MS,
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, status: 0, code: "NETWORK_ERROR", message: NETWORK_MESSAGE };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON (e.g. a proxy error page) is handled below as a generic failure.
  }

  if (response.ok) return { ok: true, status: response.status, data: body as T };

  const error = (body as Partial<ApiErrorBody> | null)?.error;
  const retryAfter = Number(response.headers.get("retry-after"));
  return {
    ok: false,
    status: response.status,
    code: error?.code ?? (response.status >= 500 ? "INTERNAL_ERROR" : "VALIDATION_ERROR"),
    message: error?.message ?? "Something went wrong. Please try again.",
    fieldErrors: error?.fieldErrors,
    retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  };
}

export function postJson<T>(url: string, body: unknown = {}): Promise<ApiResult<T>> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
}

export function getJson<T>(url: string): Promise<ApiResult<T>> {
  return request<T>(url, { method: "GET", headers: { Accept: "application/json" } });
}

export function patchJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return request<T>(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteJson<T>(url: string): Promise<ApiResult<T>> {
  return request<T>(url, { method: "DELETE", headers: { Accept: "application/json" } });
}

/** Sends a file as the raw request body (used for photo uploads; no multipart). */
export function putFile<T>(url: string, file: Blob): Promise<ApiResult<T>> {
  return request<T>(
    url,
    {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        Accept: "application/json",
      },
      body: file,
    },
    60_000,
  );
}
