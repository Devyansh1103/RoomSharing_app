import { expect, test, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, trackErrors } from "./support";

test.beforeEach(async ({ page }, testInfo) => {
  await isolateClient(page, 150 + testInfo.title.length + testInfo.retry);
});

/** YYYY-MM-DD, n days from today in IST (same rule as the app). */
function istDate(daysAhead: number) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

const f = (page: Page, key: string) =>
  page.locator(`[data-field="${key}"], [data-question="${key}"]`);
const nav = (page: Page, title: string) =>
  page
    .getByRole("navigation", { name: "Housing sections" })
    .getByRole("button", { name: new RegExp(title) });

test("housing needs a profile first", async ({ page }) => {
  await signUp(page);
  await page.goto("/profile/housing");
  await page.waitForURL("**/profile/setup");
});

test("seeker: full guided flow, validation, review, save, persistence and privacy", async ({
  page,
  browser,
}) => {
  const errors = trackErrors(page);
  await signUp(page);
  const profile = await createProfileViaApi(page, { visibility: "DISCOVERABLE" });

  await page.goto("/profile");
  await page.getByRole("link", { name: "Set housing preferences" }).click();
  await page.waitForURL("**/profile/housing");

  // Other sections are locked until the situation is chosen.
  await expect(nav(page, "Budget and rent")).toBeDisabled();
  await page.getByRole("radio", { name: "I'm looking for a place" }).check();
  await expect(nav(page, "Budget and rent")).toBeEnabled();
  await page.getByRole("button", { name: "Next section" }).click();

  // Location: state + city + localities (add, duplicate, remove).
  await expect(page.getByRole("heading", { name: "Location" })).toBeVisible();
  await f(page, "location").getByLabel("State or union territory").selectOption("karnataka");
  await f(page, "location").getByLabel("City", { exact: true }).fill("Bengaluru");
  const locality = f(page, "location").getByLabel(/Localities/);
  await locality.fill("Koramangala");
  await locality.press("Enter");
  await locality.fill("HSR Layout");
  await f(page, "location").getByRole("button", { name: "Add" }).click();
  await locality.fill("koramangala");
  await locality.press("Enter");
  await expect(f(page, "location").getByText("koramangala is already in your list.")).toBeVisible();
  await locality.fill("Whitefield");
  await locality.press("Enter");
  await f(page, "location").getByRole("button", { name: "Remove Whitefield" }).click();
  await expect(
    f(page, "location").getByRole("list", { name: "Chosen localities" }).getByRole("listitem"),
  ).toHaveCount(2);
  await f(page, "location").getByRole("button", { name: "Must-have" }).click();
  await f(page, "landmark").getByRole("textbox").fill("Near Silk Board metro");

  // Budget: min above max is caught at save time; fixed below.
  await nav(page, "Budget and rent").click();
  await f(page, "rent").getByLabel("Minimum (optional)").fill("20000");
  await f(page, "rent").getByLabel("Maximum").fill("15000");
  await f(page, "maxDeposit").getByLabel("Amount").fill("25000");

  // Accommodation, room, amenities.
  await nav(page, "Accommodation type").click();
  await f(page, "accommodationTypes").getByLabel("Private room in a shared flat").check();
  await f(page, "accommodationTypes").getByLabel("Entire flat or apartment").check();
  await nav(page, "Room and property").click();
  await f(page, "furnishing").getByLabel("Furnished", { exact: true }).check();
  await f(page, "furnishing").getByLabel("No preference").check();
  await expect(f(page, "furnishing").getByLabel("Furnished", { exact: true })).not.toBeChecked();
  await f(page, "minBedrooms").getByRole("spinbutton").fill("2");
  await nav(page, "Amenities").click();
  await f(page, "amenities").getByRole("button", { name: "Wi-Fi" }).click();
  await f(page, "amenities").getByRole("button", { name: "Parking" }).click();
  await expect(f(page, "amenities").getByRole("button", { name: "Wi-Fi" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await f(page, "amenities").getByLabel("How much Wi-Fi matters").selectOption("MUST_HAVE");

  // Move-in and lease.
  await nav(page, "Move-in and lease").click();
  await f(page, "moveIn").getByRole("radio", { name: "From a date" }).check();
  await f(page, "moveIn").getByLabel("Earliest").fill(istDate(20));
  await f(page, "moveIn").getByLabel("Latest (optional)").fill(istDate(50));
  await f(page, "leaseDuration").getByRole("radio", { name: "6–12 months" }).check();

  // Additional: health-related, always private.
  await nav(page, "Additional requirements").click();
  await expect(f(page, "accessibilityNeeds").getByText("Always private")).toBeVisible();
  await f(page, "accessibilityNeeds").getByLabel("Step-free entrance").check();

  // Save from review: the budget error sends you back to Budget.
  await nav(page, "Review and save").click();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("heading", { name: "Budget and rent" })).toBeVisible();
  await expect(f(page, "rent").getByRole("alert")).toContainText(
    "minimum can't be more than the maximum",
  );
  await f(page, "rent").getByLabel("Minimum (optional)").fill("8000");

  await nav(page, "Review and save").click();
  await expect(page.getByText("₹8,000–₹15,000 per person / month")).toBeVisible();
  await expect(page.getByText("Only me (always)")).toBeVisible();
  const others = page.getByRole("heading", { name: "What other members will see" }).locator("..");
  await expect(others.getByText(/Koramangala, HSR Layout/)).toBeVisible();
  await expect(others.getByText("₹8,000")).toHaveCount(0); // budget is matches-only by default
  await expect(others.getByText(/Silk Board/)).toHaveCount(0);
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Housing preferences saved")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Review and save" })).toBeVisible();
  await expect(page.getByText(/Wi-Fi, Parking/)).toBeVisible();

  // My profile card and the public preview card.
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Edit housing" })).toBeVisible();
  await page.getByRole("tab", { name: "How others see you" }).click();
  await expect(page.getByRole("article").getByText(/Koramangala, HSR Layout/)).toBeVisible();
  await expect(page.getByRole("article").getByText(/Move-in from/)).toBeVisible();

  // Another member sees area-level, shared fields only.
  const other = await (await browser.newContext({ baseURL: "http://localhost:3100" })).newPage();
  await other.setExtraHTTPHeaders({ "x-forwarded-for": "10.97.3.3" });
  await signUp(other, "Other Viewer");
  const text = JSON.stringify(
    await (await other.request.get(`/api/profiles/${profile.id}`)).json(),
  );
  expect(text).toContain("Koramangala");
  for (const leak of ["Silk Board", "Step-free", "STEP_FREE", "800000", "Wi-Fi", "MUST_HAVE"])
    expect(text).not.toContain(leak);
  await other.context().close();
  expect(errors).toEqual([]);
});

