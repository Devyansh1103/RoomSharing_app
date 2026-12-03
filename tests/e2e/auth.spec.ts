import { expect, test, type Page } from "@playwright/test";

/**
 * End-to-end authentication flows in a real browser against the production build.
 *
 * Each test gets a unique client address (X-Forwarded-For) so the per-IP sign-up limit
 * (10/hour) is not shared across tests. That this works at all is the documented
 * limitation: without a trusted proxy in front, the header is client-controlled.
 */
let counter = 0;
const PASSWORD = "tea on the balcony at six";

test.beforeEach(async ({ page }, testInfo) => {
  counter += 1;
  const ip = `10.${testInfo.workerIndex}.${counter}.${testInfo.retry + 1}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
});

function uniqueEmail(tag: string) {
  return `e2e.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function fillSignup(page: Page, { name, email, password, confirm }: Record<string, string>) {
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(confirm ?? password);
  await page.getByLabel("I confirm I am 18 or older.").check();
  await page.getByLabel(/I agree to the/).check();
}

async function signUp(page: Page, name = "Meera Iyer", email = uniqueEmail("user")) {
  await page.goto("/signup");
  await fillSignup(page, { name, email, password: PASSWORD });
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/home");
  return { name, email };
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/status of 40[13]/.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  return errors;
}

test.describe("route protection", () => {
  test("signed-out visitors are sent to login with their destination kept", async ({ page }) => {
    await page.goto("/matches?tab=inquiries");
    await expect(page).toHaveURL(/\/login\?next=%2Fmatches%3Ftab%3Dinquiries$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("every Phase 1 app route is protected", async ({ page }) => {
    for (const path of [
      "/home",
      "/discover/roommates",
      "/discover/rooms",
      "/matches",
      "/messages",
      "/messages/00000000-0000-4000-8000-000000000000",
      "/listings",
      "/profile",
      "/settings",
    ]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login/);
    }
  });

  test("protected API answers 401 JSON (never a redirect) without a session", async ({
    request,
  }) => {
    const response = await request.get("/api/auth/me", { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });

  test("a forged cookie does not get past the server-side gate", async ({ page, context }) => {
    await context.addCookies([
      { name: "rs_session", value: "A".repeat(43), url: "http://localhost:3100" },
    ]);
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login\?.*reason=expired/);
    await expect(page.getByText("Checking your session")).toHaveCount(0);
  });

  test("public pages stay public", async ({ page }) => {
    for (const path of ["/", "/login", "/signup", "/terms", "/privacy"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page, path).not.toHaveURL(/next=/);
    }
  });
});

test.describe("registration", () => {
  test("validates inline and focuses the first problem", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter your full name.")).toBeVisible();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(page.getByLabel("Full name")).toBeFocused();
    await expect(page.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Email address").fill("not-an-email");
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("short");
    await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("password123");
    await expect(page.getByText(/too common/)).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel("Confirm password").fill("something else entirely");
    await page.getByLabel("Confirm password").blur();
    await expect(page.getByText("The passwords don't match.")).toBeVisible();
    await expect(page.getByText(/must be 18 or older/)).toBeVisible();
    await expect(page.getByText(/You need to agree to the Terms/)).toBeVisible();
  });

  test("password visibility toggle", async ({ page }) => {
    await page.goto("/signup");
    const input = page.getByLabel("Password", { exact: true });
    await input.fill(PASSWORD);
    await expect(input).toHaveAttribute("type", "password");
    const toggle = page.getByRole("button", { name: "Show password" }).first();
    await toggle.click();
    await expect(input).toHaveAttribute("type", "text");
    await expect(page.getByRole("button", { name: "Hide password" }).first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("creates an account and lands on Home, signed in with an HttpOnly cookie", async ({
    page,
    context,
  }) => {
    const errors = trackErrors(page);
    const { email } = await signUp(page, "Meera Iyer");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Meera");
    await expect(
      page.getByRole("complementary").getByText(email, { exact: true }).first(),
    ).toBeVisible();

    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === "rs_session");
    expect(session?.httpOnly).toBe(true);
    expect(session?.sameSite).toBe("Lax");
    expect(session?.path).toBe("/");

    // Nothing sensitive in script-readable storage.
    const storage = await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage, cookie: document.cookie }),
    );
    expect(storage).not.toContain(PASSWORD);
    expect(storage).not.toContain(session!.value);
    expect(errors).toEqual([]);
  });

  test("refuses a duplicate email and offers sign-in", async ({ page, browser }) => {
    const email = uniqueEmail("dup");
    const other = await browser.newPage();
    await other.setExtraHTTPHeaders({ "x-forwarded-for": "10.200.0.1" });
    await signUp(other, "First Person", email);
    await other.close();

    await page.goto("/signup");
    await fillSignup(page, {
      name: "Second Person",
      email: email.toUpperCase(),
      password: PASSWORD,
    });
    await page.getByRole("button", { name: "Create account" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "already exists" }).first();
    await expect(alert).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("shows a loading state and blocks double submits", async ({ page }) => {
    await page.route("**/api/auth/register", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.continue();
    });
    await page.goto("/signup");
    await fillSignup(page, {
      name: "Slow Network",
      email: uniqueEmail("slow"),
      password: PASSWORD,
    });
    await page.getByRole("button", { name: "Create account" }).click();
    const busy = page.getByRole("button", { name: "Creating your account…" });
    await expect(busy).toBeVisible();
    await expect(busy).toBeDisabled();
    await expect(page.getByLabel("Email address")).toBeDisabled();
    await page.waitForURL("**/home");
  });
});

test.describe("login and logout", () => {
  test("wrong password shows a generic error; right password continues to the saved destination", async ({
    page,
    context,
  }) => {
    const { email } = await signUp(page);
    await context.clearCookies();

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings/);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("not my password at all");
    await page.getByRole("button", { name: "Sign in" }).click();
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "The email or password is incorrect." });
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();

    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/settings");
    const account = page.getByRole("region", { name: "Account" });
    await expect(account.getByText(email, { exact: true })).toBeVisible();
    await expect(account.getByText("Not verified yet")).toBeVisible();
  });

  test("unknown email gets the same message as a wrong password", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(uniqueEmail("ghost"));
    await page.getByLabel("Password", { exact: true }).fill("whatever it is");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "The email or password is incorrect." }),
    ).toBeVisible();
  });

  test("ignores an off-site ?next= destination", async ({ page, context }) => {
    const { email } = await signUp(page);
    await context.clearCookies();
    await page.goto("/login?next=//evil.example/steal");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/home");
  });

  test("session survives a refresh, and signed-in users skip the login page", async ({ page }) => {
    await signUp(page);
    await page.reload();
    await expect(page).toHaveURL(/\/home$/);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/home$/);
  });

  test("logout ends the session on the server and protected pages close", async ({
    page,
    context,
  }) => {
    await signUp(page);
    const before = (await context.cookies()).find((c) => c.name === "rs_session")!.value;

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login?reason=signed-out");
    await expect(page.getByText("You've signed out.")).toBeVisible();
    expect((await context.cookies()).find((c) => c.name === "rs_session")).toBeUndefined();

    await page.goto("/home");
    await expect(page).toHaveURL(/\/login/);

    // Replaying the old cookie does not work either: the server deleted the session.
    await context.addCookies([{ name: "rs_session", value: before, url: "http://localhost:3100" }]);
    const me = await page.request.get("/api/auth/me");
    expect(me.status()).toBe(401);
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login/);
  });

  test("network failure on login is reported, not swallowed", async ({ page }) => {
    await page.route("**/api/auth/login", (route) => route.abort("internetdisconnected"));
    await page.goto("/login");
    await page.getByLabel("Email address").fill("someone@example.com");
    await page.getByLabel("Password", { exact: true }).fill("anything at all");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "couldn't reach the server" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  test("password reset placeholder explains itself", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByText(/Password reset isn't available yet/)).toBeVisible();
  });
});

