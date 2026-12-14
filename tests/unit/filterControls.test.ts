// @vitest-environment jsdom
// The search box, severity toggles and validator picker against hand-built elements: a severity's
// toggle shows or hides it apart from the search, or, where the search reads qualifiers, is its tag.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultFilter } from "../../src/lib/filters";
import { createFilterControls, type FilterElements, type FilterOptions } from "../../src/ui/filterControls";

let els: FilterElements;
const onChange = vi.fn();

beforeEach(() => {
  els = {
    search: document.createElement("input"),
    severities: document.createElement("div"),
    validator: document.createElement("select"),
  };
  onChange.mockClear();
});

const create = (options?: FilterOptions) => createFilterControls(els, onChange, options);
const toggle = (label: string): HTMLButtonElement =>
  [...els.severities.querySelectorAll<HTMLButtonElement>(".chip")].find((chip) => chip.textContent?.startsWith(label))!;
/** Each toggle as `label:pressed`. */
const pressed = (): string[] =>
  [...els.severities.querySelectorAll(".chip")].map(
    (chip) => `${chip.textContent?.replace(/\d+$/, "")}:${chip.getAttribute("aria-pressed")}`,
  );

describe("severity toggles that show or hide a severity", () => {
  it("start on, and take a severity out of the filter apart from the search", () => {
    const controls = create();
    expect(els.severities.classList.contains("severity-tags")).toBe(false);
    expect(pressed()).toEqual(["Error:true", "Warning:true", "Hint:true"]);
    toggle("Warning").click();
    expect(controls.filter.severities).toEqual(new Set(["ERROR", "HINT"]));
    expect(controls.filter.query).toBe("");
    expect(pressed()).toEqual(["Error:true", "Warning:false", "Hint:true"]);
    expect(onChange).toHaveBeenLastCalledWith(controls.filter, false);
  });

  it("take a link's severities as it gives them", () => {
    const controls = create();
    controls.set({ ...defaultFilter(), severities: new Set(["HINT"]) });
    expect(controls.filter.severities).toEqual(new Set(["HINT"]));
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:true"]);
  });
});

describe("severity toggles that are the search's tags", () => {
  it("start off, and put their tag in the search and take it out", () => {
    const controls = create({ severityTags: true });
    expect(els.severities.classList.contains("severity-tags")).toBe(true);
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:false"]);
    expect(toggle("Error").title).toBe("Search for severity:error");
    els.search.value = "allen";
    els.search.dispatchEvent(new Event("input"));
    toggle("Error").click();
    expect(els.search.value).toBe("allen severity:error");
    expect(controls.filter.severities).toEqual(defaultFilter().severities);
    expect(pressed()).toEqual(["Error:true", "Warning:false", "Hint:false"]);
    expect(toggle("Error").title).toBe("Take severity:error out of the search");
    expect(onChange).toHaveBeenLastCalledWith(controls.filter, false);
    toggle("Error").click();
    expect(els.search.value).toBe("allen");
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:false"]);
  });

  it("join the severities pressed in one term, any of which may match", () => {
    create({ severityTags: true });
    toggle("Error").click();
    toggle("Hint").click();
    expect(els.search.value).toBe("severity:error,hint");
    expect(pressed()).toEqual(["Error:true", "Warning:false", "Hint:true"]);
    toggle("Error").click();
    expect(els.search.value).toBe("severity:hint");
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:true"]);
  });

  it("are pressed by a tag typed or put in the search some other way", () => {
    const controls = create({ severityTags: true });
    els.search.value = "Severity:HINT";
    els.search.dispatchEvent(new Event("input"));
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:true"]);
    controls.setQuery("severity:warning");
    expect(pressed()).toEqual(["Error:false", "Warning:true", "Hint:false"]);
    controls.reset();
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:false"]);
  });

  it("put the severities a link keeps apart from its search in it", () => {
    const controls = create({ severityTags: true });
    controls.set({ ...defaultFilter(), query: "allen", severities: new Set(["WARNING"]) });
    expect(controls.filter.query).toBe("allen severity:warning");
    expect(controls.filter.severities).toEqual(defaultFilter().severities);
    expect(els.search.value).toBe("allen severity:warning");
    expect(pressed()).toEqual(["Error:false", "Warning:true", "Hint:false"]);
  });
});
