import { expect, test } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, testImage, trackErrors } from "./support";

test.beforeEach(async ({ page }, testInfo) => {
  await isolateClient(page, testInfo.title.length + testInfo.retry);
});

test.describe("profile creation", () => {
  test("a new member is invited to create a profile", async ({ page }) => {
    await signUp(page);
    await expect(page.getByRole("link", { name: "Create your profile" })).toBeVisible();
    await page.goto("/profile");
    await expect(page.getByText("You haven't created your profile yet")).toBeVisible();
    await page.getByRole("link", { name: "Create your profile" }).click();
    await page.waitForURL("**/profile/setup");
    await expect(page.getByText("Step 1 of 6: The basics")).toBeVisible();
  });

  test("step validation blocks Continue and points at the problem", async ({ page }) => {
    await signUp(page, "Asha Rao");
    await page.goto("/profile/setup");
    await expect(page.getByLabel("Display name")).toHaveValue("Asha");
    await page.getByLabel("Display name").fill("   ");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Enter the name you'd like people to see.")).toBeVisible();
    await expect(page.getByText("Choose what best describes you.")).toBeVisible();
    await expect(page.getByText("Step 1 of 6")).toBeVisible();
  });

  test("full wizard: data survives Back, preview is accurate, save creates the profile", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await signUp(page, "Kabir Shah");
    await page.goto("/profile/setup");

    // 1 · Basics
    await page.getByLabel("Working professional").check();
    await page.getByLabel("Role or field of study").fill("Data analyst");
    await page.getByRole("button", { name: "Continue" }).click();

    // 2 · About
    await expect(page.getByText("Step 2 of 6: About you")).toBeVisible();
    await page
      .getByLabel("Tell others a little about yourself")
      .fill("Early riser, keeps the kitchen tidy.");
    await page.getByLabel("What do you enjoy doing?").fill("Weekend treks and board games.");
    // Back and forward again: input is kept.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Role or field of study")).toHaveValue("Data analyst");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Tell others a little about yourself")).toHaveValue(
      "Early riser, keeps the kitchen tidy.",
    );
    await page.getByRole("button", { name: "Continue" }).click();

    // 3 · Interests: select, deselect, select
    await expect(page.getByText("Step 3 of 6: Interests")).toBeVisible();
    for (const label of ["Badminton", "Cooking", "Anime", "Board games"]) {
      await page.getByRole("button", { name: label, exact: true }).click();
    }
    await expect(page.getByRole("button", { name: "Anime", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Remove Anime" }).click();
    await expect(page.getByRole("button", { name: "Anime", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByText("3 chosen · up to 12")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 4 · Photo: preview before upload
    await expect(page.getByText("Step 4 of 6: Photo")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: "me.png",
      mimeType: "image/png",
      buffer: await testImage("png"),
    });
    await expect(page.getByRole("button", { name: "Replace photo" })).toBeVisible();
    await expect(page.locator('img[src^="blob:"]')).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 5 · Privacy
    await page.getByLabel("Discoverable").check();
    await expect(
      page.getByText(/Signed-in members can see your name, photo, what you do, bio/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 6 · Preview
    await expect(page.getByText("Step 6 of 6: Preview")).toBeVisible();
    const card = page.getByRole("article");
    await expect(card.getByRole("heading", { name: "Kabir" })).toBeVisible();
    await expect(card.getByText("Data analyst")).toBeVisible();
    await expect(card.getByText("Early riser, keeps the kitchen tidy.")).toBeVisible();
    await expect(card.getByText("Board games")).toBeVisible();
    await expect(page.getByText("Weekend treks and board games.")).toBeVisible();
    await expect(page.getByText(/Your photo is waiting for review/)).toBeVisible();
    await expect(page.getByText(/email|phone/i).filter({ hasText: "@" })).toHaveCount(0);

    await page.getByRole("button", { name: "Save profile" }).click();
    await page.waitForURL("**/profile");
    await expect(page.getByText("Profile created")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kabir", level: 2 })).toBeVisible();
    // 5 of 7: everything except lifestyle (Phase 4) and housing (Phase 5).
    await expect(page.getByText("Profile 71% complete")).toBeVisible();
    await expect(page.getByText("Photo waiting for review")).toBeVisible();
    // The owner sees their own (pending) photo, including in the navigation.
    await expect(page.locator('aside img[src^="/api/profile-photos/"]')).toBeVisible();

    // Refresh: everything persisted.
    await page.reload();
    await expect(page.getByText("Weekend treks and board games.")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("an existing profile can't be created twice; setup redirects to edit", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    await page.goto("/profile/setup");
    await page.waitForURL("**/profile/edit");
  });
});

test.describe("photo checks in the browser", () => {
  test("rejects wrong types and tiny images before uploading", async ({ page }) => {
    await signUp(page);
    await page.goto("/profile/setup");
    await page.getByLabel("Student").check();
    for (let i = 0; i < 3; i++)
      await page.getByRole("button", { name: /Continue|Skip for now/ }).click();
    const input = page.locator('input[type="file"]');

    await input.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello"),
    });
    await expect(page.getByText("Use a JPEG, PNG or WebP image.")).toBeVisible();

    await input.setInputFiles({
      name: "tiny.png",
      mimeType: "image/png",
      buffer: await testImage("png", 120, 120),
    });
    await expect(page.getByText("Use an image at least 200×200 pixels.")).toBeVisible();

    await input.setInputFiles({
      name: "broken.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2]),
    });
    await expect(page.getByText("This image couldn't be read. Try another file.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose a photo" })).toBeVisible();
  });
});

test.describe("profile editing", () => {
  test("prefilled form, save feedback, no-op save disabled, preview of unsaved changes", async ({
    page,
  }) => {
    await signUp(page);
    await createProfileViaApi(page);
    await page.goto("/profile/edit");

    await expect(page.getByLabel("Display name")).toHaveValue("Meera");
    await expect(page.getByLabel("Tell others a little about yourself")).toHaveValue(
      "Calm and tidy.",
    );
    await expect(page.getByRole("button", { name: "Badminton", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "No changes to save" })).toBeDisabled();

    await page
      .getByLabel("Tell others a little about yourself")
      .fill("Updated: calm, tidy, likes plants.");
    await page.getByRole("button", { name: "Gardening", exact: true }).click();

    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "How others will see you" });
    await expect(dialog.getByText("Includes your unsaved changes.")).toBeVisible();
    await expect(dialog.getByText("Updated: calm, tidy, likes plants.")).toBeVisible();
    await dialog.getByRole("button", { name: "Close preview" }).click();

    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();
    await expect(page.getByRole("button", { name: "No changes to save" })).toBeDisabled();

    await page.goto("/profile");
    await expect(page.getByText("Updated: calm, tidy, likes plants.")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Interests" }).getByText("Gardening"),
    ).toBeVisible();
  });

  test("invalid edits are reported and not saved", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    await page.goto("/profile/edit");
    await page.getByLabel("Display name").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter the name you'd like people to see.")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Please fix the highlighted fields." }),
    ).toBeVisible();
    const saved = await (await page.request.get("/api/profile/me")).json();
    expect(saved.profile.displayName).toBe("Meera");
  });

  test("a stale tab gets a conflict instead of overwriting newer edits", async ({
    page,
    context,
  }) => {
    await signUp(page);
    await createProfileViaApi(page);
    const other = await context.newPage();
    await other.goto("/profile/edit");
    await page.goto("/profile/edit");

    await other
      .getByLabel("Tell others a little about yourself")
      .fill("Saved first, in the other tab.");
    await other.getByRole("button", { name: "Save changes" }).click();
    await expect(other.getByText("Profile saved")).toBeVisible();

    await page
      .getByLabel("Tell others a little about yourself")
      .fill("Saved second, from a stale tab.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "changed somewhere else" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Load latest version/ }).click();
    await expect(page.getByLabel("Tell others a little about yourself")).toHaveValue(
      "Saved first, in the other tab.",
    );
  });

  test("photo upload, server failure message, replace and remove", async ({ page }) => {
    await signUp(page);
    await createProfileViaApi(page);
    await page.goto("/profile/edit");
    const input = page.locator('input[type="file"]');
    // Choosing a file before React has attached its change handler would be silently ignored.
    await expect
      .poll(() =>
        input.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps"))),
      )
      .toBe(true);

    await input.setInputFiles({
      name: "a.jpg",
      mimeType: "image/jpeg",
      buffer: await testImage("jpeg"),
    });
    await expect(page.getByText("Photo added")).toBeVisible();
    await expect(page.getByText("Waiting for review — only you can see it for now")).toBeVisible();
    const firstSrc = await page
      .locator('img[src^="/api/profile-photos/"]')
      .first()
      .getAttribute("src");

    // Server-side failure is reported, not swallowed; the existing photo stays.
    await page.route("**/api/profile/me/photo", (route) =>
      route.request().method() === "PUT"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({
              error: {
                code: "INTERNAL_ERROR",
                message: "Something went wrong on our side. Please try again.",
              },
            }),
          })
        : route.continue(),
    );
    await input.setInputFiles({
      name: "b.png",
      mimeType: "image/png",
      buffer: await testImage("png"),
    });
    await expect(
      page.getByRole("alert").filter({ hasText: "Something went wrong on our side" }),
    ).toBeVisible();
    await page.unroute("**/api/profile/me/photo");

    await input.setInputFiles({
      name: "c.webp",
      mimeType: "image/webp",
      buffer: await testImage("webp"),
    });
    await expect(page.getByText("Photo replaced")).toBeVisible();
    const secondSrc = await page
      .locator('img[src^="/api/profile-photos/"]')
      .first()
      .getAttribute("src");
    expect(secondSrc).not.toBe(firstSrc);
    expect((await page.request.get(firstSrc!)).status()).toBe(404);

    await page.getByRole("button", { name: "Remove photo" }).click();
    await page
      .getByRole("dialog", { name: "Remove your photo?" })
      .getByRole("button", { name: "Remove photo" })
      .click();
    await expect(page.getByText("Photo removed")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose a photo" })).toBeVisible();
    expect((await page.request.get(secondSrc!)).status()).toBe(404);
  });
});

test.describe("privacy", () => {
  test("visibility drives the preview, and Hidden profiles 404 for other members", async ({
    page,
    browser,
  }) => {
    await signUp(page);
    const profile = await createProfileViaApi(page, { visibility: "LIMITED" });

    const otherContext = await browser.newContext({ baseURL: "http://localhost:3100" });
    const other = await otherContext.newPage();
    await other.setExtraHTTPHeaders({ "x-forwarded-for": "10.99.1.1" });
    await signUp(other, "Other Person");

    const limited = await (await other.request.get(`/api/profiles/${profile.id}`)).json();
    expect(limited.profile).toMatchObject({ bio: null, detailsRestricted: true });
    expect(JSON.stringify(limited)).not.toMatch(/@example\.com|userId|email/);

    await page.goto("/profile/edit");
    await page.getByLabel("Hidden").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();

    expect((await other.request.get(`/api/profiles/${profile.id}`)).status()).toBe(404);
    await page.goto("/profile");
    await page.getByRole("tab", { name: "How others see you" }).click();
    await expect(page.getByText("Your profile is hidden")).toBeVisible();
    await otherContext.close();
  });
});

test.describe("mobile @mobile", () => {
  test("profile pages fit a phone screen", async ({ page }) => {
    await signUp(page);
    await page.goto("/profile/setup");
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 740 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `setup @${width}`).toBeLessThanOrEqual(0);
    }
    await createProfileViaApi(page);
    for (const path of ["/profile", "/profile/edit"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
