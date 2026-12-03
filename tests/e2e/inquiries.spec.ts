import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, testImage, trackErrors } from "./support";

/**
 * Phase 9 listing inquiries, end to end: a member asks about a room, follows it under Sent
 * inquiries and can withdraw it; the listing's owner sees it under Received, opening it marks
 * it viewed, and accepting it is explained as not being a booking or a match.
 */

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

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 220 + testInfo.title.length + salt);
});

const LISTING = {
  listingType: "PRIVATE_ROOM",
  providerRole: "OWNER",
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

/** An approved (ACTIVE) listing owned by the member signed in on `host`. */
async function liveListing(host: Page, title: string) {
  const created = await host.request.post("/api/listings", {
    data: { details: { ...LISTING, title } },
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

/** Another member with a profile, in their own browser context. */
async function member(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 260 + salt);
  await signUp(page, `${name} Test`);
  const profile = await createProfileViaApi(page, { displayName: name });
  return { context, page, profileId: profile.id };
}

test("a member asks about a room, follows it under Sent inquiries and withdraws it", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  const host = await member(browser, "Hema");
  const listingId = await liveListing(host.page, "Balcony room in Indiranagar");

  await signUp(page, "Sana Seeker");
  await createProfileViaApi(page, { displayName: "Sana" });
  await page.goto(`/discover/rooms/${listingId}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Balcony room in Indiranagar" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Ask about this room" }).click();
  const dialog = page.getByRole("dialog", { name: "Ask about this room" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("You could mention:")).toBeVisible();
  const box = dialog.getByLabel(/Introduce yourself/);
  await expect(box).toHaveValue("");

  // Contact details are caught before anything is sent.
  await box.fill("Call me on 98765 43210");
  await dialog.getByRole("button", { name: "Send inquiry" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Keep phone numbers, emails and links out");
  expect((await (await page.request.get("/api/inquiries/sent")).json()).inquiries).toEqual([]);

  await box.fill("Hi! I work nearby and would like to move in next month.");
  await dialog.getByRole("button", { name: "Send inquiry" }).click();
  const done = page.getByRole("dialog", { name: "Inquiry sent" });
  await expect(done).toBeVisible();
  await expect(done.getByText(/isn't a reservation, booking, tenant selection/)).toBeVisible();
  await done.getByRole("link", { name: "View sent inquiries" }).click();

  await expect(page).toHaveURL(/\/inquiries\/sent$/);
  const card = page.getByTestId("sent-inquiry");
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("heading", { name: "Balcony room in Indiranagar" })).toBeVisible();
  await expect(card.getByText("Sent", { exact: true })).toBeVisible();
  await expect(
    card.getByText("Hi! I work nearby and would like to move in next month."),
  ).toBeVisible();
  await expect(card.getByText(/Indiranagar, Bengaluru/)).toBeVisible();

  // The room page now shows the inquiry instead of the button.
  await page.goto(`/discover/rooms/${listingId}`);
  await expect(page.getByText("You asked about this room")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask about this room" })).toHaveCount(0);

  // Withdraw, with confirmation.
  await page.goto("/inquiries/sent");
  await card.getByRole("button", { name: /^Withdraw/ }).click();
  const confirm = page.getByRole("dialog", { name: "Withdraw your inquiry?" });
  await confirm.getByRole("button", { name: "Withdraw" }).click();
  await expect(card.getByText("Withdrawn", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: /^Withdraw/ })).toHaveCount(0);

  // The owner sees it, withdrawn.
  const theirs = await host.page.request.get("/api/inquiries/received");
  const [received] = (await theirs.json()).inquiries;
  expect(received.status).toBe("WITHDRAWN");
  expect(JSON.stringify(received)).not.toContain("@example.com");
  await host.context.close();
  expect(errors).toEqual([]);
});

test("the owner sees received inquiries; opening one marks it viewed; accepting is explained", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  await signUp(page, "Hema Host");
  await createProfileViaApi(page, { displayName: "Hema" });
  const listingId = await liveListing(page, "Quiet room near the lake");

  const seeker = await member(browser, "Ravi");
  const sent = await seeker.page.request.post(`/api/listings/${listingId}/inquiries`, {
    data: { message: "Hello, I'm a nurse on day shifts. Is the room still free?" },
  });
  expect(sent.status()).toBe(201);
  const inquiryId = (await sent.json()).inquiry.id as string;

  await page.goto("/inquiries/received");
  const card = page.getByTestId("received-inquiry");
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("heading", { name: "Ravi" })).toBeVisible();
  await expect(card.getByText("New", { exact: true })).toBeVisible();
  await expect(card.getByText(/Quiet room near the lake/)).toBeVisible();
  await expect(card.getByText(/I'm a nurse on day shifts/)).toBeVisible();

  await card.getByRole("link", { name: "Open inquiry from Ravi" }).click();
  await expect(page).toHaveURL(new RegExp(`/inquiries/${inquiryId}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Inquiry from Ravi" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who's asking" })).toBeVisible();
  // Opening it marks it viewed.
  const status = page.getByTestId("inquiry-status");
  await expect(status.getByText("Viewed", { exact: true })).toBeVisible();
  const seen = await seeker.page.request.get(`/api/inquiries/${inquiryId}`);
  expect((await seen.json()).inquiry.status).toBe("VIEWED");

  await status.getByRole("button", { name: /^Accept/ }).click();
  const confirm = page.getByRole("dialog", { name: "Accept this inquiry?" });
  await expect(
    confirm.getByText(
      /isn't a reservation, booking, tenant selection, lease, payment or roommate match/,
    ),
  ).toBeVisible();
  await confirm.getByRole("button", { name: "Accept" }).click();
  await expect(status.getByText("Accepted", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/No contact details are shared/).first()).toBeVisible();

  // Accepting made no match and no conversation for either person.
  const after = await seeker.page.request.get(`/api/inquiries/${inquiryId}`);
  expect((await after.json()).inquiry.status).toBe("ACCEPTED");
  expect((await (await seeker.page.request.get("/api/matches")).json()).matches).toEqual([]);
  expect((await (await page.request.get("/api/matches")).json()).matches).toEqual([]);

  // Close it.
  await status.getByRole("button", { name: /^Close/ }).click();
  await page
    .getByRole("dialog", { name: "Close this inquiry?" })
    .getByRole("button", { name: "Close inquiry" })
    .click();
  await expect(status.getByText("Closed", { exact: true }).first()).toBeVisible();
  await seeker.context.close();
  expect(errors).toEqual([]);
});

