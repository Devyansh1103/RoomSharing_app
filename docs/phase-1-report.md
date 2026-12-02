# Phase 1 — UI/UX foundation: implementation report

Date: 2026-12-02 · Scope: frontend UI only. No backend, database, authentication or realtime.

## A. What was implemented

### Starting point (audit)

The repository contained only `Roommate_Matching_PRD.pdf`, `…_TRD.pdf` and `…_Knowledge_Base.pdf`, in one commit ("Stating Phase 0"). There was no code, no package manager setup, no lint or TypeScript configuration, and no Phase 0 notes. Nothing existing could be broken or reused.

To build Phase 1, a **minimal frontend baseline** was created following the TRD §2 recommendation:

- Next.js 16.4 + React 19.3 + TypeScript strict + Tailwind 4.3.
- ESLint (`eslint-config-next`) and Prettier.
- No backend layer of any kind.

This is recorded as **Proposed** in [decision-log.md](decision-log.md) (D1–D5). The three PDFs were not modified.

### Pages (all responsive, all using shared components)

| Route                         | Page               | Highlights                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                           | Landing            | Hero with the positioning line; separate "Find your people" and "Find a place" paths; 4-step how-it-works; readable compatibility example; trust-and-safety principles (worded as principles, with an "in development" note); CTA band; footer                                                |
| `/home`                       | Dashboard          | Greeting, profile completion, discovery shortcuts (people vs rooms), recent matches, suggested rooms, recommended next actions, safety reminder. New-user empty states via the preview persona switch                                                                                         |
| `/discover/roommates`         | Roommate discovery | One-at-a-time deck with **Interested / Not for me / View full profile** buttons plus optional drag/swipe (mouse and touch); "Browse all" grid; search; filters modal; session-choices panel with undo; profile detail modal with compatibility explanation                                    |
| `/discover/rooms`             | Room discovery     | Listing grid, search, room-type chips, "Saved" filter, sort; listing detail modal; **Ask about this room** inquiry modal; save/unsave (bookmark)                                                                                                                                              |
| `/matches`                    | Matches            | Mutual matches ("You both want to connect") with status, fit estimate, profile preview, link to the conversation, and an overflow menu (Unmatch/Report/Block marked later phase). **Room inquiries** in a separate tab                                                                        |
| `/messages`, `/messages/[id]` | Messages           | Two-pane from md up; list → conversation routing on mobile with a back link; day separators, bubbles, timestamps; safety banner; conversation-starter chips for empty chats; composer (Enter to send, Shift+Enter for a new line) that adds a clearly marked "Not sent — preview only" bubble |
| `/listings`                   | My listings        | One sample listing per lifecycle state (KB §12). Status tabs with counts; status badges with icon + text; reviewer note on the rejected listing; Edit and lifecycle actions as later-phase placeholders; "Create listing" modal outlining the future flow; status legend                      |
| `/profile`                    | My profile         | Identity, bio, interests, lifestyle answers with per-answer visibility, housing preferences, completion, verification status (all "Not started"). A **"How others see you"** tab shows only discovery-visible answers                                                                         |
| `/settings`                   | Settings           | Account, Privacy, Notifications, Safety and Preferences sections with in-page navigation; working-but-unsaved toggles; emergency note (112)                                                                                                                                                   |
| any unknown URL               | Not found          | Friendly 404                                                                                                                                                                                                                                                                                  |
| (app) `loading`, `error`      | —                  | Route-level loading skeleton and error boundary with retry                                                                                                                                                                                                                                    |

### Interactions that work (local UI only — nothing is saved or sent)

- **Navigation**
  - Sidebar, icon rail and mobile bottom bar, with `aria-current` active states.
  - Mobile account menu; skip link.
- **Roommate decisions**
  - Interested / Not for me via buttons, drag, or touch swipe.
  - Undo; "start over" when the deck is empty.
  - Toasts state "Preview only — not saved".
- **Rooms**
  - Save/unsave with `aria-pressed`.
  - Inquiry modal → "Preview send" → card shows "Inquiry drafted"; toast says it was not sent.
- **Overlays and controls**
  - Modals: Escape, backdrop click, close button, focus return, bottom sheet on mobile.
  - Dropdown menus: arrow keys, Home/End, Escape, outside click.
  - Tabs: arrow keys; segmented view toggle.
  - Search and filters over the sample data (client-side filtering, not the discovery engine).
- **Messaging:** typed messages appear marked "Not sent — preview only".
- **Preview controls**
  - Preview persona switch (returning vs new user), which drives the empty states across pages.
  - Later-phase placeholders are focusable, styled as unavailable, and explain themselves in a toast. No dead buttons.

### Placeholders (intentionally not functional)

- Sign-in and sign-up; profile editing.
- Photo upload — illustrated placeholders are used instead.
- Verification flows; listing create/edit/pause/archive/appeal.
- Unmatch, report and block; sending inquiries and messages.
- Saving settings; email and push channels.

