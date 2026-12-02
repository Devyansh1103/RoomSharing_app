"use client";

import { LogIn } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { loginPathFor } from "@/lib/auth/redirect";
import type { PublicUser } from "@/lib/auth/types";
import type { OwnerProfile, ProfileSummary } from "@/lib/profile/types";
import { getJson, postJson } from "./api-client";

/**
 * Client-side view of the session. It is a convenience for rendering — never proof of
 * authentication. The server re-checks the session on every page render and API call.
 *
 * - `user` comes from the server gate (no client fetch is needed on first paint).
 * - The session is re-checked on window focus, when the tab becomes visible, and every
 *   few minutes, so an expiry or a sign-out in another tab is noticed while the app is open.
 *   Those checks also renew the cookie (sliding expiry).
 */
export type SessionStatus = "authenticated" | "expired" | "signing-out";

export interface SessionContextValue {
  user: PublicUser;
  /** The signed-in user's own profile summary (null until they create a profile). */
  profile: ProfileSummary | null;
  /** Call after creating or editing the profile so the app chrome updates at once. */
  setProfile: (profile: OwnerProfile | ProfileSummary | null) => void;
  status: SessionStatus;
  /** True while a background re-check is in flight. */
  checking: boolean;
  isAuthenticated: boolean;
  revalidate: () => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const RECHECK_INTERVAL_MS = 5 * 60 * 1000;
const MIN_GAP_MS = 15 * 1000;

export function toProfileSummary(profile: OwnerProfile | ProfileSummary): ProfileSummary {
  if ("photoUrl" in profile) return profile;
  return {
    displayName: profile.displayName,
    photoUrl:
      profile.photo && profile.photo.moderationStatus !== "REJECTED" ? profile.photo.url : null,
    completion: profile.completion,
  };
}

export function SessionProvider({
  initialUser,
  initialProfile = null,
  children,
}: {
  initialUser: PublicUser;
  initialProfile?: ProfileSummary | null;
  children: ReactNode;
}) {
  const [user, setUser] = useState(initialUser);
  const [profile, setProfileState] = useState<ProfileSummary | null>(initialProfile);
  const setProfile = useCallback(
    (next: OwnerProfile | ProfileSummary | null) =>
      setProfileState(next ? toProfileSummary(next) : null),
    [],
  );
  const [status, setStatus] = useState<SessionStatus>("authenticated");
  const [checking, setChecking] = useState(false);
  const lastCheck = useRef(0);
  const statusRef = useRef(status);
  const toast = useToast();
  const pathname = usePathname();

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const revalidate = useCallback(async () => {
    if (statusRef.current !== "authenticated") return;
    const now = Date.now();
    if (now - lastCheck.current < MIN_GAP_MS) return;
    lastCheck.current = now;
    setChecking(true);
    const result = await getJson<{ user: PublicUser }>("/api/auth/me");
    setChecking(false);
    if (result.ok) {
      setUser(result.data.user);
    } else if (result.status === 401) {
      setStatus("expired");
    }
    // Network errors and 5xx are ignored here: a flaky connection must not sign people out.
  }, []);

  useEffect(() => {
    // First check shortly after load (it also renews the cookie for this visit).
    const initial = window.setTimeout(() => void revalidate(), 1000);
    const onFocus = () => void revalidate();
    const onVisible = () => {
      if (document.visibilityState === "visible") void revalidate();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const interval = window.setInterval(() => void revalidate(), RECHECK_INTERVAL_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [revalidate]);

  const logout = useCallback(async () => {
    if (statusRef.current === "signing-out") return;
    setStatus("signing-out");
    const result = await postJson<{ ok: true }>("/api/auth/logout");
    if (result.ok) {
      // Full navigation: discards every piece of in-memory client state and router cache.
      window.location.replace("/login?reason=signed-out");
      return;
    }
    setStatus("authenticated");
    toast({
      title: "Couldn't sign out",
      description:
        result.code === "NETWORK_ERROR"
          ? "Check your connection and try again."
          : "Please try again in a moment.",
    });
  }, [toast]);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      profile,
      setProfile,
      status,
      checking,
      isAuthenticated: status === "authenticated",
      revalidate,
      logout,
    }),
    [user, profile, setProfile, status, checking, revalidate, logout],
  );

  const signInAgain = () => {
    window.location.assign(loginPathFor(pathname ?? "/home", "expired"));
  };

  return (
    <SessionContext value={value}>
      {children}
      <Modal
        open={status === "expired"}
        onClose={signInAgain}
        title="Your session has ended"
        description="For your security, you've been signed out. Sign in again to pick up where you left off."
        size="sm"
        footer={
          <Button
            onClick={signInAgain}
            leadingIcon={<LogIn aria-hidden="true" className="size-4" />}
          >
            Sign in again
          </Button>
        }
      >
        <p className="text-body-sm text-ink-muted">
          This can happen after a long time away, or if you signed out in another tab.
        </p>
      </Modal>
    </SessionContext>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside <SessionProvider>.");
  return context;
}
