# Design system — Phase 1

All tokens live in one place: [`src/app/globals.css`](../src/app/globals.css), declared with Tailwind CSS v4 `@theme`. Tailwind's default colour and font-size palettes are **reset**, so only the tokens below can be used (`bg-primary-600`, `text-heading`, and so on). Adding a raw hex value to a component should be treated as a review failure.

Status: **proposed**. The palette and type follow the Phase 1 brief. Final branding is still an open decision (PRD §15).

## 1. Colour

### Brand

| Token              | Hex                   | Use                                                                                                                                                    |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `primary-50 … 900` | `#eef6f4` → `#10302c` | Deep teal / forest green. **600** (`#23655b`) is the default action colour: 6.8:1 on white. Room/listing identity.                                     |
| `sage-50 … 700`    | `#f3f6f1` → `#455940` | Muted sage. Lifestyle tags, quiet emphasis, safety panels.                                                                                             |
| `coral-50 … 800`   | `#fdf1ec` → `#6f3018` | Warm coral accent. Reserved for **people**: "Interested", matches, the person card label. **600** (`#b8502f`) is 4.97:1 on white for text and buttons. |

### Neutrals (warm)

| Token                  | Hex                   | Use                                                                 |
| ---------------------- | --------------------- | ------------------------------------------------------------------- |
| `canvas`               | `#faf7f2`             | Page background (warm off-white)                                    |
| `surface`              | `#ffffff`             | Cards, panels, inputs                                               |
| `surface-muted`        | `#f4efe7`             | Hover fills, subtle sections                                        |
| `surface-sunken`       | `#ece5da`             | Tracks, skeletons                                                   |
| `ink`                  | `#1f2523`             | Primary text                                                        |
| `ink-muted`            | `#59625f`             | Secondary text (≈5.7:1 on canvas)                                   |
| `ink-subtle`           | `#7b8380`             | **Icons and placeholders only.** Below 4.5:1, so not for body text. |
| `ink-inverse`          | `#ffffff`             | Text on dark or brand fills                                         |
| `line` / `line-strong` | `#e5dfd5` / `#cfc7ba` | Borders, dividers, input outlines                                   |

### Status

`success`, `warning`, `danger` and `info` each come in `50` (background), `200` (border), `600` (icon/fill) and `700` (text).

### State conventions

| State                     | Treatment                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| Hover                     | One step darker fill (`primary-600 → 700`) or a `surface-muted` fill for neutral controls            |
| Active / pressed          | Two steps darker (`→ 800`), or `surface-sunken`                                                      |
| Focus                     | Global `:focus-visible` → 2px `primary-600` outline with 2px offset, the same everywhere             |
| Selected                  | `primary-50` fill + `primary-600` border/underline + `aria-selected`/`aria-pressed`/`aria-current`   |
| Disabled                  | `opacity-50` + `cursor-not-allowed` (native `disabled`)                                              |
| Unavailable (later phase) | `aria-disabled="true"`, `opacity-60`, still focusable, and explains itself in a toast when activated |

Status is never shown by colour alone. Badges always carry text, and listing statuses also carry an icon.

## 2. Typography

- **Figtree** (UI sans) for everything by default.
- **Fraunces** (display serif) for page titles, the hero and a few section titles only.
- Both are loaded with `next/font/google` and self-hosted at build time.

| Token             | Size / line-height | Use                                        |
| ----------------- | ------------------ | ------------------------------------------ |
| `text-display-lg` | 56px / 1.03        | Landing hero (md+)                         |
| `text-display`    | 38px / 1.08        | Landing hero (mobile)                      |
| `text-title-lg`   | 34px / 1.12        | Page `h1` (md+)                            |
| `text-title`      | 28px / 1.15        | Page `h1` (mobile), landing section titles |
| `text-heading`    | 20px / 1.3         | Section `h2`, modal titles                 |
| `text-subheading` | 17px / 1.35        | Card titles, sub-sections                  |
| `text-body`       | 16px / 1.55        | Body copy                                  |
| `text-body-sm`    | 15px / 1.5         | Dense body copy, card text, buttons (md)   |
| `text-label`      | 14px / 1.35        | Form labels, nav, tabs, small buttons      |
| `text-caption`    | 13px / 1.4         | Helper text, meta information              |
| `text-micro`      | 12px / 1.3         | Badges, timestamps, bottom-nav labels      |

Weights: 400 for body, 500 for emphasis in lists, 600 for headings, labels and buttons, 700 only for prices and counts.

## 3. Spacing, radius, elevation, layout

- **Spacing:** Tailwind's 4px base. The rhythm used is 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 64.
  - Card padding: 16px (compact) or 20–24px (feature).
  - Page gutters: 16px → 24px (sm) → 40px (lg).
  - Vertical page padding: 24px → 32px (md).
- **Radius:**

  | Token  | Value | Use                                   |
  | ------ | ----- | ------------------------------------- |
  | `xs`   | 4px   |                                       |
  | `sm`   | 6px   |                                       |
  | `md`   | 10px  | Small buttons, menu items             |
  | `lg`   | 14px  | Buttons, inputs                       |
  | `xl`   | 20px  | Cards, modals                         |
  | `2xl`  | 28px  |                                       |
  | `full` | —     | Badges, avatars, chips, swipe actions |

