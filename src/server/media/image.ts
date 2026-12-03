import "server-only";
import sharp from "sharp";
import { PHOTO_LIMITS } from "@/lib/profile/catalog";

/**
 * Validates and normalises an uploaded photo — profile or listing (TRD §12).
 *
 * 1. The real format is detected from the file's magic bytes — the declared content type
 *    and any filename are not trusted. Only JPEG, PNG and WebP are accepted (no SVG, GIF,
 *    HEIC or anything that can carry script).
 * 2. sharp decodes it with a pixel limit (decompression-bomb guard) and fails on corrupt data.
 * 3. It is re-encoded as WebP: orientation applied, resized to fit the stored size, and ALL
 *    metadata (EXIF incl. GPS location, XMP, ICC comments) dropped. Only these new bytes
 *    are stored, so nothing from the original file reaches other users.
 */

export type ImageProblem =
  | { code: "unsupported-type"; message: string }
  | { code: "invalid-image"; message: string }
  | { code: "too-small"; message: string }
  | { code: "bad-shape"; message: string };

export type ProcessedImage = {
  ok: true;
  data: Buffer;
  contentType: "image/webp";
  width: number;
  height: number;
};

const MAX_INPUT_PIXELS = 40_000_000;

export type DetectedFormat = "jpeg" | "png" | "webp";

/** Format from magic bytes, or null when it isn't one we accept. */
export function detectImageFormat(bytes: Uint8Array): DetectedFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((byte, index) => bytes[index] === byte)) return "png";
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

const UNSUPPORTED: ImageProblem = {
  code: "unsupported-type",
  message: "Use a JPEG, PNG or WebP image.",
};

export interface ImageRules {
  minDimension: number;
  maxStoredDimension: number;
  /** Message when the image is too long and narrow. */
  shapeMessage: string;
}

export function processProfileImage(input: Buffer) {
  return processImage(input, {
    minDimension: PHOTO_LIMITS.minDimension,
    maxStoredDimension: PHOTO_LIMITS.maxStoredDimension,
    shapeMessage: "This image is too long and narrow for a profile photo.",
  });
}

/** Same pipeline for every uploaded image; only the size rules differ (profile vs listing). */
export async function processImage(
  input: Buffer,
  rules: ImageRules,
): Promise<ProcessedImage | { ok: false; problem: ImageProblem }> {
  const detected = detectImageFormat(input);
  if (!detected) return { ok: false, problem: UNSUPPORTED };

  let metadata: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    metadata = await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    }).metadata();
  } catch {
    return {
      ok: false,
      problem: { code: "invalid-image", message: "This image couldn't be read. Try another file." },
    };
  }
  if (metadata.format !== detected) return { ok: false, problem: UNSUPPORTED };

  const { width = 0, height = 0 } = metadata;
  if (width < rules.minDimension || height < rules.minDimension) {
    return {
      ok: false,
      problem: {
        code: "too-small",
        message: `Use an image at least ${rules.minDimension}×${rules.minDimension} pixels.`,
      },
    };
  }
  if (Math.max(width, height) / Math.min(width, height) > 3) {
    return {
      ok: false,
      problem: {
        code: "bad-shape",
        message: rules.shapeMessage,
      },
    };
  }

  try {
    const { data, info } = await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
      animated: false,
    })
      .autoOrient()
      .resize({
        width: rules.maxStoredDimension,
        height: rules.maxStoredDimension,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, data, contentType: "image/webp", width: info.width, height: info.height };
  } catch {
    return {
      ok: false,
      problem: { code: "invalid-image", message: "This image couldn't be read. Try another file." },
    };
  }
}
