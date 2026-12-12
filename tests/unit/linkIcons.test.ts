// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { siteLink } from "../../src/ui/linkIcons";

describe("siteLink", () => {
  it.each([
    ["dandi", "dandi-icon"],
    ["neurosift", "neurosift-icon"],
  ] as const)("leads a link to %s with its bundled icon", (site, file) => {
    const link = siteLink("https://example.org/", "Somewhere", site, "out");
    const icon = link.firstElementChild as HTMLImageElement;
    expect(link.textContent).toBe("Somewhere");
    expect(link.className).toBe("out");
    expect(link.target).toBe("_blank");
    expect(icon.tagName).toBe("IMG");
    expect(icon.className).toBe("link-icon");
    expect(icon.alt).toBe("");
    expect(icon.getAttribute("src")).toContain(file);
  });

  it("leads a link to GitHub with its mark, drawn in the text's color", () => {
    const icon = siteLink("https://github.com/", "On GitHub", "github").firstElementChild;
    expect(icon?.tagName).toBe("svg");
    expect(icon?.getAttribute("class")).toBe("link-icon");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("path")?.getAttribute("d")).toMatch(/^M8 0C/);
  });
});
