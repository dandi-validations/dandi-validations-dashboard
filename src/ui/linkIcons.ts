// Links out of the page, each led by a small mark of the site it opens: DANDI's and Neurosift's
// own icons, bundled rather than fetched from their sites, and GitHub's mark in the text's color.
import dandiIcon from "../assets/dandi-icon.png";
import neurosiftIcon from "../assets/neurosift-icon.png";
import { externalLink } from "./dom";

export type LinkSite = "dandi" | "neurosift" | "github";

const SVG = "http://www.w3.org/2000/svg";
const GITHUB_MARK =
  "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";
const IMAGES: Record<Exclude<LinkSite, "github">, string> = { dandi: dandiIcon, neurosift: neurosiftIcon };

export function siteIcon(site: LinkSite): Element {
  if (site === "github") {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "link-icon");
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", GITHUB_MARK);
    svg.append(path);
    return svg;
  }
  const image = document.createElement("img");
  image.className = "link-icon";
  image.src = IMAGES[site];
  image.alt = "";
  image.width = 16;
  image.height = 16;
  return image;
}

/** A link opening in a new tab, led by the icon of the site it opens. */
export function siteLink(href: string, text: string, site: LinkSite, cls?: string): HTMLAnchorElement {
  const link = externalLink(href, text, cls);
  link.prepend(siteIcon(site));
  return link;
}