### Reused or modified existing components

None existed. All components are new; see section C.

## B. Design system

See [design-system.md](design-system.md). It covers colour, typography, spacing, radius, shadows, breakpoints, motion, conventions and the component inventory.

## C. Route and component map

```
src/app/
├─ layout.tsx                 Root: fonts, metadata, skip link
├─ (marketing)/page.tsx       /            → features/landing/LandingPage
├─ (app)/layout.tsx           App shell: ToastProvider, DemoSessionProvider,
│                             SideNavigation | MobileTopBar | MobileBottomNav
│  ├─ home/                   /home        → HomeDashboard
│  ├─ discover/roommates/     /discover/roommates → DiscoverRoommates
│  ├─ discover/rooms/         /discover/rooms     → DiscoverRooms
│  ├─ matches/                /matches     → MatchesView
│  ├─ messages/layout.tsx     MessagesShell (list pane + outlet)
│  │  ├─ page.tsx             /messages    → NoConversationSelected
│  │  └─ [conversationId]/    /messages/:id → ConversationView (static params for sample ids)
│  ├─ listings/               /listings    → MyListings
│  ├─ profile/                /profile     → MyProfile
│  ├─ settings/               /settings    → SettingsView
│  ├─ loading.tsx / error.tsx LoadingState / ErrorState
└─ not-found.tsx              EmptyState
```

| Page               | Main components                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing            | `Logo`, `ButtonLink`, `RoommateProfileCard`, `PropertyListingCard`, `CompatibilityBreakdown`                                                                                                       |
| Home               | `PageHeader`, `DemoNotice`, `SectionHeader`, `Avatar`, `Badge`, `PropertyListingCard`, `ProfileCompletion`, `Card`, `EmptyState`, listing modals                                                   |
| Discover roommates | `SwipeDeck` → `RoommateProfileCard`, `SegmentedControl`, `Input`, `ResponsiveGrid`, `Modal` (filters: `Field`, `Select`, `RadioGroup`, `Checkbox`), `RoommateProfileDetail`, `IconButton`, `Toast` |
| Discover rooms     | `PropertyListingCard`, `ListingDetail`, inquiry `Modal` + `Textarea`, `Select`, chip toggles, `EmptyState`                                                                                         |
| Matches            | `Tabs`, `PortraitPlaceholder`, `CompatibilityRing`, `DropdownMenu`, `RoomIllustration`, `LocationDisplay`, `Badge`                                                                                 |
| Messages           | `MessagesShell`, `Avatar`, `DropdownMenu`, `IconButton`, `EmptyState`, `RoommateProfileDetail`                                                                                                     |
| My listings        | `Tabs`, `ListingStatusBadge`, `RoomIllustration`, `LaterPhaseButton`, `DropdownMenu`, `Modal`                                                                                                      |
| My profile         | `Tabs`, `Card`, `Badge`, `TagList`, `ProfileCompletion`, `RoommateProfileCard` (public preview)                                                                                                    |
| Settings           | `Card`, `Switch`, `RadioGroup`, `Checkbox`, `Select`, `Field`, `Divider`, `EmptyState`, `LaterPhaseButton`                                                                                         |

### Data seam for later phases

| What                    | Where                                                                                         | What happens later                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Domain types            | [`src/types/domain.ts`](../src/types/domain.ts)                                               | Mirror the TRD §5 proposed model. Money is in paise (TRD §6); locality is approximate only.                            |
| Sample data             | `src/data/demo/*`                                                                             | Every file is headed **SYNTHETIC SAMPLE DATA**. Only `features/*` and route files import it; components receive props. |
| Local interaction state | [`src/features/demo-session/demo-session.tsx`](../src/features/demo-session/demo-session.tsx) | Replace with API calls in Phase 2+.                                                                                    |

## D. Testing report

All commands were run on 2026-12-02 (Windows 11, Node 22.18.0, npm 10.9.3) against the final code.

| Command                                              | Executed                  | Result                                                                                                                       | Remaining issue                                              |
| ---------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `npm install`                                        | Yes                       | Installed, "found 0 vulnerabilities"                                                                                         | —                                                            |
| `npm run typecheck` (`next typegen && tsc --noEmit`) | Yes                       | Pass, no errors                                                                                                              | —                                                            |
| `npm run lint` (`eslint`)                            | Yes                       | Pass, no errors or warnings                                                                                                  | —                                                            |
| `npm run build` (`next build`)                       | Yes                       | Pass. 16 prerendered entries (pages + app icon); `/messages/[conversationId]` partially prerendered with 3 static sample IDs | Fetching the Google fonts needs network access at build time |
| `npm run format:check` (`prettier --check .`)        | Yes                       | Pass                                                                                                                         | —                                                            |
| Unit / e2e test suite                                | **Not run — none exists** | No test framework was set up in Phase 0, and none was added (see E)                                                          | Add Vitest + Playwright in a later phase (TRD §14)           |

### Browser verification

