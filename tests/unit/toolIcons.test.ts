// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { TAG_COMPONENTS } from "../../src/lib/capsuleTag";
import { standardIcon, tagValue, toolIcon } from "../../src/ui/toolIcons";

describe("toolIcon", () => {
  it.each(Object.values(TAG_COMPONENTS))("has an icon for %s, which a tag can name", (tool) => {
    expect(toolIcon(tool)).not.toBe(null);
  });

  it.each([
    ["dandi", "dandi-icon"],
    ["dandischema", "dandi-icon"],
    ["nwbinspector", "nwbinspector-icon"],
    ["pynwb", "pynwb-icon"],
    ["hdmf", "hdmf-icon"],
    ["dandi-validations", "dandi-validations-logo"],
  ])("draws %s with its bundled icon, in its own colors", (tool, file) => {
    const icon = toolIcon(tool) as HTMLImageElement;
    expect(icon.tagName).toBe("IMG");
    expect(icon.className).toBe("tool-icon");
    expect(icon.alt).toBe("");
    expect(icon.getAttribute("src")).toContain(file);
  });

  it.each(["bids-validator", "bids-validator-deno"])("draws %s with BIDS's mark, in the text's color", (tool) => {
    const icon = toolIcon(tool) as HTMLElement;
    expect(icon.tagName).toBe("SPAN");
    expect(icon.className).toBe("tool-icon mono");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.style.getPropertyValue("mask-image")).toContain("bids-icon");
  });

  it("has none for a tool this dashboard does not know", () => {
    expect(toolIcon("x")).toBe(null);
  });
});

describe("standardIcon", () => {
  it.each([
    ["NWB", "pynwb-icon"],
    ["DANDI-LAYOUT", "dandi-icon"],
    ["DANDI-SCHEMA", "dandi-icon"],
  ])("draws %s with its bundled icon", (standard, file) => {
    expect(standardIcon(standard)?.getAttribute("src")).toContain(file);
  });

  it("draws BIDS with its mark, in the text's color", () => {
    expect(standardIcon("BIDS")?.className).toBe("tool-icon mono");
  });

  it.each(["HED", "OME-ZARR", "nwb"])("has none for %s", (standard) => {
    expect(standardIcon(standard)).toBe(null);
  });
});

describe("tagValue", () => {
  it("leads a validator with its icon", () => {
    const value = tagValue("validator", "pynwb");
    expect(value.className).toBe("issue-tag-value");
    expect(value.textContent).toBe("pynwb");
    expect(value.firstElementChild?.className).toBe("tool-icon");
  });

  it("leads a standard with its icon", () => {
    const value = tagValue("standard", "BIDS");
    expect(value.textContent).toBe("BIDS");
    expect(value.firstElementChild?.className).toBe("tool-icon mono");
  });

  it.each([
    ["error", "sev-error"],
    ["warning", "sev-warning"],
    ["hint", "sev-hint"],
  ])("leads a severity of %s with its color", (severity, cls) => {
    const value = tagValue("severity", severity);
    expect(value.textContent).toBe(severity);
    expect(value.firstElementChild?.className).toBe(`swatch ${cls}`);
    expect(value.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each([
    ["validator", "x"],
    ["standard", "HED"],
    ["severity", "loud"],
    ["dandisets", "5"],
  ])("leaves a %s of %s as its text alone", (key, value) => {
    const tag = tagValue(key, value);
    expect(tag.textContent).toBe(value);
    expect(tag.childElementCount).toBe(0);
  });
});
