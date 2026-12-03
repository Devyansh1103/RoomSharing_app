import { expect, test, type Browser, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, trackErrors } from "./support";

/**
 * Phase 8 matching, end to end: a mutual like creates a match (the dialog opens only from the
 * server's answer), the match page explains the compatibility estimate, and either person can
 * unmatch. Each test uses its own made-up city so it only meets the people it created.
 */

function uniqueCity() {
  const letters = Array.from({ length: 7 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  return `Zed${letters}`;
}

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 40 + testInfo.title.length + salt);
});

const LIFESTYLE = {
  sleepSchedule: "EARLY_BIRD",
  cleaningFrequency: "WEEKLY",
  noiseTolerance: "MOSTLY_QUIET",
  socialPreference: "BALANCED",
};

/** Housing (looking for a place in `city`) and lifestyle answers through the API. */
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
  const lifestyle = await page.request.post("/api/lifestyle", { data: { answers: LIFESTYLE } });
  expect(lifestyle.status()).toBe(201);
}

/** Another member in their own browser context, ready to be discovered. */
async function seedMember(browser: Browser, name: string, city: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 90 + salt);
  await signUp(page, `${name} Test`);
  const profile = await createProfileViaApi(page, { displayName: name });
  await setUpPreferences(page, city);
  return { context, page, profileId: profile.id };
}

const swipeCard = (page: Page) => page.getByTestId("swipe-card");

test("a mutual like opens 'It's a match'; the match page explains it; unmatch ends it", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  const city = uniqueCity();
  await signUp(page, "Meera Viewer");
  const me = await createProfileViaApi(page, { displayName: "Meera" });
  await setUpPreferences(page, city);

  // Riya already liked Meera; Kabir hasn't decided.
  const riya = await seedMember(browser, "Riya", city);
  const liked = await riya.page.request.post(`/api/discovery/roommates/${me.id}/action`, {
    data: { action: "LIKE" },
  });
  expect(liked.status()).toBe(200);
  expect((await liked.json()).match).toBeNull();
  const kabir = await seedMember(browser, "Kabir", city);
  await kabir.context.close();

  await page.goto(`/discover/roommates?city=${city}`);
  // Newest first: Kabir. A one-sided like: saved, no match dialog.
  await expect(swipeCard(page).getByRole("heading", { level: 2 })).toHaveText("Kabir");
  await page.getByRole("button", { name: "Interested: Kabir" }).click();
  await expect(page.getByText("Interest in Kabir saved")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "It's a match" })).toBeHidden();

  // Riya liked Meera first, so this like makes a match — the server says so.
  await expect(swipeCard(page).getByRole("heading", { level: 2 })).toHaveText("Riya");
  await page.getByRole("button", { name: "Interested: Riya" }).click();
  const dialog = page.getByRole("dialog", { name: "It's a match" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("You and Riya are both interested.")).toBeVisible();
  await dialog.getByRole("link", { name: "View match" }).click();

  // The match page: the profile as a match sees it and the explained estimate.
  await expect(page).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "You and Riya" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How your preferences line up" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Estimated fit about \d+%/ })).toBeVisible();
  await expect(page.getByText(`You both chose Koramangala in ${city}.`)).toBeVisible();
  await expect(page.getByText("Sleep schedule: you both said “Early bird”.")).toBeVisible();
  await expect(page.getByText(/Based on \d+% of what we compare/)).toBeVisible();
  // Budget is "Matches only" by default: shown to a match, not in discovery.
  await expect(page.getByText("Monthly rent budget", { exact: true })).toBeVisible();

  // Listed on Matches (and both people see it).
  await page.goto("/matches");
  await expect(page.getByRole("link", { name: "View match with Riya" })).toBeVisible();
  const theirs = await riya.page.request.get("/api/matches");
  expect((await theirs.json()).matches).toHaveLength(1);

  // Unmatch, with confirmation.
  await page.getByRole("link", { name: "View match with Riya" }).click();
  await page.getByRole("button", { name: "Unmatch Riya" }).click();
  const confirm = page.getByRole("dialog", { name: "Unmatch Riya?" });
  await confirm.getByRole("button", { name: "Unmatch" }).click();
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole("heading", { name: "No matches yet" })).toBeVisible();
  const after = await riya.page.request.get("/api/matches");
  expect((await after.json()).matches).toEqual([]);
  await riya.context.close();

  expect(errors).toEqual([]);
});

test("someone else's match, or an unknown one, shows 'not available'", async ({
  page,
  browser,
}) => {
  const city = uniqueCity();
  const a = await seedMember(browser, "Asha", city);
  const b = await seedMember(browser, "Bina", city);
  await a.page.request.post(`/api/discovery/roommates/${b.profileId}/action`, {
    data: { action: "LIKE" },
  });
  const r = await b.page.request.post(`/api/discovery/roommates/${a.profileId}/action`, {
    data: { action: "LIKE" },
  });
  const matchId = (await r.json()).match.id as string;
  await a.context.close();
  await b.context.close();

  await signUp(page, "Outsider Person");
  await createProfileViaApi(page, { displayName: "Outsider" });
  for (const id of [matchId, "00000000-0000-4000-8000-000000000000"]) {
    await page.goto(`/matches/${id}`);
    await expect(page.getByRole("heading", { name: "This match isn't available" })).toBeVisible();
    await expect(page.getByText("Asha")).toHaveCount(0);
  }
  expect((await page.request.get(`/api/matches/${matchId}`)).status()).toBe(404);
});

test.describe("mobile @mobile", () => {
  test("the matches list and a match page fit a phone screen", async ({ page, browser }) => {
    const city = uniqueCity();
    await signUp(page, "Meera Viewer");
    const me = await createProfileViaApi(page, { displayName: "Meera" });
    await setUpPreferences(page, city);
    const riya = await seedMember(browser, "Riya", city);
    await riya.page.request.post(`/api/discovery/roommates/${me.id}/action`, {
      data: { action: "LIKE" },
    });
    await riya.context.close();
    const like = await page.request.post(`/api/discovery/roommates/${riya.profileId}/action`, {
      data: { action: "LIKE" },
    });
    expect((await like.json()).match.isNew).toBe(true);

    for (const step of ["list", "detail"] as const) {
      if (step === "list") await page.goto("/matches");
      else await page.getByRole("link", { name: "View match with Riya" }).click();
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, step).toBeLessThanOrEqual(0);
    }
    await expect(page.getByRole("heading", { name: "How your preferences line up" })).toBeVisible();
  });
});
