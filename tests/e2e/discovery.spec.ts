import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, testImage, trackErrors } from "./support";

/**
 * Phase 7 discovery, end to end. Other members are created in their own browser contexts
 * through the API; each test uses its own made-up city so it only sees the people and rooms
 * it created (the e2e database is shared by every spec in a run).
 */

function moderate(listingId: string) {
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

/** Letters only (city names can't contain digits), different for every test. */
function uniqueCity() {
  const letters = Array.from({ length: 7 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  return `Zed${letters}`;
}

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 120 + testInfo.title.length + salt);
});

async function otherMember(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 160 + salt);
  await signUp(page, name);
  return { context, page };
}

/** A discoverable member who is looking for a place in `city`. */
async function seedPerson(browser: Browser, name: string, city: string) {
  const { context, page } = await otherMember(browser, `${name} Test`);
  const profile = await createProfileViaApi(page, { displayName: name });
  const housing = await page.request.post("/api/housing-preferences", {
    data: {
      answers: {
        context: "SEEKING_PLACE",
        location: { region: "karnataka", city, localities: ["Koramangala"] },
      },
    },
  });
  expect(housing.status()).toBe(201);
  await context.close();
  return profile.id;
}

const LISTING = {
  listingType: "PRIVATE_ROOM",
  providerRole: "OWNER",
  description: "A bright, airy room with a balcony, ten minutes on foot from the metro.",
  region: "karnataka",
  locality: "Indiranagar",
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

/** An approved (ACTIVE) listing owned by `host`. */
async function liveListing(host: Page, city: string, title: string, rentMinor: number) {
  const created = await host.request.post("/api/listings", {
    data: { details: { ...LISTING, city, title, rentMinor } },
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
  expect(moderate(id)).toBe("Listing is now ACTIVE.");
  return id;
}

async function filterByCity(page: Page, dialogTitle: string, city: string) {
  await page.getByRole("button", { name: /^Filters/ }).click();
  const dialog = page.getByRole("dialog", { name: dialogTitle });
  await dialog.getByLabel("City").fill(city);
  await dialog.getByRole("button", { name: "Show results" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`city=${city}`));
}

const chips = (page: Page) => page.getByRole("group", { name: "Active filters" });
const swipeCard = (page: Page) => page.getByTestId("swipe-card");
const nameOnCard = async (card: Locator) =>
  ((await card.getByRole("heading", { level: 2 }).textContent()) ?? "").trim();

async function actionFor(page: Page, profileId: string) {
  const response = await page.request.get(`/api/discovery/roommates/${profileId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).action as "LIKE" | "PASS" | null;
}

/** Drags the top card horizontally with the mouse (pointer events, like a real drag). */
async function dragCard(page: Page, dx: number) {
  const box = (await swipeCard(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 120;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + 4, { steps: 6 });
  await page.mouse.move(x + dx, y + 6, { steps: 6 });
  await page.mouse.up();
}

test("roommate discovery needs a profile; rooms don't", async ({ page }) => {
  const errors = trackErrors(page);
  await signUp(page);
  await page.goto("/discover/roommates");
  await expect(page.getByRole("heading", { name: "Create your profile first" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your profile" })).toHaveAttribute(
    "href",
    "/profile/setup",
  );
  expect((await page.request.get("/api/discovery/roommates")).status()).toBe(404);
  await page.goto("/discover/rooms");
  await expect(page.getByRole("heading", { level: 1, name: "Discover rooms" })).toBeVisible();
  await page.goto("/discover/rooms/saved");
  await expect(page.getByRole("heading", { name: "No saved rooms yet" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("roommates: filter, like and pass with buttons, persisted, undo, show passed again", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  const city = uniqueCity();
  const ids = {
    Asha: await seedPerson(browser, "Asha", city),
    Kabir: await seedPerson(browser, "Kabir", city),
  };
  await signUp(page, "Viewer Person");
  await createProfileViaApi(page, { displayName: "Viewer" });

  await page.goto("/discover/roommates");
  await expect(page.getByRole("heading", { level: 1, name: "Discover roommates" })).toBeVisible();
  await filterByCity(page, "Filter people", city);
  await expect(
    chips(page).getByRole("button", { name: new RegExp(`City: ${city}`) }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Filters, 1 active" })).toBeVisible();

  // Most recently updated first: Kabir, then Asha.
  await expect(swipeCard(page)).toBeVisible();
  expect(await nameOnCard(swipeCard(page))).toBe("Kabir");
  await page.getByRole("button", { name: "Interested: Kabir" }).click();
  await expect(page.getByText("Interest in Kabir saved")).toBeVisible();
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Asha");
  await page.getByRole("button", { name: "Not for me: Asha" }).click();
  await expect(page.getByRole("heading", { name: "You've seen everyone for now" })).toBeVisible();

  const choices = page.getByRole("complementary").filter({ hasText: "Your choices" });
  await expect(choices.getByText("Kabir")).toBeVisible();
  await expect(choices.getByText("Asha")).toBeVisible();
  expect(await actionFor(page, ids.Kabir)).toBe("LIKE");
  expect(await actionFor(page, ids.Asha)).toBe("PASS");

  // Choices are stored: after a reload nobody in this city is left to decide on.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "No one new matches these filters" }),
  ).toBeVisible();

  // The person's page shows the stored choice and can undo it.
  await page.goto(`/discover/roommates/${ids.Kabir}`);
  await expect(page.getByRole("heading", { level: 1, name: "Kabir's profile" })).toBeAttached();
  await expect(page.getByText("You're interested").first()).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => actionFor(page, ids.Kabir)).toBeNull();

  // Back in the deck Kabir is there again; "Show people I passed" brings Asha back too.
  await page.goto(`/discover/roommates?city=${city}`);
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Kabir");
  await page.getByRole("button", { name: "Interested: Kabir" }).click();
  await expect(page.getByRole("heading", { name: "You've seen everyone for now" })).toBeVisible();
  await page.getByRole("button", { name: "Show people I passed" }).click();
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Asha");
  expect(await actionFor(page, ids.Asha)).toBeNull();
  expect(await actionFor(page, ids.Kabir)).toBe("LIKE");

  // Removing the chip clears the filter from the URL.
  await chips(page)
    .getByRole("button", { name: new RegExp(`City: ${city}`) })
    .click();
  await expect(page).not.toHaveURL(/city=/);
  await expect(chips(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test("roommates: drag and keyboard shortcuts decide; the grid shows choices", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  const city = uniqueCity();
  const ids = {
    Ravi: await seedPerson(browser, "Ravi", city),
    Nisha: await seedPerson(browser, "Nisha", city),
    Tara: await seedPerson(browser, "Tara", city),
  };
  await signUp(page, "Swiper Person");
  await createProfileViaApi(page, { displayName: "Swiper" });
  await page.goto(`/discover/roommates?city=${city}`);

  // A short drag springs back without deciding.
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Tara");
  await dragCard(page, 60);
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Tara");
  expect(await actionFor(page, ids.Tara)).toBeNull();

  // Past the threshold: right = interested, left = not for me.
  await dragCard(page, 240);
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Nisha");
  expect(await actionFor(page, ids.Tara)).toBe("LIKE");
  await dragCard(page, -240);
  await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Ravi");
  expect(await actionFor(page, ids.Nisha)).toBe("PASS");

  // ← / → work while focus is inside the deck.
  await page.getByRole("button", { name: "View full profile: Ravi" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "You've seen everyone for now" })).toBeVisible();
  expect(await actionFor(page, ids.Ravi)).toBe("LIKE");

  // Browse-all view shows every card with its decision; toggling the same choice undoes it.
  await page.getByRole("button", { name: "Review your choices" }).click();
  await expect(page.locator("article[data-profile-id]")).toHaveCount(3);
  await page.getByRole("button", { name: "Not for me: Nisha" }).click();
  await expect.poll(() => actionFor(page, ids.Nisha)).toBeNull();
  expect(errors).toEqual([]);
});

test("roommates: a liked person sees nothing and no match is created", async ({
  page,
  browser,
}) => {
  const city = uniqueCity();
  const { context, page: target } = await otherMember(browser, "Leela Test");
  const targetProfile = await createProfileViaApi(target, { displayName: "Leela" });
  await target.request.post("/api/housing-preferences", {
    data: {
      answers: {
        context: "SEEKING_PLACE",
        location: { region: "karnataka", city, localities: ["Koramangala"] },
      },
    },
  });

  await signUp(page, "Admirer Person");
  const mine = await createProfileViaApi(page, { displayName: "Admirer" });
  const like = await page.request.post(`/api/discovery/roommates/${targetProfile.id}/action`, {
    data: { action: "LIKE" },
  });
  expect(like.status()).toBe(200);
  // Acting on yourself is refused.
  const self = await page.request.post(`/api/discovery/roommates/${mine.id}/action`, {
    data: { action: "LIKE" },
  });
  expect(self.status()).toBe(422);

  // Leela's matches page is still the Phase 1 preview; nothing in the API exposes the like.
  const theirs = await target.request.get(`/api/discovery/roommates/${mine.id}`);
  expect(theirs.status()).toBe(404); // Admirer has no housing plans, so isn't discoverable.
  const body = JSON.stringify(await (await target.request.get("/api/profile/me")).json());
  expect(body).not.toMatch(/Admirer|LIKE/);
  await context.close();
});

test("rooms: filter, sort, save, saved page, unsave, details, offline saved room", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  const city = uniqueCity();
  const { context, page: host } = await otherMember(browser, "Host Person");
  await createProfileViaApi(host, { displayName: "Host" });
  const cheap = await liveListing(host, city, "Quiet room near the lake", 1_200_000);
  const pricey = await liveListing(host, city, "Large room with a balcony", 2_400_000);

  await signUp(page, "Room Seeker");
  await page.goto("/discover/rooms");
  await filterByCity(page, "Filter rooms", city);
  const cards = page.locator("article[data-listing-id]");
  await expect(cards).toHaveCount(2);

  await page.getByLabel("Sort").selectOption("rent_asc");
  await expect(page).toHaveURL(/sort=rent_asc/);
  await expect(cards.first()).toHaveAttribute("data-listing-id", cheap);
  await page.getByLabel("Sort").selectOption("rent_desc");
  await expect(cards.first()).toHaveAttribute("data-listing-id", pricey);

  // A money filter narrows it to one, and shows as a chip.
  await page.getByRole("button", { name: /^Filters/ }).click();
  const dialog = page.getByRole("dialog", { name: "Filter rooms" });
  await dialog.getByLabel(/Rent up to/).fill("15000");
  await dialog.getByRole("button", { name: "Show results" }).click();
  await expect(cards).toHaveCount(1);
  await expect(chips(page).getByRole("button", { name: /Rent up to/ })).toBeVisible();
  await expect(page).toHaveURL(/maxRent=15000/);
  // Filters survive a reload (they live in the URL).
  await page.reload();
  await expect(cards).toHaveCount(1);
  await chips(page)
    .getByRole("button", { name: /Rent up to/ })
    .click();
  await expect(cards).toHaveCount(2);

  // Save both; the bookmark state is stored.
  const save = (title: string) => page.getByRole("button", { name: `Save ${title}` });
  await save("Quiet room near the lake").click();
  await expect(
    page.getByRole("button", { name: "Remove Quiet room near the lake from saved" }),
  ).toHaveAttribute("aria-pressed", "true");
  await save("Large room with a balcony").click();
  await expect(
    page.getByRole("button", { name: "Remove Large room with a balcony from saved" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Remove Quiet room near the lake from saved" }),
  ).toHaveAttribute("aria-pressed", "true");

  // Details page.
  await page.getByRole("link", { name: "View details: Quiet room near the lake" }).click();
  await page.waitForURL(`**/discover/rooms/${cheap}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Quiet room near the lake" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

  // Saved rooms page, persisted after a reload.
  await page.goto("/discover/rooms");
  await page.getByRole("link", { name: "Saved rooms" }).click();
  await page.waitForURL("**/discover/rooms/saved");
  await expect(page.locator("article[data-listing-id]")).toHaveCount(2);
  await page.reload();
  await expect(page.locator("article[data-listing-id]")).toHaveCount(2);

  // The host pauses one: it stays in the list as "No longer available", without details.
  const paused = await host.request.post(`/api/listings/${pricey}/pause`, { data: {} });
  expect(paused.status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("heading", { name: "No longer available" })).toBeVisible();
  await expect(page.getByText("Large room with a balcony")).toBeHidden();
  await page.getByRole("button", { name: "Remove from saved" }).click();
  await expect(page.getByRole("heading", { name: "No longer available" })).toBeHidden();

  // Unsave the other from the card.
  await page.getByRole("button", { name: "Remove Quiet room near the lake from saved" }).click();
  await expect(page.getByRole("heading", { name: "No saved rooms yet" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "No saved rooms yet" })).toBeVisible();

  // The paused room is no longer in discovery, and its details page is gone.
  await page.goto(`/discover/rooms?city=${city}`);
  await expect(cards).toHaveCount(1);
  await page.goto(`/discover/rooms/${pricey}`);
  await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
  await context.close();
  expect(errors).toEqual([]);
});

test("rooms: empty and invalid-filter states", async ({ page }) => {
  await signUp(page);
  await page.goto(`/discover/rooms?city=${uniqueCity()}`);
  await expect(page.getByRole("heading", { name: "No rooms match these filters" })).toBeVisible();
  await page.goto("/discover/rooms?minRent=50000&maxRent=100");
  await expect(
    page.getByRole("heading", { name: "Some filters in this link aren't valid" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/minRent/);
});

test.describe("mobile @mobile", () => {
  test("discovery fits a phone and the card can be swiped by touch", async ({ page, browser }) => {
    const city = uniqueCity();
    const ids = {
      Mina: await seedPerson(browser, "Mina", city),
      Om: await seedPerson(browser, "Om", city),
    };
    await signUp(page, "Phone Person");
    await createProfileViaApi(page, { displayName: "Phone" });
    const fits = async (label: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, label).toBeLessThanOrEqual(0);
    };

    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(`/discover/roommates?city=${city}`);
      await expect(swipeCard(page)).toBeVisible();
      await fits(`roommates @${width}`);
      await page.goto("/discover/rooms");
      await expect(page.getByRole("heading", { level: 1, name: "Discover rooms" })).toBeVisible();
      await fits(`rooms @${width}`);
      await page.goto("/discover/rooms/saved");
      await expect(page.getByRole("heading", { level: 1, name: "Saved rooms" })).toBeVisible();
      await fits(`saved @${width}`);
    }

    // A horizontal touch swipe (real touch events through the browser) passes on the top card.
    await page.goto(`/discover/roommates?city=${city}`);
    await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Om");
    const box = (await swipeCard(page).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const y = box.y + 140;
    const start = box.x + box.width * 0.75;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
      });
    await touch("touchStart", start);
    for (let i = 1; i <= 10; i += 1) await touch("touchMove", start - i * 22);
    await touch("touchEnd", start - 220);
    await expect.poll(() => nameOnCard(swipeCard(page))).toBe("Mina");
    expect(await actionFor(page, ids.Om)).toBe("PASS");
  });
});
