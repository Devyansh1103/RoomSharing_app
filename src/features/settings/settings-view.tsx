"use client";

import { Ban, Bell, CircleUserRound, Lock, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { DemoNotice, LaterPhaseButton } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Divider } from "@/components/ui/divider";
import { Field } from "@/components/ui/field";
import { Checkbox, RadioGroup, Select, Switch } from "@/components/ui/form-controls";
import { useSession } from "@/features/auth/session-provider";
import { NotificationSettings } from "@/features/notifications/notification-settings";
import { formatDate } from "@/lib/format";
import { userModeLabel } from "@/lib/labels";
import type { NotificationSettingsView } from "@/lib/notifications/types";
import type { UserMode, Visibility } from "@/types/domain";

const sections = [
  { id: "account", label: "Account", icon: <CircleUserRound /> },
  { id: "privacy", label: "Privacy", icon: <Lock /> },
  { id: "notifications", label: "Notifications", icon: <Bell /> },
  { id: "safety", label: "Safety", icon: <ShieldCheck /> },
  { id: "preferences", label: "Preferences", icon: <SlidersHorizontal /> },
] as const;

/** The signed-in account's own details (from the server-validated session). */
function AccountDetails() {
  const { user } = useSession();
  const rows: Array<[string, ReactNode]> = [
    ["Name", user.fullName],
    [
      "Email",
      <span key="email" className="flex flex-wrap items-center justify-end gap-2">
        <span className="break-all">{user.email}</span>
        {user.emailVerified ? (
          <Badge tone="success">Verified</Badge>
        ) : (
          <Badge tone="warning">Not verified yet</Badge>
        )}
      </span>,
    ],
    [
      "Verification",
      <ButtonLink key="verification" href="/settings/verification" variant="ghost" size="sm">
        Email, phone, identity and listing checks
      </ButtonLink>,
    ],
    ["Password", "Set"],
    ["Member since", formatDate(user.createdAt.slice(0, 10), true)],
  ];
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-4 py-3">
          <dt className="shrink-0 text-body-sm font-medium text-ink">{label}</dt>
          <dd className="min-w-0 text-right text-body-sm text-ink-muted">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card className="scroll-mt-20 p-5 sm:p-6" id={id} aria-labelledby={`${id}-title`} role="region">
      <h2 id={`${id}-title`} className="text-heading font-semibold text-ink">
        {title}
      </h2>
      <p className="mt-0.5 mb-5 text-body-sm text-ink-muted">{description}</p>
      <div className="space-y-5">{children}</div>
    </Card>
  );
}