test("someone else's inquiry, or an unknown one, shows 'not available'; empty lists explain", async ({
  page,
  browser,
}) => {
  const host = await member(browser, "Hema");
  const listingId = await liveListing(host.page, "Sunny room with a desk");
  const seeker = await member(browser, "Ravi");
  const r = await seeker.page.request.post(`/api/listings/${listingId}/inquiries`, { data: {} });
  const inquiryId = (await r.json()).inquiry.id as string;
  await host.context.close();
  await seeker.context.close();

  await signUp(page, "Outsider Person");
  await createProfileViaApi(page, { displayName: "Outsider" });
  for (const id of [inquiryId, "00000000-0000-4000-8000-000000000000"]) {
    await page.goto(`/inquiries/${id}`);
    await expect(page.getByRole("heading", { name: "This inquiry isn't available" })).toBeVisible();
    await expect(page.getByText("Ravi")).toHaveCount(0);
  }
  expect((await page.request.get(`/api/inquiries/${inquiryId}`)).status()).toBe(404);

  await page.goto("/inquiries");
  await expect(page).toHaveURL(/\/inquiries\/sent$/);
  await expect(page.getByRole("heading", { name: "No inquiries sent yet" })).toBeVisible();
  await page.getByRole("link", { name: "Received" }).click();
  await expect(page).toHaveURL(/\/inquiries\/received$/);
  await expect(page.getByRole("heading", { name: "No inquiries received yet" })).toBeVisible();
});

test.describe("mobile @mobile", () => {
  test("the inquiry lists and an inquiry page fit a phone screen", async ({ page, browser }) => {
    const host = await member(browser, "Hema");
    const listingId = await liveListing(host.page, "Compact room close to the metro line");
    await signUp(page, "Sana Seeker");
    await createProfileViaApi(page, { displayName: "Sana" });
    const sent = await page.request.post(`/api/listings/${listingId}/inquiries`, {
      data: { message: "Hello! Looking for a room from next month for about a year." },
    });
    expect(sent.status()).toBe(201);
    const inquiryId = (await sent.json()).inquiry.id as string;

    for (const path of [
      `/discover/rooms/${listingId}`,
      "/inquiries/sent",
      `/inquiries/${inquiryId}`,
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }

    await host.page.goto("/inquiries/received");
    await expect(host.page.getByTestId("received-inquiry")).toHaveCount(1);
    await host.context.close();
  });
});