- **Elevation:** warm-tinted shadows.

  | Token       | Use                    |
  | ----------- | ---------------------- |
  | `shadow-xs` | Resting cards, buttons |
  | `shadow-sm` | Discovery cards        |
  | `shadow-md` | Menus, tooltips        |
  | `shadow-lg` | Modals, toasts         |

- **Containers:**

  | Token           | Width | Use                   |
  | --------------- | ----- | --------------------- |
  | `max-w-content` | 76rem | App and landing pages |
  | `max-w-narrow`  | 56rem |                       |
  | `max-w-prose`   | 42rem | Running text          |

- **App chrome variables:** `--chrome-top` and `--chrome-bottom` hold the mobile top-bar and bottom-nav heights. Both are 0 from md up. The `h-app-view` utility uses them to size full-height views such as Messages without overlapping the navigation.

## 4. Breakpoints (Tailwind defaults)

| Name | Min width | Layout behaviour                                                                |
| ---- | --------- | ------------------------------------------------------------------------------- |
| base | 0         | Top bar + 5-item bottom nav; single-column content; modals become bottom sheets |
| `sm` | 640px     | Two-column card grids; centred modals                                           |
| `md` | 768px     | **Icon rail** replaces the bottom bar; Messages becomes two-pane                |
| `lg` | 1024px    | **Full sidebar** with grouped navigation; dashboard side column                 |
| `xl` | 1280px    | Three-column card grids                                                         |

Cards also use **container queries** (`@container`): their action rows reflow based on the card's own width, not the viewport's. This is how the same card works in a 3-column grid, a sidebar and a modal.

Verified widths: 320, 375, 768, 1024 and 1440px (see the testing report).

## 5. Motion

- Motion is limited to short colour/transform transitions (150–220ms), a toast entrance and the swipe drag.
- `prefers-reduced-motion: reduce` disables animations and transitions globally.

## 6. Component conventions

- **Folders:**

  | Folder                | Contents                                         |
  | --------------------- | ------------------------------------------------ |
  | `components/ui`       | Generic primitives                               |
  | `components/layout`   | App shell and page scaffolding                   |
  | `components/product`  | Domain components                                |
  | `components/feedback` | Empty, loading and error states; preview notices |
  | `features/*`          | Page-level client compositions                   |
  | `data/demo`           | Synthetic data only                              |

- **Data flow:** components receive data through props and never import `data/demo`. Only `features/*` (and route files) do.
- **Styling:** variants are explicit props (`variant`, `size`, `tone`), not `className` overrides. The project deliberately has no `tailwind-merge`, so a `className` must never fight a component's own classes (for example `px-3` against a size's `px-4`). Use `className` only for layout: margins, grid placement, width.
- **Accessibility:**
  - Every icon-only control needs a `label`.
  - Every page renders exactly one `h1` (via `PageHeader`, or explicitly).
  - Use native elements where they exist: `<dialog>` for modals, `<select>`, radios, checkboxes, `<details>`.
- **People vs rooms:** person UI is portrait-led with coral accents, a "Person" label, and Interested / Not for me. Listing UI is image-led with teal accents, a "Room listing" label, rent first, Save (bookmark) and "Ask about this room". Never put a heart or "match" on a listing.
- **Copy:** follows the KB §17 glossary — Interested, Not for me, "You both want to connect", "Ask about this room", the safety reminder.
- **Activity-aware UI:** with `cacheComponents`, Next.js keeps hidden routes mounted.
  - Menus close themselves on hide (`useResetOnHide`).
  - `Modal` closes the native dialog on hide, so the page never becomes inert, and re-opens it on return.

### Component inventory

| Layer      | Components                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui`       | `Button`, `ButtonLink`, `IconButton`, `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Switch` (toggle), `Badge`, `Avatar`, `Tooltip`, `Divider`, `Modal`, `DropdownMenu`, `Tabs`, `SegmentedControl`, `Toast`/`useToast`, `Meter`, `Card`                                                                                                                             |
| `layout`   | `SideNavigation` (rail + sidebar), `MobileTopBar`, `MobileBottomNav`, `PageContainer`, `PageHeader`, `SectionHeader`, `ResponsiveGrid`, `Logo`/`LogoMark`, `nav-config`                                                                                                                                                                                                                  |
| `product`  | `RoommateProfileCard`, `RoommateProfileDetail`, `PropertyListingCard`, `ListingDetail`, `CompatibilityRing`, `CompatibilityBreakdown`, `LifestyleTag`, `InterestTag`, `TagList`, `LocationDisplay`, `BudgetDisplay`, `RentDisplay`, `MoveInDisplay`, `VerificationBadges`, `VerificationExplainer`, `ListingStatusBadge`, `ProfileCompletion`, `PortraitPlaceholder`, `RoomIllustration` |
| `feedback` | `EmptyState`, `LoadingState`/`Skeleton`, `ErrorState`, `DemoNotice`, `LaterPhaseButton`                                                                                                                                                                                                                                                                                                  |
