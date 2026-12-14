// Where the page is, kept in its query string so that any view can be linked to: the capsule tag, the
// tab, the Dandiset opened from it, and the issue that Dandiset's results are filtered to. How the page
// is set up there follows in parameters of its own (see pageState.ts). Other parameters (the `?test`
// injections) are left as they are; the fragment belongs to What's New.
import { PAGE_PARAMS } from "./pageState";
import { isCapsuleTag, isDandisetId } from "./sources";

/** The tabs, the first the one a bare URL opens on. */
export const VIEWS = ["dandisets", "grid", "issues", "status"] as const;
export type View = (typeof VIEWS)[number];

export interface Route {
  /** The capsule tag, or null for the newest. */
  tag: string | null;
  view: View;
  dandiset: string | null;
  issue: string | null;
}

export const EMPTY_ROUTE: Route = { tag: null, view: "dandisets", dandiset: null, issue: null };

const ROUTE_PARAMS = ["tag", "view", "dandiset", "issue"] as const;

function readView(value: string | null): View {
  return VIEWS.find((view) => view === value) ?? "dandisets";
}

export function readRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const tag = params.get("tag");
  const dandiset = params.get("dandiset");
  const issue = params.get("issue");
  const validDandiset = dandiset !== null && isDandisetId(dandiset) ? dandiset : null;
  return {
    tag: tag !== null && isCapsuleTag(tag) ? tag : null,
    view: readView(params.get("view")),
    dandiset: validDandiset,
    issue: validDandiset !== null && issue ? issue : null,
  };
}

/** The tab a route shows: a Dandiset's page is one of the Dandisets'. */
export function tabOf(route: Route): View {
  return route.dandiset === null ? route.view : "dandisets";
}

/**
 * The query string for a route and `state`, the parameters of the page it leads to (see
 * pageState.ts): every parameter of another page dropped, and every one no page owns kept.
 */
export function writeRoute(search: string, route: Route, state: URLSearchParams = new URLSearchParams()): string {
  const params = new URLSearchParams(search);
  for (const name of [...ROUTE_PARAMS, ...PAGE_PARAMS]) params.delete(name);
  const one = route.dandiset !== null;
  const values: Record<(typeof ROUTE_PARAMS)[number], string | null> = {
    // The Status tab is about no capsule tag.
    tag: !one && route.view === "status" ? null : route.tag,
    // A Dandiset's page is the same whichever tab it was opened from.
    view: route.view === "dandisets" || one ? null : route.view,
    dandiset: route.dandiset,
    issue: one ? route.issue : null,
  };
  for (const [name, value] of Object.entries(values)) {
    if (value !== null) params.set(name, value);
  }
  for (const [name, value] of state) params.append(name, value);
  // The injections are bare flags (`?test&mock_data`); keep them bare rather than `test=`. A search's
  // colons and commas, and an asset's slashes, which a query string may hold as they are, stay readable.
  const query = params
    .toString()
    .replace(/=(?=&|$)/g, "")
    .replace(/%3A/g, ":")
    .replace(/%2C/g, ",")
    .replace(/%2F/g, "/");
  return query ? `?${query}` : "";
}

export function sameRoute(a: Route, b: Route): boolean {
  return a.tag === b.tag && a.view === b.view && a.dandiset === b.dandiset && a.issue === b.issue;
}
