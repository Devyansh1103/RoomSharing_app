import { describe, expect, it } from "vitest";
import { computeCompletion, type CompletionInput } from "@/lib/profile/completion";
import { buildPublicProfile, photoNotice, type PublicViewSource } from "@/lib/profile/public-view";
import {
  createProfileSchema,
  interestsSchema,
  promptsSchema,
  updateProfileSchema,
} from "@/lib/profile/validation";
import { detectImageFormat } from "@/server/media/image";
import { isValidPhotoKey, newPhotoKey } from "@/server/media/storage";

const EMPTY: CompletionInput = {
  displayName: "Asha",
  occupationCategory: "STUDENT",
  bio: null,
  interestCount: 0,
  promptAnswerCount: 0,
  photo: null,
};

describe("computeCompletion", () => {
  it("counts seven transparent items (Phase 4 lifestyle, Phase 5 housing)", () => {
    expect(computeCompletion(EMPTY)).toMatchObject({ done: 1, total: 7, percent: 14 });
    const base = {
      ...EMPTY,
      bio: "Hi",
      interestCount: 3,
      promptAnswerCount: 1,
      photo: { moderationStatus: "PENDING" as const },
    };
    expect(computeCompletion(base)).toMatchObject({ done: 5, percent: 71 });
    expect(computeCompletion({ ...base, lifestyleAnswered: true })).toMatchObject({
      done: 6,
      percent: 86,
    });
    const full = computeCompletion({ ...base, lifestyleAnswered: true, housingAnswered: true });
    expect(full).toMatchObject({ done: 7, percent: 100 });
    expect(full.items.map((i) => i.id)).toEqual([
      "basics",
      "bio",
      "interests",
      "photo",
      "prompts",
      "lifestyle",
      "housing",
    ]);
  });

  it("needs 3 interests, ignores whitespace-only bios and rejected photos", () => {
    const result = computeCompletion({
      ...EMPTY,
      bio: "   ",
      interestCount: 2,
      photo: { moderationStatus: "REJECTED" },
    });
    expect(result.items.filter((i) => i.done).map((i) => i.id)).toEqual(["basics"]);
  });

  it("does not reward extra optional data beyond each item", () => {
    const a = computeCompletion({ ...EMPTY, interestCount: 3, promptAnswerCount: 1 });
    const b = computeCompletion({ ...EMPTY, interestCount: 12, promptAnswerCount: 3 });
    expect(a.percent).toBe(b.percent);
  });
});

const SOURCE: PublicViewSource = {
  id: "p1",
  displayName: "Asha",
  occupationCategory: "STUDENT",
  occupationTitle: "B.Arch student",
  bio: "Hello",
  prompts: { enjoy: "Running", looking_for: null },
  interests: [{ slug: "running", label: "Running", category: "SPORTS" }],
  photo: { url: "/api/profile-photos/x", width: 10, height: 10, moderationStatus: "APPROVED" },
  visibility: "DISCOVERABLE",
};

describe("buildPublicProfile", () => {
  it("Discoverable: full public fields, only answered prompts", () => {
    const view = buildPublicProfile(SOURCE)!;
    expect(view).toMatchObject({
      bio: "Hello",
      occupationTitle: "B.Arch student",
      detailsRestricted: false,
    });
    expect(view.prompts.map((p) => p.key)).toEqual(["enjoy"]);
    expect(view.photo).toEqual({ url: "/api/profile-photos/x", width: 10, height: 10 });
  });

  it("Limited: withholds bio, role and answers", () => {
    const view = buildPublicProfile({ ...SOURCE, visibility: "LIMITED" })!;
    expect(view).toMatchObject({
      bio: null,
      occupationTitle: null,
      prompts: [],
      detailsRestricted: true,
    });
    expect(view.interests).toHaveLength(1);
    expect(view.photo).not.toBeNull();
  });

  it("Hidden: nothing at all", () => {
    expect(buildPublicProfile({ ...SOURCE, visibility: "HIDDEN" })).toBeNull();
  });

  it("never shows an unmoderated or rejected photo to others", () => {
    for (const moderationStatus of ["PENDING", "REJECTED"] as const) {
      const view = buildPublicProfile({ ...SOURCE, photo: { ...SOURCE.photo!, moderationStatus } });
      expect(view!.photo).toBeNull();
    }
    expect(photoNotice({ moderationStatus: "PENDING" })).toBe("pending-review");
    expect(photoNotice(null)).toBe("none");
  });

  it("never carries moderation status or visibility in the output", () => {
    const text = JSON.stringify(buildPublicProfile(SOURCE));
    expect(text).not.toMatch(/moderationStatus|visibility|APPROVED/);
  });
});

describe("profile validation", () => {
  it("normalises optional text: blank means not provided", () => {
    const parsed = createProfileSchema.parse({
      displayName: "  Asha  ",
      occupationCategory: "STUDENT",
      occupationTitle: "   ",
      bio: "\n\n  ",
    });
    expect(parsed).toMatchObject({ displayName: "Asha", occupationTitle: null, bio: null });
  });

  it("keeps line breaks in bios but strips control characters", () => {
    const parsed = createProfileSchema.parse({
      displayName: "Asha",
      occupationCategory: "STUDENT",
      bio: "Line one\u0007\r\nLine two",
    });
    expect(parsed.bio).toBe("Line one\nLine two");
  });

  it("rejects unknown prompt keys and duplicate interests", () => {
    expect(promptsSchema.safeParse({ secret: "x" }).success).toBe(false);
    expect(interestsSchema.safeParse(["gym", "gym"]).success).toBe(false);
    expect(interestsSchema.safeParse(["Gym"]).success).toBe(false);
  });

  it("requires a version and at least one field to update", () => {
    expect(updateProfileSchema.safeParse({ bio: "x" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ version: 1, bio: null }).success).toBe(true);
  });
});

describe("image format detection (magic bytes)", () => {
  it("recognises JPEG, PNG and WebP and nothing else", () => {
    expect(detectImageFormat(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(
      detectImageFormat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe("png");
    expect(detectImageFormat(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(detectImageFormat(Buffer.from("GIF89a"))).toBeNull();
    expect(detectImageFormat(Buffer.from("<svg xmlns="))).toBeNull();
    expect(detectImageFormat(new Uint8Array(0))).toBeNull();
  });
});

describe("storage keys", () => {
  it("are random and can never contain a path from user input", () => {
    const keys = new Set(Array.from({ length: 100 }, newPhotoKey));
    expect(keys.size).toBe(100);
    for (const key of keys) expect(isValidPhotoKey(key)).toBe(true);
    for (const bad of [
      "../x.webp",
      "profile-photos/../../etc/passwd",
      "profile-photos/abc.webp",
      "/etc/passwd",
    ]) {
      expect(isValidPhotoKey(bad)).toBe(false);
    }
  });
});
