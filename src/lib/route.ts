// What the page shows, kept in its query string so that any view can be linked to: the capsule
// tag, the Dandiset opened from it, and the issue that Dandiset's results are filtered to. Other
// parameters (the `?test` injections) are left as they are; the fragment belongs to What's New.
import { isCapsuleTag, isDandisetId } from "./sources";

export interface Route {
  tag: string | null;
  dandiset: string | null;
  issue: string | null;
}

export const EMPTY_ROUTE: Route = { tag: null, dandiset: null, issue: null };

export function readRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const tag = params.get("tag");
  const dandiset = params.get("dandiset");
  const issue = params.get("issue");
  const validDandiset = dandiset !== null && isDandisetId(dandiset) ? dandiset : null;
  return {
    tag: tag !== null && isCapsuleTag(tag) ? tag : null,
    dandiset: validDandiset,
    issue: validDandiset !== null && issue ? issue : null,
  };
}

/** The query string for a route, keeping every parameter the route does not own. */
export function writeRoute(search: string, route: Route): string {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(route) as [keyof Route, string | null][]) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  // The injections are bare flags (`?test&mock_data`); keep them bare rather than `test=`.
  const query = params.toString().replace(/=(?=&|$)/g, "");
  return query ? `?${query}` : "";
}

export function sameRoute(a: Route, b: Route): boolean {
  return a.tag === b.tag && a.dandiset === b.dandiset && a.issue === b.issue;
}
