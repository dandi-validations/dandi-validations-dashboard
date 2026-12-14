// Shared harness for tests that boot the real src/main.ts against the real index.html markup.
// Each test file gets its own module registry, so importing main.ts runs its top-level wiring
// exactly once per file; boot with the URL search params the scenario needs before that first
// import (one file per boot scenario, e.g. main.smoke.test.ts and main.mock-data.test.ts).
// The import stays here, in the app's own code, so Vitest transforms it and a test file's
// `vi.mock` calls apply to what main.ts imports.
import { gzipSync } from "node:zlib";
import { createMainHarness, routeFetch, textResponse, type FetchRouter } from "@brain-bbqs/test-utils/vitest";
import { mockFiles } from "../../../src/lib/mockData";

export const { bootMain } = createMainHarness({ importMain: () => import("../../../src/main") });
export { el } from "@brain-bbqs/test-utils/vitest";

/**
 * A file as GitHub serves it, as a real Response whose body can be read as bytes: text, or a `.gz`
 * copy as the gzip it is, which the mock records hold unpacked.
 */
export function fileResponse(url: string, text: string): Response {
  return new Response(url.endsWith(".gz") ? gzipSync(text) : text);
}

/** GitHub as main.ts reads it, serving the mock records at their real URLs and a 404 for the rest. */
export function githubFetch(files: Map<string, string> = mockFiles()): FetchRouter {
  return routeFetch([
    { match: (url) => files.has(url), respond: (url) => fileResponse(url, files.get(url) ?? "") },
    { match: () => true, respond: textResponse("404: Not Found", 404, false) },
  ]);
}

/** jsdom draws nothing, so scrolling to the top of a new view is a no-op here. */
export function stubScrolling(): void {
  window.scrollTo = () => {};
  // jsdom lays nothing out, so it has no scrollIntoView for the search's suggestions to call.
  Element.prototype.scrollIntoView = () => {};
}

/** Clicks the link or button whose text is `text`, inside `root`. */
export function clickText(root: ParentNode, selector: string, text: string): void {
  const match = [...root.querySelectorAll<HTMLElement>(selector)].find((node) => node.textContent?.trim() === text);
  if (!match) throw new Error(`No ${selector} reads "${text}"`);
  match.click();
}
