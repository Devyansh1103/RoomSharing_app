import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, testImage, trackErrors } from "./support";

/**
 * Stands in for a moderator (there is no admin UI in this phase) by running the dev-only
 * script against the e2e server's local database (see scripts/e2e-server.mjs and
 * scripts/local-postgres.mjs for the local-only credentials).
 */
function moderate(listingId: string, decision: "approve" | "reject", reason?: string) {
  const port = Number(process.env.E2E_PG_PORT ?? 54330);
  return execFileSync(
    process.execPath,
    ["scripts/dev-moderate-listing.mjs", listingId, decision, ...(reason ? [reason] : [])],
    {
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: `postgresql://roomsharing:roomsharing-local@127.0.0.1:${port}/roomsharing_e2e`,
      },
      encoding: "utf8",
    },
  ).trim();
}

test.beforeEach(async ({ page }, testInfo) => {
  await isolateClient(page, 200 + testInfo.title.length + testInfo.retry);
});

const COMPLETE = {
  listingType: "PRIVATE_ROOM",
  providerRole: "OWNER",
  title: "Sunny room in a quiet flat",
  description: "A bright, airy room with a balcony, ten minutes on foot from the metro.",
  region: "karnataka",
  city: "Bengaluru",
  locality: "Indiranagar",
  rentMinor: 1_800_000,
  rentBasis: "PER_PERSON",
  depositMinor: 3_600_000,
  maintenance: "INCLUDED",
  utilities: "SEPARATE",
  propertyType: "APARTMENT",
  furnishing: "FURNISHED",
  bedrooms: 3,
  bathrooms: 2,
  maxOccupants: 3,
  currentOccupants: 1,
  availableRooms: 1,
  availability: "IMMEDIATE",
};

async function createListingViaApi(page: Page, details: Record<string, unknown> = COMPLETE) {
  const response = await page.request.post("/api/listings", { data: { details } });
  if (response.status() !== 201) throw new Error(`create listing: ${response.status()}`);
  return (await response.json()).listing as { id: string; version: number };
}

async function addPhotoViaApi(page: Page, listingId: string) {
  const response = await page.request.post(`/api/listings/${listingId}/photos?category=BEDROOM`, {
    data: await testImage("jpeg"),
    headers: { "Content-Type": "image/jpeg" },
  });
  if (response.status() !== 201) throw new Error(`add photo: ${response.status()}`);
}

async function liveListing(page: Page) {
  const listing = await createListingViaApi(page);
  await addPhotoViaApi(page, listing.id);
  const submitted = await page.request.post(`/api/listings/${listing.id}/submit`, {
    data: { confirmAuthority: true },
  });
  expect(submitted.status()).toBe(200);
  expect(moderate(listing.id, "approve")).toBe("Listing is now ACTIVE.");
  return listing;
}

const nav = (page: Page, title: string) =>
  page
    .getByRole("navigation", { name: "Listing sections" })
    .getByRole("button", { name: new RegExp(title) });
const field = (page: Page, key: string) => page.locator(`[data-field="${key}"]`);
const status = (page: Page, label: string) =>
  page.getByRole("main").getByText(label, { exact: true }).first();

test("creating a listing needs a profile first", async ({ page }) => {
  await signUp(page);
  await page.goto("/listings");
  await expect(page.getByRole("heading", { name: "You haven't listed a place yet" })).toBeVisible();
  await page.goto("/listings/new");
  await page.waitForURL("**/profile/setup");
});