test.describe("session expiry while the app is open", () => {
  test("shows a sign-in-again dialog and returns to the page afterwards", async ({ page }) => {
    await page.clock.install();
    await signUp(page);
    await page.goto("/matches");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // The session ends elsewhere (e.g. signed out in another tab).
    const out = await page.request.post("/api/auth/logout", { data: {} });
    expect(out.status()).toBe(200);

    await page.clock.fastForward("05:30");
    const dialog = page.getByRole("dialog", { name: "Your session has ended" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Sign in again" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fmatches&reason=expired/);
    await expect(page.getByText("Your session has ended. Please sign in again")).toBeVisible();
  });
});

test.describe("Phase 1 pages still work when signed in", () => {
  test("every app page renders without errors", async ({ page }) => {
    const errors = trackErrors(page);
    await signUp(page);
    for (const path of [
      "/home",
      "/discover/roommates",
      "/discover/rooms",
      "/matches",
      "/messages",
      "/messages/00000000-0000-4000-8000-000000000000",
      "/listings",
      "/profile",
      "/settings",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("mobile @mobile", () => {
  test("auth pages fit small screens", async ({ page }) => {
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 740 });
      for (const path of ["/", "/login", "/signup"]) {
        await page.goto(path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${path} @${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("sign up, then sign out from the account menu", async ({ page }) => {
    const { name } = await signUp(page, "Kabir Shah");
    await page.getByRole("button", { name: `Account menu for ${name}` }).click();
    await page.getByRole("menuitem", { name: /Sign out/ }).click();
    await page.waitForURL("**/login?reason=signed-out");
    await page.goto("/messages");
    await expect(page).toHaveURL(/\/login/);
  });
});
