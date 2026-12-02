// Launches Vitest with a normalised working directory.
// On Windows, a cwd with a lower-case drive letter ("d:\repo", as some editors open it)
// makes Vitest load its runner twice ("d:/…" and "D:/…") and every suite fails with
// "Cannot read properties of undefined (reading 'config')". Upper-casing the drive
// letter before Vitest starts avoids the duplicate module instances.
import { pathToFileURL } from "node:url";
import path from "node:path";

if (process.platform === "win32") {
  const cwd = process.cwd();
  const fixed = cwd.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
  if (fixed !== cwd) process.chdir(fixed);
}

const cli = path.join(process.cwd(), "node_modules", "vitest", "vitest.mjs");
await import(pathToFileURL(cli).href);
