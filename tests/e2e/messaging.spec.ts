import { expect, test, type Browser, type Page } from "@playwright/test";
import { createProfileViaApi, isolateClient, signUp, trackErrors } from "./support";

/**
 * Phase 10 messaging, end to end, with two real browser sessions: only a match can start a
 * conversation; messages are saved, then appear live for the other person; unread counts, "Seen"
 * and typing follow; a failed send keeps the text and retries safely; an unmatch ends the
 * conversation live and leaves the history readable.
 */

function uniqueCity() {
  const letters = Array.from({ length: 7 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  return `Msg${letters}`;
}

let salt = 0;
test.beforeEach(async ({ page }, testInfo) => {
  salt += 1;
  await isolateClient(page, 120 + testInfo.title.length + salt);
});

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

/** A member in their own browser context (their own cookies and live connection). */
async function member(browser: Browser, name: string, city: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  salt += 1;
  await isolateClient(page, 200 + salt);
  await signUp(page, `${name} Test`);
  const profile = await createProfileViaApi(page, { displayName: name });
  await setUpPreferences(page, city);
  return { context, page, profileId: profile.id };
}

type Member = Awaited<ReturnType<typeof member>>;

/** Both like each other through the API; returns the match id. */
async function match(a: Member, b: Member): Promise<string> {
  const first = await a.page.request.post(`/api/discovery/roommates/${b.profileId}/action`, {
    data: { action: "LIKE" },
  });
  expect((await first.json()).match).toBeNull();
  const second = await b.page.request.post(`/api/discovery/roommates/${a.profileId}/action`, {
    data: { action: "LIKE" },
  });
  return (await second.json()).match.id as string;
}

async function openConversation(m: Member, matchId: string): Promise<string> {
  const r = await m.page.request.post(`/api/matches/${matchId}/conversation`);
  expect([200, 201]).toContain(r.status());
  return (await r.json()).conversationId as string;
}

const composer = (page: Page) => page.getByRole("textbox", { name: /^Message / });
const messages = (page: Page) => page.getByRole("list", { name: /^Messages with / });

test("two matched members chat live: unread, seen, typing, and unmatch ends it", async ({
  browser,
}) => {
  const city = uniqueCity();
  const meera = await member(browser, "Meera", city);
  const riya = await member(browser, "Riya", city);
  const errors = [...trackErrors(meera.page), ...trackErrors(riya.page)];
  const matchId = await match(meera, riya);

  // Meera starts the conversation from the match page.
  await meera.page.goto(`/matches/${matchId}`);
  await meera.page.getByRole("button", { name: "Message Riya" }).click();
  await expect(meera.page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
  const conversationId = meera.page.url().split("/").pop()!;
  await expect(meera.page.getByText("You and Riya matched")).toBeVisible();

  // Riya has her messages list open before anything is sent.
  await riya.page.goto("/messages");
  const riyaRow = riya.page.getByRole("link", { name: /Meera/ });
  await expect(riyaRow).toBeVisible();

  // Enter sends; Shift+Enter is a new line.
  await composer(meera.page).fill("Hi Riya!");
  await composer(meera.page).press("Shift+Enter");
  await composer(meera.page).pressSequentially("Free to talk on Sunday?");
  await composer(meera.page).press("Enter");
  const sent = messages(meera.page).getByText(/Hi Riya!\s+Free to talk on Sunday\?/);
  await expect(sent).toBeVisible();
  await expect(meera.page.getByText(/· Sent$/)).toBeVisible();
  await expect(composer(meera.page)).toHaveValue("");

  // It reaches Riya's list live, as unread (no reload).
  await expect(riyaRow).toContainText("Free to talk on Sunday?");
  await expect(riyaRow).toContainText("1 unread");
  await expect(
    riya.page.getByRole("navigation", { name: "Main" }).first().getByText("1 unread"),
  ).toBeVisible();

  // Riya opens it: read, so Meera sees "Seen" live and Riya's unread count clears.
  await riyaRow.click();
  await expect(messages(riya.page).getByText(/Hi Riya!/)).toBeVisible();
  await expect(meera.page.getByText(/· Seen$/)).toBeVisible();
  await expect(riya.page.getByRole("link", { name: /Meera/ })).not.toContainText("unread");

  // Typing shows for the other person only.
  await composer(riya.page).pressSequentially("Sunday works");
  await expect(meera.page.getByText("Riya is typing…")).toBeVisible();
  await composer(riya.page).press("Enter");
  await expect(messages(meera.page).getByText("Sunday works")).toBeVisible();
  await expect(meera.page.getByText("Riya is typing…")).toBeHidden();

  // History survives a reload, in order.
  await meera.page.reload();
  await expect(messages(meera.page).getByRole("listitem")).toHaveCount(2);
  await expect(messages(meera.page).getByRole("listitem").last()).toContainText("Sunday works");

  // Riya unmatches: Meera's open chat ends live; the history stays; no composer.
  const unmatched = await riya.page.request.post(`/api/matches/${matchId}/unmatch`);
  expect(unmatched.status()).toBe(200);
  await expect(meera.page.getByRole("status").getByText("Conversation ended")).toBeVisible();
  await expect(composer(meera.page)).toHaveCount(0);
  await expect(messages(meera.page).getByText("Sunday works")).toBeVisible();
  // And the API refuses a message anyway.
  const late = await meera.page.request.post(`/api/conversations/${conversationId}/messages`, {
    data: { clientId: crypto.randomUUID(), body: "still there?" },
  });
  expect(late.status()).toBe(409);

  await meera.context.close();
  await riya.context.close();
  expect(errors).toEqual([]);
});

test("a failed send keeps the text and retries without a duplicate", async ({ browser }) => {
  const city = uniqueCity();
  const asha = await member(browser, "Asha", city);
  const bina = await member(browser, "Bina", city);
  const conversationId = await openConversation(asha, await match(asha, bina));
  const page = asha.page;

  await page.goto(`/messages/${conversationId}`);
  // The first attempt never reaches the server.
  let failed = false;
  await page.route(`**/api/conversations/${conversationId}/messages`, async (route) => {
    if (route.request().method() === "POST" && !failed) {
      failed = true;
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  await composer(page).fill("Is the room still free?");
  await composer(page).press("Enter");
  await expect(page.getByRole("alert").getByText(/Not sent/)).toBeVisible();
  await expect(page.getByText("· Sent")).toHaveCount(0);
  await expect(composer(page)).toHaveValue("Is the room still free?");

  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/· Sent$/)).toBeVisible();
  await expect(composer(page)).toHaveValue("");
  const history = await bina.page.request.get(`/api/conversations/${conversationId}/messages`);
  expect((await history.json()).messages).toHaveLength(1);

  await asha.context.close();
  await bina.context.close();
});

test("someone else's conversation, or an unknown one, isn't available", async ({
  page,
  browser,
}) => {
  const city = uniqueCity();
  const a = await member(browser, "Tara", city);
  const b = await member(browser, "Uma", city);
  const conversationId = await openConversation(a, await match(a, b));
  const r = await a.page.request.post(`/api/conversations/${conversationId}/messages`, {
    data: { clientId: crypto.randomUUID(), body: "private hello" },
  });
  expect(r.status()).toBe(201);
  await a.context.close();
  await b.context.close();

  await signUp(page, "Outsider Person");
  for (const id of [conversationId, "00000000-0000-4000-8000-000000000000"]) {
    await page.goto(`/messages/${id}`);
    await expect(page.getByRole("heading", { name: "Conversation not available" })).toBeVisible();
    await expect(page.getByText("private hello")).toHaveCount(0);
  }
  const api = await page.request.get(`/api/conversations/${conversationId}/messages`);
  expect(api.status()).toBe(404);
  await page.goto("/messages");
  await expect(page.getByRole("heading", { name: "No conversations yet" })).toBeVisible();
});

test.describe("mobile @mobile", () => {
  test("list and conversation take turns on a small screen", async ({ browser }) => {
    const city = uniqueCity();
    const a = await member(browser, "Kavya", city);
    const b = await member(browser, "Leela", city);
    await a.page.setViewportSize({ width: 375, height: 740 });
    const conversationId = await openConversation(a, await match(a, b));

    await a.page.goto("/messages");
    await a.page.getByRole("link", { name: /Leela/ }).click();
    await expect(a.page).toHaveURL(new RegExp(`/messages/${conversationId}$`));
    await expect(composer(a.page)).toBeVisible();
    await composer(a.page).fill("Hello from my phone");
    await a.page.getByRole("button", { name: "Send message" }).click();
    await expect(messages(a.page).getByText("Hello from my phone")).toBeVisible();
    const overflow = await a.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await a.page.getByRole("link", { name: "Back to all messages" }).click();
    await expect(a.page.getByRole("link", { name: /Leela/ })).toContainText("You: Hello");

    await a.context.close();
    await b.context.close();
  });
});
