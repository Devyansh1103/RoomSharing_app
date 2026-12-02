import { expect, test, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, trackErrors } from "./support";

test.beforeEach(async ({ page }, testInfo) => {
  await isolateClient(page, 100 + testInfo.title.length + testInfo.retry);
});

const q = (page: Page, key: string) => page.locator(`[data-question="${key}"]`);
const radio = (page: Page, key: string, name: string) =>
  q(page, key).getByRole("radio", { name, exact: true });
const nav = (page: Page, title: string) =>
  page
    .getByRole("navigation", { name: "Questionnaire sections" })
    .getByRole("button", { name: new RegExp(title) });

async function answerRequired(page: Page) {
  await nav(page, "Sleep and daily routine").click();
  await radio(page, "sleepSchedule", "Early bird").check();
  await nav(page, "Cleanliness").click();
  await radio(page, "cleaningFrequency", "Weekly").check();
  await nav(page, "Noise and social").click();
  await radio(page, "noiseTolerance", "Mostly quiet").check();
  await radio(page, "socialPreference", "A balance of both").check();
}

test("lifestyle needs a profile first", async ({ page }) => {
  await signUp(page);
  await page.goto("/profile/lifestyle");
  await page.waitForURL("**/profile/setup");
});

test("full questionnaire: navigation, progress, skipping, importance, review, privacy and save", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  await signUp(page);
  const profile = await createProfileViaApi(page, { visibility: "DISCOVERABLE" });

  await page.goto("/profile");
  await page.getByRole("link", { name: "Answer lifestyle questions" }).click();
  await page.waitForURL("**/profile/lifestyle");
  await expect(page.getByText("Section 1 of 10")).toBeVisible();
  await expect(page.getByText("0 of 38 answered")).toBeVisible();

  // Sleep: required radio, time range, importance (only appears once answered).
  await expect(q(page, "sleepSchedule").getByText("Required", { exact: true })).toBeVisible();
  await expect(
    q(page, "sleepSchedule").getByRole("group", { name: /matter in a roommate/ }),
  ).toHaveCount(0);
  await radio(page, "sleepSchedule", "Early bird").check();
  await q(page, "sleepSchedule").getByRole("button", { name: "Must-have" }).click();
  await expect(q(page, "sleepSchedule").getByRole("button", { name: "Must-have" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await q(page, "bedtime").getByLabel("From").fill("22:30");
  await q(page, "bedtime").getByLabel("To").fill("23:15");
  await expect(page.getByText("2 of 38 answered")).toBeVisible();

  // Next / Back keep answers.
  await page.getByRole("button", { name: "Next section" }).click();
  await expect(page.getByText("Section 2 of 10")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(radio(page, "sleepSchedule", "Early bird")).toBeChecked();
  await expect(q(page, "bedtime").getByLabel("From")).toHaveValue("22:30");

  // Optional answers can be cleared (skipped).
  await radio(page, "routineFlexibility", "Very consistent").check();
  await q(page, "routineFlexibility").getByRole("button", { name: "Clear answer" }).click();
  await expect(radio(page, "routineFlexibility", "Very consistent")).not.toBeChecked();

  // Jump straight to Pets: exclusive multi-select behaviour.
  await nav(page, "Pets").click();
  await q(page, "petComfort").getByLabel("Dogs").check();
  await q(page, "petComfort").getByLabel("Cats").check();
  await q(page, "petComfort").getByLabel("I'd prefer a pet-free home").check();
  await expect(q(page, "petComfort").getByLabel("Dogs")).not.toBeChecked();
  await q(page, "petComfort").getByLabel("Dogs").check();
  await expect(q(page, "petComfort").getByLabel("I'd prefer a pet-free home")).not.toBeChecked();
  await radio(page, "petAllergy", "Yes").check();

  // Sensitive section is clearly optional and private.
  await nav(page, "Smoking and alcohol").click();
  await expect(q(page, "smoking").getByText("Private by default")).toBeVisible();
  await radio(page, "smoking", "No").check();

  // Review before required answers: save explains and jumps to the problem.
  await nav(page, "Review and save").click();
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByRole("heading", { name: "Cleanliness and organisation" })).toBeVisible();
  await expect(q(page, "cleaningFrequency").getByRole("alert")).toContainText("required");

  await answerRequired(page);
  await nav(page, "Work and study").click();
  await radio(page, "workRoutine", "Working from home").check();

  // Review: per-answer visibility; health answer is locked private.
  await nav(page, "Review and save").click();
  await expect(page.getByText("Only me (always)")).toBeVisible();
  await page.getByLabel("Who can see: Do you smoke?").selectOption("DISCOVERY");
  await page.getByLabel("Who can see: Do you smoke?").selectOption("PRIVATE");
  const preview = page.getByRole("heading", { name: "What other members will see" }).locator("..");
  await expect(preview.getByText("Early bird").first()).toBeVisible();
  await expect(preview.getByText("Works from home").first()).toBeVisible();
  await expect(preview.getByText(/allerg/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByText("Lifestyle answers saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "All changes saved" })).toBeDisabled();

  // Persisted after reload; opens on the review.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Review and save" })).toBeVisible();
  await expect(page.getByText("22:30–23:15")).toBeVisible();
  await expect(page.getByText("Must-have")).toBeVisible();

  // My profile shows the lifestyle card; the preview card shows lifestyle tags.
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Edit lifestyle" })).toBeVisible();
  // basics + bio + 3 interests + lifestyle = 4 of 7 (no photo, about-me answer or housing)
  await expect(page.getByText("Profile 57% complete")).toBeVisible();
  await page.getByRole("tab", { name: "How others see you" }).click();
  await expect(page.getByRole("article").getByText("Early bird")).toBeVisible();

  // Another member sees only shared answers.
  const otherContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const other = await otherContext.newPage();
  await other.setExtraHTTPHeaders({ "x-forwarded-for": "10.98.2.2" });
  await signUp(other, "Other Viewer");
  const shared = await (await other.request.get(`/api/lifestyle/${profile.id}`)).json();
  const text = JSON.stringify(shared);
  expect(text).toContain("Early bird");
  for (const leak of ["smoking", "petAllergy", "allerg", "MUST_HAVE", "bedtime"])
    expect(text).not.toContain(leak);
  await otherContext.close();
  expect(errors).toEqual([]);
});

test("edit, half-filled time, conflict and delete", async ({ page }) => {
  await signUp(page);
  await createProfileViaApi(page);
  await page.request.post("/api/lifestyle", {
    data: {
      answers: {
        sleepSchedule: "NIGHT_OWL",
        cleaningFrequency: "DAILY",
        noiseTolerance: "LIVELY",
        socialPreference: "SOCIAL",
      },
    },
  });
  await page.goto("/profile/lifestyle");
  await expect(page.getByRole("heading", { name: "Review and save" })).toBeVisible();

  // A half-filled time range is explained, not silently dropped.
  await nav(page, "Sleep and daily routine").click();
  await q(page, "wakeTime").getByLabel("From").fill("07:00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(q(page, "wakeTime").getByRole("alert")).toBeVisible();
  await q(page, "wakeTime").getByLabel("To").fill("07:30");

  // Edit and save from a section.
  await radio(page, "sleepSchedule", "Flexible").check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Lifestyle answers saved")).toBeVisible();
  const saved = await (await page.request.get("/api/lifestyle/me")).json();
  expect(saved.lifestyle.answers).toMatchObject({
    sleepSchedule: "FLEXIBLE",
    wakeTime: { from: "07:00", to: "07:30" },
  });

  // Someone else saved first (another tab) → conflict, then load latest.
  await page.request.patch("/api/lifestyle/me", {
    data: { version: saved.lifestyle.version, answers: { cleaningFrequency: "WEEKLY" } },
  });
  await radio(page, "sleepSchedule", "Night owl").check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "changed somewhere else" })).toBeVisible();
  await page.getByRole("button", { name: /Load latest version/ }).click();
  await nav(page, "Cleanliness").click();
  await expect(radio(page, "cleaningFrequency", "Weekly")).toBeChecked();

  // Delete everything.
  await nav(page, "Review and save").click();
  await page.getByRole("button", { name: "Delete all my lifestyle answers" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete answers" }).click();
  await expect(page.getByText("Lifestyle answers deleted")).toBeVisible();
  expect((await page.request.get("/api/lifestyle/me")).status()).toBe(404);
});

test.describe("mobile @mobile", () => {
  test("questionnaire fits a phone screen", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto("/profile/lifestyle");
      for (const section of ["Sleep and daily routine", "Shared spaces", "Review and save"]) {
        await nav(page, section).click();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${section} @${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
});
