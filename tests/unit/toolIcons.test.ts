// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { tagValue, toolIcon } from "../../src/ui/toolIcons";

describe("toolIcon", () => {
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

describe("tagValue", () => {
  it("leads a validator with its icon", () => {
    const value = tagValue("validator", "pynwb");
    expect(value.className).toBe("issue-tag-value");
    expect(value.textContent).toBe("pynwb");
    expect(value.firstElementChild?.className).toBe("tool-icon");
  });

  it.each([
    ["validator", "x"],
    ["standard", "NWB"],
    ["severity", "error"],
  ])("leaves a %s of %s as its text alone", (key, value) => {
    const tag = tagValue(key, value);
    expect(tag.textContent).toBe(value);
    expect(tag.childElementCount).toBe(0);
  });
});