test("owner: create, validate, save, photos, submit, review, pause, resume, archive, restore", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await signUp(page);
  await createProfileViaApi(page);

  // Empty dashboard → create.
  await page.goto("/listings");
  await page.getByRole("link", { name: "Create listing" }).first().click();
  await page.waitForURL("**/listings/new");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByText("Choose what you're listing.")).toBeVisible();
  await page.getByRole("radio", { name: /Private room/ }).check();
  await page.getByRole("button", { name: "Create draft" }).click();
  await page.waitForURL(/\/listings\/[0-9a-f-]+\/edit$/);
  const listingId = page.url().split("/").at(-2)!;

  // Basics, with a contact-details rule caught before saving.
  await page.getByRole("radio", { name: "I own this place" }).check();
  await page.getByLabel("Title", { exact: true }).fill("Room for rent call 98765 43210");
  await page
    .getByLabel("Description", { exact: true })
    .fill("A bright, airy room with a balcony, ten minutes on foot from the metro.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(field(page, "title").getByRole("alert")).toContainText("phone numbers");
  await page.getByLabel("Title", { exact: true }).fill("Sunny room in a quiet flat");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("button", { name: "All changes saved" })).toBeVisible();

  // Location (area only).
  await nav(page, "Location").click();
  await page.getByLabel("State or union territory").selectOption("karnataka");
  await page.getByLabel("City", { exact: true }).fill("Bengaluru");
  await page.getByLabel("Locality or neighbourhood").fill("Indiranagar");

  // Rent and charges.
  await nav(page, "Rent and charges").click();
  await page.getByLabel("Monthly rent").fill("18000");
  await page.getByLabel("Security deposit").fill("36000");
  await field(page, "maintenance").getByRole("radio", { name: "Included in the rent" }).check();
  await field(page, "utilities").getByRole("radio", { name: "Paid separately" }).check();

  // Rooms: an impossible combination is caught on save.
  await nav(page, "Rooms and occupancy").click();
  await page.getByRole("radio", { name: "Apartment or flat" }).check();
  await page.getByRole("radio", { name: "Furnished", exact: true }).check();
  await page.getByLabel("Bedrooms in the whole place").fill("3");
  await page.getByLabel("Bathrooms").fill("2");
  await page.getByLabel("People the whole place can house").fill("3");
  await page.getByLabel("People living there now").fill("1");
  await page.getByLabel("Rooms available").fill("5");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(field(page, "availableRooms").getByRole("alert")).toBeVisible();
  await page.getByLabel("Rooms available").fill("1");

  // Amenities, a house rule, availability.
  await nav(page, "Amenities").click();
  await page.getByRole("button", { name: "Wi-Fi" }).click();
  await expect(page.getByRole("button", { name: "Wi-Fi" })).toHaveAttribute("aria-pressed", "true");
  await nav(page, "House rules").click();
  await page.getByLabel("Smoking").selectOption("NOT_ALLOWED");
  await nav(page, "Availability").click();
  await page.getByRole("radio", { name: "Available now" }).check();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("button", { name: "All changes saved" })).toBeVisible();

  // Review lists the missing photo; submit is disabled until it's added.
  await nav(page, "Review and submit").click();
  await expect(page.getByTestId("submission-checklist")).toContainText("Add at least one photo.");
  await expect(page.getByRole("button", { name: "Submit for review" })).toBeDisabled();

  // Photos: two uploads, then the second becomes the cover.
  await nav(page, "Photos").click();
  await page.getByLabel("Choose photos to upload").setInputFiles([
    { name: "room.jpg", mimeType: "image/jpeg", buffer: await testImage("jpeg") },
    { name: "kitchen.png", mimeType: "image/png", buffer: await testImage("png", 800, 600) },
  ]);
  const photos = page.getByRole("list", { name: "Photos, in order" }).getByRole("listitem");
  await expect(photos).toHaveCount(2);
  const second = await photos.nth(1).getAttribute("data-photo-id");
  await photos
    .nth(1)
    .getByRole("button", { name: /Make cover/ })
    .click();
  await expect(photos.first()).toHaveAttribute("data-photo-id", second!);
  await expect(photos.first().getByText("Cover")).toBeVisible();

  // Review → submit with the authority confirmation.
  await nav(page, "Review and submit").click();
  await expect(page.getByTestId("submission-checklist")).toContainText("Ready to submit");
  await expect(page.getByRole("heading", { name: "Sunny room in a quiet flat" })).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Submit for review" }).click();
  await expect(dialog.getByText("Please confirm this to submit the listing.")).toBeVisible();
  await dialog.getByLabel(/I own this place, or I'm allowed to list it/).check();
  await dialog.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL(`**/listings/${listingId}`);
  await expect(status(page, "Pending review")).toBeVisible();
  await expect(page.getByRole("link", { name: /Edit listing|Continue editing/ })).toHaveCount(0);

  // A moderator approves it (dev stand-in; no admin UI in this phase).
  expect(moderate(listingId, "approve")).toBe("Listing is now ACTIVE.");
  await page.reload();
  await expect(status(page, "Active")).toBeVisible();
  await expect(page.getByText("2 (2 approved)")).toBeVisible();

  // Pause → resume → confirm availability → archive → restore.
  await page.getByRole("button", { name: "Pause listing" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Pause listing" }).click();
  await expect(status(page, "Paused")).toBeVisible();
  await page.getByRole("button", { name: "Resume listing" }).click();
  await expect(status(page, "Active")).toBeVisible();
  await page.getByRole("button", { name: "Confirm it's still available" }).click();
  await expect(page.getByText("Availability confirmed").first()).toBeVisible();
  await page.getByRole("button", { name: "Archive listing" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive listing" }).click();
  await expect(status(page, "Archived")).toBeVisible();
  await page.getByRole("button", { name: "Move back to drafts" }).click();
  await expect(status(page, "Draft")).toBeVisible();

  // The dashboard reflects the real state.
  await page.goto("/listings");
  const row = page.locator(`[data-listing-id="${listingId}"]`);
  await expect(row.getByRole("heading", { name: "Sunny room in a quiet flat" })).toBeVisible();
  await expect(row.getByText("Draft", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: /Archived/ }).click();
  await expect(page.getByText("You have no listings that are archived.")).toBeVisible();

  expect(errors).toEqual([]);
});

test("editing a live listing asks first and sends it back for review", async ({ page }) => {
  await signUp(page);
  await createProfileViaApi(page);
  const listing = await liveListing(page);

  await page.goto(`/listings/${listing.id}/edit`);
  await expect(page.getByText(/This listing is live/)).toBeVisible();
  await page.getByLabel("Title", { exact: true }).fill("Sunny room with a balcony");
  await page.getByRole("button", { name: "Save changes" }).click();
  const dialog = page.getByRole("dialog", { name: "Send your changes for review?" });
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Save changes" }).click();
  await dialog.getByRole("button", { name: "Save and send for review" }).click();
  await page.waitForURL(`**/listings/${listing.id}`);
  await expect(status(page, "Pending review")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Sunny room with a balcony" }).first(),
  ).toBeVisible();
});

test("a draft that was never submitted can be deleted from the dashboard", async ({ page }) => {
  await signUp(page);
  await createProfileViaApi(page);
  await createListingViaApi(page, { listingType: "SHARED_ROOM", title: "Bed in a shared room" });

  await page.goto("/listings");
  await page.getByRole("button", { name: /More actions for Bed in a shared room/ }).click();
  await page.getByRole("menuitem", { name: "Delete draft" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByRole("heading", { name: "You haven't listed a place yet" })).toBeVisible();
});

test("other members can't open, edit or change someone else's listing", async ({
  page,
  browser,
}) => {
  await signUp(page);
  await createProfileViaApi(page);
  const draft = await createListingViaApi(page);
  const live = await liveListing(page);

  const context = await browser.newContext();
  const other = await context.newPage();
  await isolateClient(other, 249);
  await signUp(other, "Arjun Rao");
  await createProfileViaApi(other, { displayName: "Arjun" });

  for (const id of [draft.id, live.id]) {
    await other.goto(`/listings/${id}`);
    await expect(other.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
    await other.goto(`/listings/${id}/edit`);
    await expect(other.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
    const patch = await other.request.patch(`/api/listings/${id}`, {
      data: { version: 1, details: { title: "Taken over by someone else" } },
    });
    expect(patch.status()).toBe(404);
    expect((await other.request.post(`/api/listings/${id}/archive`, { data: {} })).status()).toBe(
      404,
    );
  }
  // The draft stays private; the approved listing has a public view without owner data.
  expect((await other.request.get(`/api/listings/${draft.id}`)).status()).toBe(404);
  const publicView = await other.request.get(`/api/listings/${live.id}`);
  expect(publicView.status()).toBe(200);
  const body = await publicView.json();
  expect(body.view).toBe("public");
  expect(JSON.stringify(body)).not.toMatch(/ownerUserId|version|rejectionReason|submittedAt/);
  await context.close();
});

test.describe("mobile @mobile", () => {
  test("listing pages fit a phone screen", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    const listing = await createListingViaApi(page);
    await addPhotoViaApi(page, listing.id);
    const fits = async (label: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, label).toBeLessThanOrEqual(0);
    };
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto("/listings");
      await expect(page.getByRole("heading", { name: "Sunny room in a quiet flat" })).toBeVisible();
      await fits(`dashboard @${width}`);
      await page.goto(`/listings/${listing.id}`);
      await expect(page.getByRole("heading", { name: "What happens next" })).toBeVisible();
      await fits(`manage @${width}`);
      await page.goto(`/listings/${listing.id}/edit`);
      for (const section of [
        "Basics",
        "Rent and charges",
        "Rooms and occupancy",
        "Photos",
        "Review",
      ]) {
        await nav(page, section).click();
        await fits(`${section} @${width}`);
      }
    }
  });
});
