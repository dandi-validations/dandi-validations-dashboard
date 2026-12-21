// Links to one Dandiset's view, which every view that names a Dandiset draws.
import { el, followInPlace } from "./dom";

export interface DandisetLinks {
  href(dandisetId: string, issue?: string): string;
  open(dandisetId: string, issue?: string): void;
}

/** A link to one Dandiset's view, followed in place on a plain click. */
export function dandisetLink(
  links: DandisetLinks,
  dandisetId: string,
  issue?: string,
  text = dandisetId,
): HTMLAnchorElement {
  const link = el("a", "dandiset-link", text);
  link.href = links.href(dandisetId, issue);
  followInPlace(link, () => links.open(dandisetId, issue));
  return link;
}