export function SettingsView({
  notificationSettings,
}: {
  /** Phase 11: real notification settings, read on the server. */
  notificationSettings: NotificationSettingsView;
}) {
  const [discoverable, setDiscoverable] = useState(true);
  const [showAge, setShowAge] = useState(true);
  const [defaultVisibility, setDefaultVisibility] = useState<Visibility>("matches");
  const [modes, setModes] = useState<ReadonlySet<UserMode>>(
    () => new Set<UserMode>(["seeking_room", "seeking_flatmate"]),
  );
  const [feed, setFeed] = useState("both");

  return (
    <PageContainer>
      <PageHeader
        title="Settings"
        description="Manage your account, privacy, notifications and safety."
      />
      <DemoNotice className="mt-4">
        Notification settings are real and saved. The other controls respond so you can try them,
        but aren&apos;t saved yet.
      </DemoNotice>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="min-w-0 lg:sticky lg:top-8 lg:self-start">
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-label font-semibold whitespace-nowrap text-ink-muted hover:bg-surface-muted hover:text-ink max-lg:border max-lg:border-line max-lg:bg-surface [&_svg]:size-4"
                >
                  <span aria-hidden="true">{section.icon}</span>
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          <SettingsSection
            id="account"
            title="Account"
            description="Sign-in details are private and never shown on your profile."
          >
            <AccountDetails />
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/settings/verification" variant="secondary" size="sm">
                Verification
              </ButtonLink>
              <LaterPhaseButton feature="Password change and reset" variant="secondary" size="sm">
                Change password
              </LaterPhaseButton>
              <LaterPhaseButton feature="Session management" variant="secondary" size="sm">
                Manage signed-in devices
              </LaterPhaseButton>
            </div>
            <Divider />
            <div>
              <h3 className="text-body-sm font-semibold text-ink">Delete account</h3>
              <p className="mt-0.5 mb-3 text-caption text-ink-muted">
                Request deletion of your account and profile data.
              </p>
              <LaterPhaseButton feature="Account deletion" variant="danger" size="sm">
                Request account deletion
              </LaterPhaseButton>
            </div>
          </SettingsSection>

          <SettingsSection
            id="privacy"
            title="Privacy"
            description="Choose what other people can see. Your exact address and live location are never shown."
          >
            <Switch
              label="Show me in discovery"
              description="When off, new people can't find you. Existing matches are unaffected."
              checked={discoverable}
              onCheckedChange={setDiscoverable}
            />
            <Switch
              label="Show my age"
              description="Otherwise only your age range is shown."
              checked={showAge}
              onCheckedChange={setShowAge}
            />
            <RadioGroup
              name="default-visibility"
              legend="Default visibility for new lifestyle answers"
              value={defaultVisibility}
              onChange={(value) => setDefaultVisibility(value as Visibility)}
              options={[
                {
                  value: "discovery",
                  label: "Shown in discovery",
                  description: "Anyone browsing can see it.",
                },
                {
                  value: "matches",
                  label: "Matches only",
                  description: "Visible after you both match.",
                },
                {
                  value: "private",
                  label: "Private",
                  description: "Used only to suggest people; never shown.",
                },
              ]}
            />
          </SettingsSection>

          <SettingsSection
            id="notifications"
            title="Notifications"
            description="Choose what we tell you about and how. Saved as soon as you change it."
          >
            <NotificationSettings initial={notificationSettings} />
          </SettingsSection>

          <SettingsSection
            id="safety"
            title="Safety"
            description="Tools to keep you in control. Reports are private and reviewed by moderators."
          >
            <div>
              <h3 className="mb-3 text-body-sm font-semibold text-ink">Blocked people</h3>
              <EmptyState
                icon={<Ban />}
                title="You haven't blocked anyone"
                description="Blocked people can't find you in discovery or message you."
              />
            </div>
            <div>
              <h3 className="mb-2 text-body-sm font-semibold text-ink">Staying safe</h3>
              <ul className="list-disc space-y-1.5 pl-5 text-body-sm text-ink-muted">
                <li>Meet in a public place first and tell someone you trust.</li>
                <li>
                  Never pay a deposit before you&apos;ve seen the room and checked the agreement.
                </li>
                <li>Don&apos;t share ID documents or bank details in chat.</li>
              </ul>
            </div>
            <LaterPhaseButton feature="Reporting" variant="secondary" size="sm">
              Report a problem
            </LaterPhaseButton>
            <p className="rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
              We can&apos;t provide emergency help. If you&apos;re in danger, contact local
              emergency services (112 in India).
            </p>
          </SettingsSection>

          <SettingsSection
            id="preferences"
            title="Preferences"
            description="What you're here for, and what discovery shows you."
          >
            <fieldset className="space-y-3">
              <legend className="mb-3 text-label font-semibold text-ink">I&apos;m…</legend>
              {(Object.keys(userModeLabel) as UserMode[]).map((mode) => (
                <Checkbox
                  key={mode}
                  label={userModeLabel[mode]}
                  checked={modes.has(mode)}
                  onChange={(event) =>
                    setModes((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(mode);
                      else next.delete(mode);
                      return next;
                    })
                  }
                />
              ))}
            </fieldset>
            <Field id="feed-preference" label="Home suggestions">
              <Select
                id="feed-preference"
                value={feed}
                onChange={(event) => setFeed(event.target.value)}
                options={[
                  { value: "both", label: "People and rooms" },
                  { value: "people", label: "People only" },
                  { value: "rooms", label: "Rooms only" },
                ]}
              />
            </Field>
            <Field
              id="currency"
              label="Currency"
              helper="INR is the only currency planned for launch."
            >
              <Select
                id="currency"
                defaultValue="INR"
                disabled
                aria-describedby="currency-helper"
                options={[{ value: "INR", label: "Indian rupee (₹)" }]}
              />
            </Field>
          </SettingsSection>

          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-end">
            <p className="text-caption text-ink-muted">
              Notification settings save automatically. The rest can&apos;t be saved in this
              preview.
            </p>
            <LaterPhaseButton feature="Saving settings">Save changes</LaterPhaseButton>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