Run with the production build (`next start`), driven headlessly with Playwright-core against the installed Microsoft Edge. The scripts were kept outside the repo, in a temporary folder; they are not part of the project.

**Route × viewport sweep:** 11 routes × 5 widths (320, 375, 768, 1024, 1440). Checks performed:

- No horizontal overflow.
- Exactly one visible `h1` per page.
- No unlabelled buttons, no images without `alt`.
- No buttons rendered shorter than intended.
- No console errors or warnings, no page errors.

**Final result: no issues.** The only console entry is the expected 404 status on the deliberate not-found route.

Issues the sweep found and that were fixed:

- Landing header overflowed by 24px at 320px.
- Settings section nav overflowed at 320/375px: a grid without `grid-cols-1`.
- `/favicon.ico` returned 404; an app icon was added.
- Listing-card action buttons collapsed to about 24px tall at every width: `flex-1` in a column layout.

**Interaction suite:** 23 checks, **23 pass**, no runtime errors. Covered:

- Skip link and active navigation state.
- Interested button and undo.
- Mouse drag above and below the swipe threshold.
- Touch swipe on a 375px touch viewport.
- Profile modal: Escape closes it and focus returns to the trigger.
- Filters applying to the sample data.
- Save toggle (`aria-pressed`).
- Inquiry preview send.
- Switching from the details modal to the inquiry modal.
- Navigating away with a modal open does not leave the next page inert.
- Menu keyboard navigation and focus return.
- Tabs with arrow keys.
- Message send preview.
- Placeholder explaining itself.
- Public profile preview hiding match-only and private answers.
- Persona switch to new-user empty states.
- Mobile: bottom nav, account menu, list → conversation → back, composer not overlapping the bottom nav.

Product bugs this suite caught and that were fixed:

- **Touch swipe was cancelled by the browser.** `touch-action` is only resolved up to the nearest scroll container, and both the card and its line-clamped bio are `overflow: hidden`. Fix: apply `pan-y` to the card's descendants.
- A cancelled gesture could still record a decision; `pointercancel` is now a pure reset.

**Not verified:**

- Real iOS/Android devices or Safari/Firefox — only the Chromium-based Edge engine was tested.
- Screen readers — semantics were checked in code and through accessible-name queries, not with NVDA/VoiceOver.
- Colour contrast with a dedicated tool — key pairs were calculated by hand (see design-system).

## E. Pending work

### Known UI limitations

- Photos are illustrations; there is no image gallery in the listing detail.
- The landing hero cards are fairly tight at 1024–1280px.
- The mobile bottom nav stays visible inside a conversation; a full-screen chat may be preferable.
- Search and filters are client-side over sample data only; there is no pagination or infinite loading.
- Sorting by rent is deliberately absent, because per-person and total rents can't be compared honestly without a rule.
- The deck tip text about dragging also shows on desktop.

### Unresolved decisions (see the decision log)

- Product name and branding.
- Age vs age band.
- Gender and other sensitive filters (needs legal review).
- Compatibility tier thresholds and rounding.
- Whether inquiries keep sharing the Matches page.
- Backend framework (affects repo layout, D5).
- Whether to adopt a component library.

### Missing assets

- Final logo and brand.
- Real photography, or moderated user photos.
- Illustration set beyond the 4 room variants.
- Social/OG image.
- Legal pages (terms, privacy) linked from the footer.

### Deferred to later phases (PRD/TRD scope)

- Signup/login, sessions, OTP, email verification.
- Persistent profiles and preferences.
- Image upload and moderation.
- Matching engine.
- Persistent likes, passes and saves; real mutual matches.
- Realtime chat.
- Listing CRUD and inquiries.
- Report, block and unmatch.
- Identity and property verification.
- Notifications.
- Admin moderation.
- Automated tests.
- Deployment.

## F. Phase 2 readiness (authentication and user management)

**Ready, with the conditions below.**

What is in place:

- The app shell, navigation and page structure are stable.
- Settings → Account already has the slots for email, phone, password, devices and account deletion.
- Profile and completion components consume typed props, so they can accept real data.
- Forms have accessible field, error and helper patterns (`Field` with an error `role="alert"`).
- Marketing and app routes are separated by route groups, so an auth guard or `proxy` can wrap `(app)` without touching pages.

Before or at the start of Phase 2:

1. **Confirm D1–D5.** In particular, choose the backend (NestJS vs Next API). If NestJS is chosen, move this app to `apps/web` first.
2. **Add a test setup** (Vitest for units, Playwright for e2e). TRD §14 expects it, and none exists.
3. **Build the missing auth screens:** sign-up, login, verification, age/consent — new routes in a new `(auth)` group using the existing primitives.
4. **Replace `demoCurrentUser` and `DemoSessionProvider` usage** with real session data, page by page. Remove the preview notices as each page goes live.
5. **Mind `cacheComponents`:** reading cookies or session data needs Suspense boundaries. See `node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md`.

Phase 2 has **not** been started.
