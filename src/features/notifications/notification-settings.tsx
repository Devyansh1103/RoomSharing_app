"use client";

import { BellOff, BellRing, MonitorSmartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Divider } from "@/components/ui/divider";
import { Switch } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import { patchJson } from "@/features/auth/api-client";
import { pluralize } from "@/lib/format";
import { NOTIFICATION_CATEGORIES } from "@/lib/notifications/catalog";
import type {
  NotificationPreferencesView,
  NotificationSettingsView,
} from "@/lib/notifications/types";
import {
  disablePush,
  disablePushEverywhere,
  enablePush,
  isRegisteredHere,
  pushPermission,
} from "./push-client";

/**
 * The Notifications section of Settings (Phase 11). Every switch saves as soon as it changes;
 * a failed save puts the switch back and says why.
 */
export function NotificationSettings({ initial }: { initial: NotificationSettingsView }) {
  const toast = useToast();
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState<keyof NotificationPreferencesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prefs = settings.preferences;

  const change = async (key: keyof NotificationPreferencesView, value: boolean) => {
    const before = settings;
    setError(null);
    setSaving(key);
    setSettings({ ...settings, preferences: { ...prefs, [key]: value } });
    const result = await patchJson<NotificationSettingsView>("/api/notifications/preferences", {
      [key]: value,
    });
    setSaving(null);
    if (!result.ok) {
      setSettings(before);
      setError(result.message);
      return;
    }
    setSettings(result.data);
    toast({ tone: "success", title: "Notification settings saved" });
  };

  return (
    <div className="space-y-5">
      <fieldset className="space-y-4">
        <legend className="mb-1 text-label font-semibold text-ink">What to tell you about</legend>
        <p className="mb-3 text-caption text-ink-muted">
          Turning a topic off stops new notifications about it everywhere: here in the app, by email
          and in your browser.
        </p>
        {NOTIFICATION_CATEGORIES.map((category) => (
          <Switch
            key={category.key}
            label={category.label}
            description={category.description}
            checked={prefs[category.key]}
            disabled={saving !== null}
            onCheckedChange={(value) => void change(category.key, value)}
          />
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="text-body-sm font-medium text-danger-700">
          {error}
        </p>
      )}
      <Divider />
      <fieldset className="space-y-4">
        <legend className="mb-1 text-label font-semibold text-ink">Other ways to reach you</legend>
        <p className="mb-3 text-caption text-ink-muted">
          Email and browser notifications are short and generic, like “You have a new roommate
          match”. They never include names, message text or other personal details. Open the app to
          see more.
        </p>
        <Switch
          label="Email"
          description={
            !settings.email.available
              ? "Email notifications aren't available yet. Everything still shows here in the app."
              : !settings.email.verified && !prefs.email
                ? "Confirm your email address in Verification first, so we only email an address that's yours."
                : "Sent to your sign-in email address for matches, messages, inquiries and listing updates. Off unless you turn it on."
          }
          checked={prefs.email}
          disabled={
            saving !== null ||
            (!prefs.email && (!settings.email.available || !settings.email.verified))
          }
          onCheckedChange={(value) => void change("email", value)}
        />
        <PushControl
          available={settings.push.available}
          publicKey={settings.push.publicKey}
          devices={settings.push.devices}
          onDevicesChange={(devices) =>
            setSettings((current) => ({ ...current, push: { ...current.push, devices } }))
          }
        />
      </fieldset>
    </div>
  );
}

type PushState =
  | { phase: "checking" }
  | { phase: "unsupported" }
  | { phase: "blocked" }
  | { phase: "off" }
  | { phase: "on" };

/**
 * Browser push for THIS browser. The permission prompt appears only after "Turn on" is pressed,
 * with the reason given right next to it, and never again once the person has blocked it (the
 * browser's own settings are the way back).
 */
function PushControl({
  available,
  publicKey,
  devices,
  onDevicesChange,
}: {
  available: boolean;
  publicKey: string | null;
  devices: number;
  onDevicesChange: (devices: number) => void;
}) {
  const [state, setState] = useState<PushState>({ phase: "checking" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Reads the current state only; never prompts.
    void (async (): Promise<PushState> => {
      const permission = pushPermission();
      if (permission === "unsupported") return { phase: "unsupported" };
      if (permission === "denied") return { phase: "blocked" };
      const registered = await isRegisteredHere().catch(() => false);
      return { phase: registered ? "on" : "off" };
    })().then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const turnOn = async () => {
    if (!publicKey) return;
    setBusy(true);
    setMessage(null);
    const result = await enablePush(publicKey);
    setBusy(false);
    if (result.ok) {
      setState({ phase: "on" });
      onDevicesChange(result.devices);
      return;
    }
    if (result.reason === "denied") setState({ phase: "blocked" });
    else if (result.reason === "unsupported") setState({ phase: "unsupported" });
    setMessage(result.message);
  };

  const turnOff = async (everywhere: boolean) => {
    setBusy(true);
    setMessage(null);
    const result = everywhere ? await disablePushEverywhere() : await disablePush();
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message ?? "Something went wrong. Please try again.");
      return;
    }
    setState({ phase: "off" });
    onDevicesChange(everywhere ? 0 : (result.devices ?? Math.max(devices - 1, 0)));
  };

  const others = state.phase === "on" ? devices - 1 : devices;

  let status: string;
  if (!available) status = "Browser notifications aren't available yet.";
  else if (state.phase === "checking") status = "Checking this browser…";
  else if (state.phase === "unsupported")
    status =
      "This browser doesn't support notifications. On iPhone and iPad, add this site to your Home Screen first.";
  else if (state.phase === "blocked")
    status =
      "Notifications are blocked for this site in this browser. To turn them on, allow notifications in your browser's site settings, then come back.";
  else if (state.phase === "on") status = "On in this browser.";
  else
    status =
      "Get an alert on this device even when the app isn't open. Your browser will ask for permission first.";

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <span className="flex items-center gap-2 text-body-sm font-medium text-ink">
          <MonitorSmartphone aria-hidden="true" className="size-4 text-ink-muted" />
          Browser notifications
        </span>
        <p className="text-caption text-ink-muted" aria-live="polite">
          {status}
          {available && others > 0 && ` Also on in ${pluralize(others, "other browser")}.`}
        </p>
        {message && (
          <p role="alert" className="mt-1 text-caption font-medium text-danger-700">
            {message}
          </p>
        )}
        {available && others > 0 && (
          <button
            type="button"
            onClick={() => void turnOff(true)}
            disabled={busy}
            className="mt-1 rounded-sm text-caption font-semibold text-primary-700 underline underline-offset-2 hover:no-underline disabled:opacity-60"
          >
            Turn off in every browser
          </button>
        )}
      </div>
      {available && state.phase === "off" && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void turnOn()}
          disabled={busy}
          leadingIcon={<BellRing />}
        >
          {busy ? "Turning on…" : "Turn on"}
        </Button>
      )}
      {available && state.phase === "on" && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void turnOff(false)}
          disabled={busy}
          leadingIcon={<BellOff />}
        >
          {busy ? "Turning off…" : "Turn off"}
        </Button>
      )}
    </div>
  );
}
