import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "@/server/db";

/**
 * Photo storage (decision D33). The rest of the app talks only to this interface, so the
 * production provider (TRD §2: S3-compatible private bucket or managed image service —
 * not chosen yet) can replace the database driver without touching profile code.
 *
 * Storage keys are random (128-bit) and never derived from user input or filenames, so
 * path traversal and filename leaks are impossible by construction.
 */
export interface PhotoStorage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  /** Idempotent. */
  delete(key: string): Promise<void>;
}

const KEY_PATTERN = /^(profile|listing)-photos\/[a-f0-9]{32}\.webp$/;

/** A fresh random key. The prefix is a fixed literal, never user input. */
export function newPhotoKey(kind: "profile" | "listing" = "profile"): string {
  return `${kind}-photos/${randomBytes(16).toString("hex")}.webp`;
}

export function isValidPhotoKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

/** Bytes in PostgreSQL (`media_objects`). Private: no URL ever points at storage directly. */
class DatabasePhotoStorage implements PhotoStorage {
  async put(key: string, data: Buffer, contentType: string) {
    if (!isValidPhotoKey(key)) throw new Error("Invalid storage key");
    await getDb().mediaObject.create({
      data: { key, contentType, byteSize: data.byteLength, data: new Uint8Array(data) },
    });
  }

  async get(key: string) {
    if (!isValidPhotoKey(key)) return null;
    const row = await getDb().mediaObject.findUnique({
      where: { key },
      select: { data: true, contentType: true },
    });
    return row ? { data: Buffer.from(row.data), contentType: row.contentType } : null;
  }

  async delete(key: string) {
    if (!isValidPhotoKey(key)) return;
    await getDb().mediaObject.deleteMany({ where: { key } });
  }
}

let storage: PhotoStorage | undefined;

export function getPhotoStorage(): PhotoStorage {
  storage ??= new DatabasePhotoStorage();
  return storage;
}
