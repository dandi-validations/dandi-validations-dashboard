// The marks put before the names of where an issue comes from, wherever the page shows one: each
// validator's, and each tool's a capsule tag names, and each standard's. They are each project's
// favicon, bundled rather than fetched from its site, or, for NWB Inspector, which has none, the lens
// of its logo; NWB's is PyNWB's favicon, which is NWB's mark. BIDS's is a single color, so it is
// drawn in the text's, as GitHub's mark is, through a mask rather than as an image of its own.
import bidsIcon from "../assets/bids-icon.svg";
import dandiIcon from "../assets/dandi-icon.png";
import dandiValidationsLogo from "../assets/dandi-validations-logo.svg";
import hdmfIcon from "../assets/hdmf-icon.png";
import nwbinspectorIcon from "../assets/nwbinspector-icon.png";
import pynwbIcon from "../assets/pynwb-icon.png";
import { readSeverity } from "../lib/severity";
import { el } from "./dom";
import { swatch } from "./marks";
import { severityClass } from "./palette";

interface Icon {
  src: string;
  /** Drawn in the text's color, as a mask, rather than in its own colors. */
  mono?: boolean;
}

const BIDS: Icon = { src: bidsIcon, mono: true };
const DANDI: Icon = { src: dandiIcon };
const NWB: Icon = { src: pynwbIcon };

/** By the name a capsule tag gives a tool (lib/capsuleTag.ts) or a result's origin gives its validator. */
const TOOL_ICONS = new Map<string, Icon>([
  ["dandi", DANDI],
  ["dandischema", DANDI],
  ["nwbinspector", { src: nwbinspectorIcon }],
  ["pynwb", NWB],
  ["hdmf", { src: hdmfIcon }],
  // A tag's `b` is the BIDS validator, which reports its results as bids-validator-deno.
  ["bids-validator", BIDS],
  ["bids-validator-deno", BIDS],
  ["dandi-validations", { src: dandiValidationsLogo }],
]);

/** By the name `dandi validate` gives a standard; the others it can name have no mark here. */
const STANDARD_ICONS = new Map<string, Icon>([
  ["NWB", NWB],
  ["BIDS", BIDS],
  ["DANDI-LAYOUT", DANDI],
  ["DANDI-SCHEMA", DANDI],
]);

function iconElement(icon: Icon | undefined): HTMLElement | null {
  if (icon === undefined) return null;
  if (icon.mono) {
    const mark = document.createElement("span");
    mark.className = "tool-icon mono";
    mark.setAttribute("aria-hidden", "true");
    mark.style.setProperty("mask-image", `url("${icon.src}")`);
    return mark;
  }
  const image = document.createElement("img");
  image.className = "tool-icon";
  image.src = icon.src;
  image.alt = "";
  image.width = 16;
  image.height = 16;
  return image;
}

/** A tool's or validator's icon, to go before its name, or null for one this dashboard does not know. */
export function toolIcon(tool: string): HTMLElement | null {
  return iconElement(TOOL_ICONS.get(tool));
}

/** A standard's icon, to go before its name, or null for one without a mark here. */
export function standardIcon(standard: string): HTMLElement | null {
  return iconElement(STANDARD_ICONS.get(standard));
}

function tagMark(key: string, value: string): HTMLElement | null {
  if (key === "validator") return toolIcon(value);
  if (key === "standard") return standardIcon(value);
  const severity = key === "severity" ? readSeverity(value) : null;
  return severity === null ? null : swatch(severityClass(severity));
}

/** The value of an issue's tag, led by its mark: a severity's color, a validator's or a standard's icon. */
export function tagValue(key: string, value: string): HTMLSpanElement {
  return el("span", "issue-tag-value", tagMark(key, value), value);
}
