import type { Page } from "@playwright/test";
import sharp from "sharp";

export const PASSWORD = "tea on the balcony at six";

let counter = 0;
/** Unique client address per test, so the per-IP sign-up limit isn't shared (see auth.spec). */
export async function isolateClient(page: Page, salt: number) {
  counter += 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.77.${salt % 250}.${counter % 250}` });
}

export function uniqueEmail(tag: string) {
  return `e2e.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
}

export async function signUp(page: Page, name = "Meera Iyer", email = uniqueEmail("p")) {
  await page.goto("/signup");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByLabel("I confirm I am 18 or older.").check();
  await page.getByLabel(/I agree to the/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/home");
  return { name, email };
}

export async function testImage(format: "png" | "jpeg" | "webp", width = 640, height = 480) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 120, b: 90 } },
  })
    .toFormat(format)
    .toBuffer();
}

export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/status of 4\d\d/.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  return errors;
}

/** Creates a minimal profile through the API (fast setup for edit-page tests). */
export async function createProfileViaApi(page: Page, body: Record<string, unknown> = {}) {
  const response = await page.request.post("/api/profile", {
    data: {
      displayName: "Meera",
      occupationCategory: "STUDENT",
      bio: "Calm and tidy.",
      interests: ["badminton", "cooking", "reading"],
      visibility: "DISCOVERABLE",
      ...body,
    },
  });
  if (response.status() !== 201) throw new Error(`create profile: ${response.status()}`);
  return (await response.json()).profile as { id: string; version: number };
}
