// What the page shows, kept in its query string so that any view can be linked to: the capsule
// tag, the tab, the search of its issues (`q`), the Dandiset opened from it, and the issue that
// Dandiset's results are filtered to. Other parameters (the `?test` injections) are left as they
// are; the fragment belongs to What's New.
import { isCapsuleTag, isDandisetId } from "./sources";

/** The tabs, the first the one a bare URL opens on. */
export const VIEWS = ["dandisets", "grid", "issues", "status"] as const;
export type View = (typeof VIEWS)[number];

export interface Route {
  tag: string | null;
  view: View;
  dandiset: string | null;
  issue: string | null;
  /** The search of the tag's issues, which its tabs share; a Dandiset's page has none. */
  search: string | null;
}

export const EMPTY_ROUTE: Route = { tag: null, view: "dandisets", dandiset: null, issue: null, search: null };

function readView(value: string | null): View {
  return (VIEWS as readonly (string | null)[]).includes(value) ? (value as View) : "dandisets";
}

export function readRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const tag = params.get("tag");
  const dandiset = params.get("dandiset");
  const issue = params.get("issue");
  const query = params.get("q")?.trim();
  const validDandiset = dandiset !== null && isDandisetId(dandiset) ? dandiset : null;
  return {
    tag: tag !== null && isCapsuleTag(tag) ? tag : null,
    view: readView(params.get("view")),
    dandiset: validDandiset,
    issue: validDandiset !== null && issue ? issue : null,
    search: validDandiset === null && query ? query : null,
  };
}

/** The tab a route shows: a Dandiset's page is one of the Dandisets'. */
export function tabOf(route: Route): View {
  return route.dandiset === null ? route.view : "dandisets";
}

/** The query string for a route, keeping every parameter the route does not own. */
export function writeRoute(search: string, route: Route): string {
  const params = new URLSearchParams(search);
  const values: Record<string, string | null> = {
    tag: route.tag,
    // A Dandiset's page is the same whichever tab it was opened from.
    view: route.view === "dandisets" || route.dandiset !== null ? null : route.view,
    dandiset: route.dandiset,
    issue: route.issue,
    q: route.dandiset === null && route.search ? route.search : null,
  };
  for (const [name, value] of Object.entries(values)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  // The injections are bare flags (`?test&mock_data`); keep them bare rather than `test=`. A
  // search's colons and commas, which a query string may hold as they are, stay readable.
  const query = params
    .toString()
    .replace(/=(?=&|$)/g, "")
    .replace(/%3A/g, ":")
    .replace(/%2C/g, ",");
  return query ? `?${query}` : "";
}

export function sameRoute(a: Route, b: Route): boolean {
  return (
    a.tag === b.tag && a.view === b.view && a.dandiset === b.dandiset && a.issue === b.issue && a.search === b.search
  );
}
