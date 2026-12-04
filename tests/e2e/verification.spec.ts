import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import {
  createProfileViaApi,
  isolateClient,
  signUp,
  testImage,
  trackErrors,
  uniqueEmail,
} from "./support";

/**
 * Phase 12 verification, end to end against the production build. This test server has no email
 * provider, no SMS provider and no identity provider, so those checks must say they aren't
 * available (and nothing can be faked). The listing review is a complete flow: the owner asks
 * (with consent), a reviewer approves in the review queue, and another member sees
 * "Listing reviewed" on the listing.
 */

const PG_PORT = Number(process.env.E2E_PG_PORT ?? 54330);
const DATABASE_URL = `postgresql://roomsharing:roomsharing-local@127.0.0.1:${PG_PORT}/roomsharing_e2e`;

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 400 + testInfo.title.length + salt);
});

/** Test setup only: marks an address confirmed (there's no email provider on this server). */
async function confirmEmailInDatabase(email: string) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(`UPDATE "users" SET "email_verified_at" = now() WHERE "email" = $1`, [
      email,
    ]);
  } finally {
    await client.end();
  }
}

function devScript(script: string, args: string[]) {
  return execFileSync(process.execPath, [script, ...args], {
    env: { ...process.env, NODE_ENV: "test", DATABASE_URL },
    encoding: "utf8",
  }).trim();
}

async function member(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 500 + salt);
  const email = uniqueEmail(name.toLowerCase());
  await signUp(page, `${name} Test`, email);
  await createProfileViaApi(page, { displayName: name });
  return { context, page, email };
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
  expect(devScript("scripts/dev-moderate-listing.mjs", [id, "approve"])).toBe(
    "Listing is now ACTIVE.",
  );
  return id;
}

test("each check is separate, and unavailable ones say so without faking anything", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await signUp(page, "Vani Test");
  await page.goto("/settings");
  await page.getByRole("link", { name: "Email, phone, identity and listing checks" }).click();
  await expect(page).toHaveURL(/\/settings\/verification$/);
  await expect(page.getByRole("heading", { level: 1, name: "Verification" })).toBeVisible();

  for (const name of ["Email address", "Phone number", "Identity", "Listing reviews"]) {
    await expect(page.getByRole("region", { name })).toBeVisible();
  }
  await expect(page.getByText(/never guarantees anyone.s safety/)).toBeVisible();
  await expect(
    page.getByText("We can't send emails yet, so email confirmation isn't available."),
  ).toBeVisible();
  await expect(page.getByText(/We can.t send text messages yet/)).toBeVisible();
  await expect(page.getByText(/Identity checks aren.t available yet/)).toBeVisible();

  // What an identity check would involve, before anyone is asked to agree to anything.
  await page.getByRole("button", { name: "What will it involve?" }).click();
  await expect(
    page.getByText(/We never receive or store copies of your documents/).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Check my identity/ })).toHaveCount(0);

  // The API agrees: nothing can be started.
  const identity = await page.request.post("/api/verification/identity/start", {
    data: { consent: true, consentVersion: "identity-2026-12-draft" },
  });
  expect(identity.status()).toBe(409);
  const phone = await page.request.post("/api/verification/phone/request", {
    data: { phone: "9876543210" },
  });
  expect(phone.status()).toBe(409);
  expect(errors).toEqual([]);
});

test("an email link is confirmed only by pressing Confirm, and a bad link says so plainly", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.goto("/verify-email?token=" + "A".repeat(43));
  // The token is taken out of the address bar straight away.
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText(/This link isn.t valid any more/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Ask for a new link" })).toBeVisible();

  await page.goto("/verify-email");
  await expect(page.getByText(/This link isn.t complete/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("listing review: the owner asks, a reviewer approves, members see “Listing reviewed”", async ({
  browser,
}) => {
  const owner = await member(browser, "Owner");
  const reviewer = await member(browser, "Reviewer");
  const visitor = await member(browser, "Visitor");
  const errors = trackErrors(owner.page);
  const listingId = await liveListing(owner.page, "Room with a reading nook");

  // Before the email is confirmed, the listing page explains what's needed.
  await owner.page.goto(`/listings/${listingId}`);
  const card = owner.page.getByRole("region", { name: "Listing review" });
  await expect(card.getByText(/Confirm your email address first/)).toBeVisible();

  await confirmEmailInDatabase(owner.email);
  await owner.page.reload();
  await card.getByRole("button", { name: "Ask for a review" }).click();
  const dialog = owner.page.getByRole("dialog", { name: "Ask us to review this listing" });
  await expect(dialog.getByText(/We don.t confirm ownership/)).toBeVisible();
  const go = dialog.getByRole("button", { name: "Continue" });
  await expect(go).toBeDisabled();
  await dialog.getByLabel(/I confirm I.m allowed to list this room/).check();
  await go.click();
  await expect(card.getByText("In progress")).toBeVisible();

  // Not a reviewer yet: the queue doesn't exist for them.
  await reviewer.page.goto("/settings/verification/review");
  await expect(
    reviewer.page.getByRole("heading", { name: "We couldn't find that page" }),
  ).toBeVisible();
  expect((await reviewer.page.request.get("/api/review/verifications")).status()).toBe(404);
  expect(devScript("scripts/dev-grant-role.mjs", [reviewer.email, "grant"])).toBe(
    "Granted VERIFICATION_REVIEWER.",
  );
  await reviewer.page.goto("/settings/verification");
  await reviewer.page.getByRole("link", { name: "Open the review queue" }).click();
  const item = reviewer.page.getByRole("listitem").filter({ hasText: "Room with a reading nook" });
  await item.getByRole("button", { name: "Start review" }).click();
  await expect(
    reviewer.page.getByRole("status").filter({ hasText: "Review started" }),
  ).toBeVisible();
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(reviewer.page.getByText("Nothing to review")).toBeVisible();

  await visitor.page.goto(`/discover/rooms/${listingId}`);
  await expect(visitor.page.getByText("Listing reviewed.", { exact: false }).first()).toBeVisible();
  await expect(visitor.page.getByText(/doesn.t confirm ownership/).first()).toBeVisible();

  await owner.page.reload();
  await expect(card.getByText("Verified")).toBeVisible();
  expect(errors).toEqual([]);
  for (const m of [owner, reviewer, visitor]) await m.context.close();
});

test.describe("on a phone", () => {
  test("the verification page fits a small screen @mobile", async ({ page }) => {
    await signUp(page, "Ira Test");
    await page.goto("/settings/verification");
    await expect(page.getByRole("region", { name: "Identity" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