test("someone with a place: fewer sections, rent is a per-person share; edit, conflict, delete", async ({
  page,
}) => {
  await signUp(page);
  await createProfileViaApi(page);
  await page.goto("/profile/housing");
  await page.getByRole("radio", { name: "I have a place and I'm looking for a flatmate" }).check();
  await expect(nav(page, "Amenities")).toHaveCount(0);
  await expect(nav(page, "Room and property")).toHaveCount(0);
  await page.getByRole("button", { name: "Next section" }).click();
  await expect(page.getByText("Where is your place? (area only)")).toBeVisible();
  await f(page, "location").getByLabel("State or union territory").selectOption("maharashtra");
  await f(page, "location").getByLabel("City", { exact: true }).fill("Pune");
  await nav(page, "Budget and rent").click();
  await expect(page.getByText("This is the flatmate's share per month.")).toBeVisible();
  await f(page, "rent").getByLabel("Maximum").fill("12000");
  await nav(page, "Accommodation type").click();
  await f(page, "spaceOffered").getByRole("radio", { name: "Their own room" }).check();
  await nav(page, "Review and save").click();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Housing preferences saved")).toBeVisible();

  const saved = await (await page.request.get("/api/housing-preferences/me")).json();
  expect(saved.housing.answers.rent).toEqual({ min: null, max: 1_200_000, basis: "PER_PERSON" });

  // A stale tab gets a conflict.
  await page.request.patch("/api/housing-preferences/me", {
    data: { version: saved.housing.version, answers: { leaseDuration: "GT_12M" } },
  });
  await nav(page, "Move-in and lease").click();
  await f(page, "moveIn").getByRole("radio", { name: "I'm flexible" }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "changed somewhere else" })).toBeVisible();
  await page.getByRole("button", { name: /Load latest version/ }).click();
  await expect(
    f(page, "leaseDuration").getByRole("radio", { name: "More than 12 months" }),
  ).toBeChecked();

  await nav(page, "Review and save").click();
  await page.getByRole("button", { name: "Delete my housing preferences" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete preferences" }).click();
  await expect(page.getByText("Housing preferences deleted")).toBeVisible();
  expect((await page.request.get("/api/housing-preferences/me")).status()).toBe(404);
});

test.describe("mobile @mobile", () => {
  test("housing flow fits a phone screen", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    await page.request.post("/api/housing-preferences", {
      data: {
        answers: {
          context: "SEEKING_PLACE",
          location: { region: "goa", city: "Panaji", localities: ["Miramar", "Dona Paula"] },
        },
      },
    });
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto("/profile/housing");
      for (const section of ["Location", "Budget and rent", "Amenities", "Review and save"]) {
        await nav(page, section).click();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${section} @${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
});
