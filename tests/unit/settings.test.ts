import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DANDISETS_KEY, JOBS_KEY, THEME_KEY } from "../../src/lib/settings";

// Storing, loading and refusing the theme are @brain-bbqs/ui's (initThemeToggle) and are tested
// there; the app's part is the key, which the toggle and the pre-paint script have to share.
describe("storage keys", () => {
  const { name } = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf-8")) as { name: string };

  it.each([
    [THEME_KEY, "theme"],
    [DANDISETS_KEY, "dandisets"],
    [JOBS_KEY, "jobs"],
  ])("%s is namespaced by this app's package name", (key, suffix) => {
    expect(key).toBe(`${name}.${suffix}`);
  });
});
