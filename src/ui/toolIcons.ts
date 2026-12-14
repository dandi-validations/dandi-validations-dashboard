// The mark of each validator, and of each tool a capsule tag names, put before its name wherever the
// page shows one: each project's favicon, bundled rather than fetched from its site, or, for NWB
// Inspector, which has none, the lens of its logo. BIDS's is a single color, so it is drawn in the
// text's, as GitHub's mark is, through a mask rather than as an image of its own.
import bidsIcon from "../assets/bids-icon.svg";
import dandiIcon from "../assets/dandi-icon.png";
import dandiValidationsLogo from "../assets/dandi-validations-logo.svg";
import hdmfIcon from "../assets/hdmf-icon.png";
import nwbinspectorIcon from "../assets/nwbinspector-icon.png";
import pynwbIcon from "../assets/pynwb-icon.png";
import { el } from "./dom";

interface ToolIcon {
  src: string;
  /** Drawn in the text's color, as a mask, rather than in its own colors. */
  mono?: boolean;
}

const BIDS: ToolIcon = { src: bidsIcon, mono: true };

/** By the name a capsule tag gives a tool (lib/capsuleTag.ts) or a result's origin gives its validator. */
const ICONS = new Map<string, ToolIcon>([
  ["dandi", { src: dandiIcon }],
  ["dandischema", { src: dandiIcon }],
  ["nwbinspector", { src: nwbinspectorIcon }],
  ["pynwb", { src: pynwbIcon }],
  ["hdmf", { src: hdmfIcon }],
  // A tag's `b` is the BIDS validator, which reports its results as bids-validator-deno.
  ["bids-validator", BIDS],
  ["bids-validator-deno", BIDS],
  ["dandi-validations", { src: dandiValidationsLogo }],
]);

/** A tool's or validator's icon, to go before its name, or null for one this dashboard does not know. */
export function toolIcon(tool: string): HTMLElement | null {
  const icon = ICONS.get(tool);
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

/** The value of an issue's tag, led by its validator's icon when the tag is its `validator`. */
export function tagValue(key: string, value: string): HTMLSpanElement {
  return el("span", "issue-tag-value", key === "validator" ? toolIcon(value) : null, value);
}
