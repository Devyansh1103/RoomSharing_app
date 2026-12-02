import "server-only";
import { NextResponse } from "next/server";
import type { ApiErrorBody, ApiErrorCode } from "@/lib/auth/types";

/** Responses from auth endpoints must never be cached by the browser or a CDN. */
const NO_STORE = { "Cache-Control": "no-store" };

export function jsonOk<T>(body: T, init?: { status?: number; headers?: HeadersInit }) {
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: { ...NO_STORE, ...Object.fromEntries(new Headers(init?.headers)) },
  });
}

export function jsonError(
  status: number,
  code: ApiErrorCode,
  message: string,
  extra?: { fieldErrors?: Record<string, string>; headers?: HeadersInit },
) {
  const body: ApiErrorBody = {
    error: { code, message, ...(extra?.fieldErrors ? { fieldErrors: extra.fieldErrors } : {}) },
  };
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, ...Object.fromEntries(new Headers(extra?.headers)) },
  });
}

export const errors = {
  invalidJson: () => jsonError(400, "INVALID_JSON", "The request body must be valid JSON."),
  unsupportedMediaType: () =>
    jsonError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the request body as application/json."),
  forbiddenOrigin: () =>
    jsonError(
      403,
      "FORBIDDEN_ORIGIN",
      "This request was blocked for your security. Reload the page and try again.",
    ),
  unauthenticated: (message = "Please sign in to continue.") =>
    jsonError(401, "UNAUTHENTICATED", message),
  rateLimited: (retryAfterSeconds: number, message: string) =>
    jsonError(429, "RATE_LIMITED", message, {
      headers: { "Retry-After": String(retryAfterSeconds) },
    }),
  serviceUnavailable: () =>
    jsonError(
      503,
      "SERVICE_UNAVAILABLE",
      "We can't reach our servers right now. Please try again in a moment.",
      { headers: { "Retry-After": "10" } },
    ),
  internal: () =>
    jsonError(500, "INTERNAL_ERROR", "Something went wrong on our side. Please try again."),
};
