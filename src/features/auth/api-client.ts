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
  /** The parsed error body, for endpoints that send extra context (e.g. the current record on 409). */
  body?: unknown;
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

  return failure(response.status, body, response.headers.get("retry-after"));
}

function failure(status: number, body: unknown, retryAfterHeader: string | null): ApiFailure {
  const error = (body as Partial<ApiErrorBody> | null)?.error;
  const retryAfter = Number(retryAfterHeader);
  return {
    ok: false,
    status,
    code: error?.code ?? (status >= 500 ? "INTERNAL_ERROR" : "VALIDATION_ERROR"),
    message: error?.message ?? "Something went wrong. Please try again.",
    fieldErrors: error?.fieldErrors,
    retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    body,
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

export function deleteJson<T>(url: string, body?: unknown): Promise<ApiResult<T>> {
  return request<T>(
    url,
    body === undefined
      ? { method: "DELETE", headers: { Accept: "application/json" } }
      : {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body),
        },
  );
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

/**
 * POSTs a file as the raw request body and reports upload progress (0–1). Uses
 * XMLHttpRequest because fetch() has no upload progress events.
 */
export function uploadFile<T>(
  url: string,
  file: Blob,
  onProgress?: (fraction: number) => void,
): Promise<ApiResult<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = 120_000;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    const networkError = () =>
      resolve({ ok: false, status: 0, code: "NETWORK_ERROR", message: NETWORK_MESSAGE });
    xhr.onerror = networkError;
    xhr.ontimeout = networkError;
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // handled as a generic failure below
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ ok: true, status: xhr.status, data: body as T });
      } else {
        resolve(failure(xhr.status, body, xhr.getResponseHeader("retry-after")));
      }
    };
    xhr.send(file);
  });
}
