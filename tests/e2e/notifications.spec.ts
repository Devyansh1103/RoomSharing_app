import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, testImage, trackErrors } from "./support";

/**
 * Phase 11 notifications, end to end, with real browser sessions: a mutual match reaches the first
 * liker live (badge and pop-up) and opens the match; an inquiry appears live in the owner's
 * notification center and opens the inquiry; settings save and survive a reload; email and browser
 * push say they aren't available when they aren't configured (as in this test server), without
 * ever asking for browser permission; someone else's notification isn't available; the bell works
 * on a phone.
 */

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 40 + testInfo.title.length + salt);
});

function uniqueCity() {
  const letters = Array.from({ length: 7 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  return `Ntf${letters}`;
}

async function setUpPreferences(page: Page, city: string) {
  const housing = await page.request.post("/api/housing-preferences", {
    data: {
      answers: {
        context: "SEEKING_PLACE",
        location: { region: "karnataka", city, localities: ["Koramangala"] },
        rent: { min: 1_000_000, max: 2_000_000, basis: "PER_PERSON" },
        leaseDuration: "M6_12",
      },
    },
  });
  expect(housing.status()).toBe(201);
  const lifestyle = await page.request.post("/api/lifestyle", {
    data: {
      answers: {
        sleepSchedule: "EARLY_BIRD",
        cleaningFrequency: "WEEKLY",
        noiseTolerance: "MOSTLY_QUIET",
        socialPreference: "BALANCED",
      },
    },
  });
  expect(lifestyle.status()).toBe(201);
}

/** A member with a profile in their own browser context; `city` also makes them matchable. */
async function member(browser: Browser, name: string, city?: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 140 + salt);
  await signUp(page, `${name} Test`);
  const profile = await createProfileViaApi(page, { displayName: name });
  if (city) await setUpPreferences(page, city);
  return { context, page, profileId: profile.id };
}

type Member = Awaited<ReturnType<typeof member>>;

async function like(who: Member, other: Member) {
  const r = await who.page.request.post(`/api/discovery/roommates/${other.profileId}/action`, {
    data: { action: "LIKE" },
  });
  expect(r.status()).toBe(200);
  return (await r.json()).match as { id: string } | null;
}

function approve(listingId: string) {
  const port = Number(process.env.E2E_PG_PORT ?? 54330);
  return execFileSync(
    process.execPath,
    ["scripts/dev-moderate-listing.mjs", listingId, "approve"],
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

async function liveListing(host: Page, title: string) {
  const created = await host.request.post("/api/listings", {
    data: {
      details: {
        listingType: "PRIVATE_ROOM",
        providerRole: "OWNER",
        title,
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
      },
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()).listing as { id: string };
  const photo = await host.request.post(`/api/listings/${id}/photos?category=BEDROOM`, {
    data: await testImage("jpeg"),
    headers: { "Content-Type": "image/jpeg" },
  });
  expect(photo.status()).toBe(201);
  const submitted = await host.request.post(`/api/listings/${id}/submit`, {
    data: { confirmAuthority: true },
  });
  expect(submitted.status()).toBe(200);
  expect(approve(id)).toBe("Listing is now ACTIVE.");
  return id;
}

const sidebarLink = (page: Page) =>
  page
    .getByRole("navigation", { name: "Main" })
    .first()
    .getByRole("link", { name: /^Notifications/ });

test("a new match reaches the first liker live: badge, pop-up, and it opens the match", async ({
  browser,
}) => {
  const city = uniqueCity();
  const ben = await member(browser, "Ben", city);
  const asha = await member(browser, "Asha", city);
  const errors = [...trackErrors(ben.page), ...trackErrors(asha.page)];

  await ben.page.goto("/home");
  await expect(sidebarLink(ben.page)).not.toContainText("unread");

  // Ben likes first (nothing for anyone), then Asha completes the match.
  expect(await like(ben, asha)).toBeNull();
  const match = await like(asha, ben);
  expect(match).not.toBeNull();

  // Ben, who isn't looking: a live pop-up and badge, without reloading.
  const toast = ben.page.getByRole("status").filter({ hasText: "You matched with Asha" });
  await expect(toast).toBeVisible();
  await expect(sidebarLink(ben.page)).toContainText("1 unread");

  await toast.getByRole("link", { name: "View" }).click();
  await expect(ben.page).toHaveURL(new RegExp(`/matches/${match!.id}$`));
  await expect(sidebarLink(ben.page)).not.toContainText("unread");

  // In the notification center it's there, read; Asha's own copy is history, already read.
  await ben.page.goto("/notifications");
  const list = ben.page.getByRole("list", { name: "Notifications" });
  await expect(list.getByRole("link", { name: /You matched with Asha/ })).toBeVisible();
  await expect(list.getByText("Unread")).toHaveCount(0);
  await expect(ben.page.getByRole("button", { name: "Mark all as read" })).toBeDisabled();

  await asha.page.goto("/notifications");
  await expect(
    asha.page
      .getByRole("list", { name: "Notifications" })
      .getByRole("link", { name: /You matched with Ben/ }),
  ).toBeVisible();
  await expect(sidebarLink(asha.page)).not.toContainText("unread");

  expect(errors).toEqual([]);
  await ben.context.close();
  await asha.context.close();
});

test("an inquiry appears live in the owner's notification center and opens it", async ({
  browser,
}) => {
  const host = await member(browser, "Hema");
  const seeker = await member(browser, "Sana");
  const errors = [...trackErrors(host.page), ...trackErrors(seeker.page)];
  const listingId = await liveListing(host.page, "Balcony room near the metro");

  // Approval was a notification too.
  await host.page.goto("/notifications");
  const list = host.page.getByRole("list", { name: "Notifications" });
  await expect(list.getByRole("link", { name: /Your listing has been approved/ })).toBeVisible();

  const sent = await seeker.page.request.post(`/api/listings/${listingId}/inquiries`, {
    data: { message: "Hello! I work nearby and keep a tidy kitchen." },
  });
  expect(sent.status()).toBe(201);
  const inquiryId = ((await sent.json()).inquiry as { id: string }).id;

  // Live, at the top, unread — and without the introduction text.
  const row = list.getByRole("link", { name: /New inquiry about “Balcony room near the metro”/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Sana asked about your room.");
  await expect(row).toContainText("Unread");
  await expect(list).not.toContainText("tidy kitchen");
  // No pop-up on the notifications page itself.
  await expect(host.page.getByRole("status").filter({ hasText: "New inquiry" })).toHaveCount(0);

  await row.click();
  await expect(host.page).toHaveURL(new RegExp(`/inquiries/${inquiryId}$`));

  // Back in the list: read. "Mark all as read" clears the approval too.
  await host.page.goto("/notifications");
  await expect(list.getByText("Unread")).toHaveCount(1);
  await host.page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(list.getByText("Unread")).toHaveCount(0);
  await expect(sidebarLink(host.page)).not.toContainText("unread");

  expect(errors).toEqual([]);
  await host.context.close();
  await seeker.context.close();
});

test("settings save and survive a reload; email and push say they aren't available", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await signUp(page, "Nila Test");
  await page.goto("/settings#notifications");

  const messages = page.getByRole("switch", { name: "Messages" });
  await expect(messages).toHaveAttribute("aria-checked", "true");
  await messages.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Notification settings saved" }),
  ).toBeVisible();
  await expect(messages).toHaveAttribute("aria-checked", "false");

  await page.reload();
  await expect(page.getByRole("switch", { name: "Messages" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(page.getByRole("switch", { name: "New roommate matches" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // This test server has no email provider and no VAPID keys.
  await expect(page.getByRole("switch", { name: "Email" })).toBeDisabled();
  await expect(page.getByText("Email notifications aren't available yet.")).toBeVisible();
  await expect(page.getByText("Browser notifications aren't available yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn on" })).toHaveCount(0);
  // Nothing asked for browser permission or registered a service worker.
  expect(await page.evaluate(() => Notification.permission)).toBe("default");
  expect(
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)),
  ).toBe(0);

  expect(errors).toEqual([]);
});

test("someone else's notification, or an unknown one, isn't available", async ({
  page,
  browser,
}) => {
  const city = uniqueCity();
  const a = await member(browser, "Ira", city);
  const b = await member(browser, "Jai", city);
  await like(a, b);
  await like(b, a);
  const own = await a.page.request.get("/api/notifications");
  const [mine] = (await own.json()).notifications as { id: string }[];

  await signUp(page, "Other Test");
  await page.goto(`/notifications/${mine!.id}`);
  await expect(
    page.getByRole("heading", { name: "This notification isn't available" }),
  ).toBeVisible();
  await page.goto("/notifications/00000000-0000-4000-8000-000000000000");
  await expect(
    page.getByRole("heading", { name: "This notification isn't available" }),
  ).toBeVisible();

  // The owner's stays unread.
  const after = await a.page.request.get("/api/notifications/unread-count");
  expect((await after.json()).unread).toBe(1);
  await a.context.close();
  await b.context.close();
});

test.describe("mobile @mobile", () => {
  test("the bell in the top bar shows the count and opens the notification center", async ({
    page,
    browser,
  }) => {
    const city = uniqueCity();
    await signUp(page, "Tara Test");
    const profile = await createProfileViaApi(page, { displayName: "Tara" });
    await setUpPreferences(page, city);
    const other = await member(browser, "Uma", city);

    await page.goto("/home");
    // Tara likes first; Uma completes the match, so Tara has one unread.
    const r = await page.request.post(`/api/discovery/roommates/${other.profileId}/action`, {
      data: { action: "LIKE" },
    });
    expect(r.status()).toBe(200);
    const done = await other.page.request.post(`/api/discovery/roommates/${profile.id}/action`, {
      data: { action: "LIKE" },
    });
    expect((await done.json()).match).not.toBeNull();

    const bell = page.getByRole("link", { name: "Notifications, 1 unread" });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
    await expect(page.getByRole("link", { name: /You matched with Uma/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await other.context.close();
  });
});
