// Links out of the page, each led by a small mark of what it opens: DANDI's and Neurosift's own
// icons, bundled rather than fetched from their sites, GitHub's mark in the text's color, and a
// sheet of paper, stroked in it, for a file.
import dandiIcon from "../assets/dandi-icon.png";
import neurosiftIcon from "../assets/neurosift-icon.png";
import { externalLink } from "./dom";

export type LinkSite = "dandi" | "neurosift" | "github" | "file";

const SVG = "http://www.w3.org/2000/svg";
const GITHUB_MARK =
  "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";
const IMAGES: Record<Exclude<LinkSite, "github" | "file">, string> = { dandi: dandiIcon, neurosift: neurosiftIcon };

/** A file: a sheet with its corner folded and two lines of text. */
const FILE_SHAPES: readonly (readonly [string, Readonly<Record<string, string>>])[] = [
  ["path", { d: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" }],
  ["polyline", { points: "14 3 14 8 19 8" }],
  ["line", { x1: "9", y1: "13", x2: "15", y2: "13" }],
  ["line", { x1: "9", y1: "17", x2: "13", y2: "17" }],
];

function svgIcon(viewBox: string, cls: string, shapes: typeof FILE_SHAPES): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", cls);
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, value);
    svg.append(shape);
  }
  return svg;
}

export function siteIcon(site: LinkSite): Element {
  if (site === "github") return svgIcon("0 0 16 16", "link-icon", [["path", { d: GITHUB_MARK }]]);
  if (site === "file") return svgIcon("0 0 24 24", "link-icon stroked", FILE_SHAPES);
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

/** A link that is its icon alone, in a row too tight for words: its name is its label and its tooltip. */
export function iconLink(href: string, label: string, site: LinkSite): HTMLAnchorElement {
  const link = externalLink(href, "", "icon-link");
  link.append(siteIcon(site));
  link.title = label;
  link.setAttribute("aria-label", label);
  return link;
}
