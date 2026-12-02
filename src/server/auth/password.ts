import "server-only";
import { hash, verify } from "@node-rs/argon2";

/**
 * Password hashing with argon2id (@node-rs/argon2, maintained Rust bindings, prebuilt
 * binaries — no native toolchain needed).
 *
 * Parameters follow the OWASP Password Storage Cheat Sheet minimum for argon2id:
 * m = 19 MiB, t = 2, p = 1. The PHC string stores salt + parameters, so they can be
 * raised later without breaking existing hashes (see needsRehash).
 */
const ARGON2ID = 2; // Algorithm.Argon2id (const enum; inlined to stay isolatedModules-safe)

export const HASH_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}

/** Constant-time verification (inside the library). Returns false for malformed hashes. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** True when a stored hash uses weaker parameters than HASH_OPTIONS. */
export function needsRehash(passwordHash: string): boolean {
  const match = /^\$argon2id\$v=\d+\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(passwordHash);
  if (!match) return true;
  const [, m, t, p] = match.map(Number);
  return m < HASH_OPTIONS.memoryCost || t < HASH_OPTIONS.timeCost || p < HASH_OPTIONS.parallelism;
}

let dummyHash: Promise<string> | undefined;

/**
 * Spends the same work as a real verification when the email is unknown, so response
 * time does not reveal whether an account exists.
 */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword("timing-equaliser-not-a-real-password");
  await verifyPassword(await dummyHash, password);
}
