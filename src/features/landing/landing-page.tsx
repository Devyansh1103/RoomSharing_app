import {
  ArrowRight,
  BadgeCheck,
  BedDouble,
  Flag,
  HeartHandshake,
  MapPin,
  MessageCircle,
  SlidersHorizontal,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";
import { CompatibilityBreakdown } from "@/components/product/compatibility";
import { listingCardFromDemo, PropertyListingCard } from "@/components/product/listing-card";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { ButtonLink } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { findDemoListing, findDemoRoommate } from "@/data/demo";
import { compatibilityFactorLabel } from "@/lib/labels";
import type { CompatibilityFactor } from "@/types/domain";

/* Sample content for the hero visual. Labelled as sample in the UI. */
const heroPerson = findDemoRoommate("rm-tara")!;
const heroListing = findDemoListing("ls-banyan-2bhk")!;
const explainerPerson = findDemoRoommate("rm-kabir")!;

const factors = Object.keys(compatibilityFactorLabel) as CompatibilityFactor[];

function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  className,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id ?? eyebrow}-title`} className={className}>
      <div className="mx-auto max-w-content px-4 py-16 sm:px-6 md:py-24 lg:px-10">
        <p className="text-label font-semibold tracking-wide text-primary-700 uppercase">
          {eyebrow}
        </p>
        <h2
          id={`${id ?? eyebrow}-title`}
          className="mt-2 max-w-2xl font-display text-title font-semibold text-ink md:text-title-lg"
        >
          {title}
        </h2>
        {intro && <p className="mt-3 max-w-prose text-body text-ink-muted">{intro}</p>}
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

export function LandingPage() {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-content items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <Link href="/" className="rounded-md" aria-label={`${brand.name} home`}>
            <Logo wordmarkClassName="max-[22rem]:sr-only" />
          </Link>
          <nav aria-label="Page sections" className="hidden items-center gap-6 md:flex">
            {[
              ["#two-ways", "How it works"],
              ["#compatibility", "Compatibility"],
              ["#safety", "Trust & safety"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-sm text-label font-semibold text-ink-muted hover:text-ink"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <ButtonLink href="/login" size="sm" variant="ghost" className="max-[22rem]:px-2">
              Sign in
            </ButtonLink>
            <ButtonLink href="/signup" size="sm" className="max-[22rem]:px-2">
              Sign up
            </ButtonLink>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        {/* ------------------------------- Hero ------------------------------- */}
        <section aria-labelledby="hero-title" className="overflow-hidden">
          <div className="mx-auto grid max-w-content grid-cols-1 items-center gap-12 px-4 pt-10 pb-16 sm:px-6 md:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16 lg:px-10 lg:pt-20 lg:pb-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-caption font-semibold text-ink-muted">
                <span aria-hidden="true" className="size-2 rounded-full bg-coral-500" />
                Roommates and rooms, side by side
              </p>
              <h1
                id="hero-title"
                className="mt-5 font-display text-display font-semibold text-ink md:text-display-lg"
              >
                Find a room.
                <br />
                Find your <span className="text-coral-600">people</span>.
                <br />
                Feel at home.
              </h1>
              <p className="mt-5 max-w-xl text-body text-ink-muted md:text-subheading md:leading-relaxed">
                {brand.name} helps students, professionals and people on the move find a place to
                live — and the people to share it with. See how your budget, area, habits and timing
                line up before you ever meet.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <ButtonLink
                  href="/signup"
                  size="lg"
                  trailingIcon={<ArrowRight aria-hidden="true" className="size-5" />}
                >
                  Create an account
                </ButtonLink>
                <ButtonLink href="/login" size="lg" variant="secondary">
                  Sign in
                </ButtonLink>
              </div>
              <p className="mt-4 text-caption text-ink-muted">
                Early access: accounts, profiles, listings and discovery are real; matches and
                messages inside the app are still sample data.
              </p>
            </div>

            <div className="relative mx-auto w-full max-w-md lg:max-w-none">
              <div
                aria-hidden="true"
                className="absolute inset-x-6 top-10 bottom-0 rounded-2xl bg-sage-100 lg:inset-x-0"
              />
              <div className="relative grid gap-4 p-2 sm:grid-cols-2 sm:p-4 lg:p-6">
                <RoommateProfileCard
                  profile={heroPerson}
                  className="sm:-rotate-1"
                  headingLevel="h2"
                />
                <PropertyListingCard
                  listing={listingCardFromDemo(heroListing)}
                  className="hidden sm:mt-12 sm:flex sm:rotate-1"
                  headingLevel="h2"
                />
              </div>
              <p className="relative mt-2 text-center text-micro text-ink-muted">
                Sample profile and listing — fictional
              </p>
            </div>
          </div>
        </section>

        {/* ---------------------------- Two ways in ---------------------------- */}
        <Section
          id="two-ways"
          eyebrow="Two ways in"
          title="Looking for people, a place, or both"
          intro="Discovering people and discovering rooms are separate on purpose. Liking a person and asking about a room are different things, so they work differently."
          className="border-t border-line bg-surface"
        >
          <div className="grid gap-6 md:grid-cols-2">
            <article className="rounded-xl border border-coral-200 bg-coral-50 p-6 md:p-8">
              <span className="inline-flex size-12 items-center justify-center rounded-full bg-coral-100 text-coral-700">
                <UsersRound aria-hidden="true" className="size-6" />
              </span>
              <h3 className="mt-5 text-heading font-semibold text-ink">Find your people</h3>
              <p className="mt-2 text-body-sm text-ink-muted">
                Browse people who are also looking for a home, or someone to fill a room in theirs.
                Say &ldquo;Interested&rdquo; or &ldquo;Not for me&rdquo; — when you&apos;re both
                interested, it&apos;s a match and you can chat.
              </p>
              <ul className="mt-5 space-y-2 text-body-sm text-ink">
                {[
                  "Students, professionals and people relocating",
                  "Lifestyle answers you control",
                  "Chat opens only after a mutual match",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <HeartHandshake
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-coral-600"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </article>
            <article className="rounded-xl border border-primary-200 bg-primary-50 p-6 md:p-8">
              <span className="inline-flex size-12 items-center justify-center rounded-full bg-primary-100 text-primary-700">
                <BedDouble aria-hidden="true" className="size-6" />
              </span>
              <h3 className="mt-5 text-heading font-semibold text-ink">Find a place</h3>
              <p className="mt-2 text-body-sm text-ink-muted">
                Browse rooms and flats from current flatmates, owners and authorised
                representatives. Save the ones you like and ask the provider about a room directly.
              </p>
              <ul className="mt-5 space-y-2 text-body-sm text-ink">
                {[
                  "Rent shown per person or total — always labelled",
                  "Deposit and charges listed separately",
                  "Availability dates that are reconfirmed",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <BedDouble
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-primary-600"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </article>
          </div>
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [
                "Tell us how you live",
                "Budget, areas, move-in date and everyday habits like sleep and cleanliness.",
              ],
              ["Discover", "Browse people and rooms that fit what you need."],
              [
                "Match or ask",
                "Match with people when you're both interested, or ask about a room.",
              ],
              ["Meet safely", "Video call first, then meet in a public place."],
            ].map(([title, body], index) => (
              <li key={title} className="border-t-2 border-primary-600 pt-4">
                <span className="text-caption font-bold text-primary-700">Step {index + 1}</span>
                <h3 className="mt-1 text-subheading font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-body-sm text-ink-muted">{body}</p>
              </li>
            ))}
          </ol>
        </Section>

        {/* --------------------------- Compatibility --------------------------- */}
        <Section
          id="compatibility"
          eyebrow="Lifestyle compatibility"
          title="A fit estimate you can actually read"
          intro="Instead of a mystery number, you see what lines up and what's worth talking about. It's a guide to start a conversation — not a promise about how living together will go."
        >
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <h3 className="text-subheading font-semibold text-ink">What it considers</h3>
              <ul className="mt-4 grid grid-cols-2 gap-3">
                {factors.map((factor) => (
                  <li
                    key={factor}
                    className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-body-sm font-medium text-ink"
                  >
                    <SlidersHorizontal
                      aria-hidden="true"
                      className="size-4 shrink-0 text-primary-600"
                    />
                    {compatibilityFactorLabel[factor]}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-body-sm text-ink-muted">
                Skipped questions don&apos;t count against you, and differences aren&apos;t treated
                as deal-breakers.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-5 shadow-sm sm:p-6">
              <h3 className="mb-4 text-subheading font-semibold text-ink">
                Example: you and {explainerPerson.displayName.split(" ")[0]}
              </h3>
              <CompatibilityBreakdown estimate={explainerPerson.compatibility} />
            </div>
          </div>
        </Section>

        {/* ---------------------------- Trust & safety ---------------------------- */}
        <Section
          id="safety"
          eyebrow="Trust & safety"
          title="Built around privacy and honest signals"
          intro="These are the principles the product is being built on. Some of the tools described here are still in development."
          className="border-t border-line bg-surface"
        >
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: <MapPin />,
                title: "Areas, not addresses",
                body: "Discovery shows an approximate area. Exact addresses are shared later, by the person who chooses to.",
              },
              {
                icon: <MessageCircle />,
                title: "Chat after a match",
                body: "Direct messages open only when you're both interested.",
              },
              {
                icon: <BadgeCheck />,
                title: "Badges that say what was checked",
                body: "A badge names the specific check and its date. No check can guarantee someone's behaviour.",
              },
              {
                icon: <Flag />,
                title: "Report and block",
                body: "Reports go to a moderation team, and blocking stops discovery and messages.",
              },
            ].map((item) => (
              <li key={item.title}>
                <span
                  aria-hidden="true"
                  className="inline-flex size-11 items-center justify-center rounded-lg bg-sage-100 text-sage-700 [&_svg]:size-5"
                >
                  {item.icon}
                </span>
                <h3 className="mt-4 text-subheading font-semibold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-body-sm text-ink-muted">{item.body}</p>
              </li>
            ))}
          </ul>
        </Section>

        {/* -------------------------------- CTA -------------------------------- */}
        <section aria-labelledby="cta-title" className="bg-primary-800">
          <div className="mx-auto flex max-w-content flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-10">
            <div>
              <h2 id="cta-title" className="font-display text-title font-semibold text-ink-inverse">
                Take a look around
              </h2>
              <p className="mt-2 max-w-xl text-body text-primary-100">
                Create a free account to try the early-access app with sample people and rooms.
              </p>
            </div>
            <ButtonLink
              href="/signup"
              size="lg"
              variant="accent"
              trailingIcon={<ArrowRight aria-hidden="true" className="size-5" />}
            >
              Create an account
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className="mx-auto grid max-w-content gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))] lg:px-10">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-body-sm text-ink-muted">{brand.tagline}</p>
          </div>
          <nav aria-labelledby="footer-explore">
            <h2 id="footer-explore" className="text-label font-semibold text-ink">
              Explore
            </h2>
            <ul className="mt-3 space-y-2 text-body-sm">
              {[
                ["/discover/roommates", "Discover roommates"],
                ["/discover/rooms", "Discover rooms"],
                ["/listings", "List a room"],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-ink-muted hover:text-ink hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-labelledby="footer-about">
            <h2 id="footer-about" className="text-label font-semibold text-ink">
              On this page
            </h2>
            <ul className="mt-3 space-y-2 text-body-sm">
              {[
                ["#two-ways", "How it works"],
                ["#compatibility", "Compatibility"],
                ["#safety", "Trust & safety"],
              ].map(([href, label]) => (
                <li key={href}>
                  <a href={href} className="text-ink-muted hover:text-ink hover:underline">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="border-t border-line">
          <p className="mx-auto max-w-content px-4 py-5 text-caption text-ink-muted sm:px-6 lg:px-10">
            {brand.name} is a working name. Early access — not a public service yet. All people and
            places shown in the app are fictional.
          </p>
        </div>
      </footer>
    </>
  );
}
