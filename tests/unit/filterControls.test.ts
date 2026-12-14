// @vitest-environment jsdom
// The search box and the severity and validator toggles against hand-built elements: a toggle shows or
// hides its severity or validator apart from the search, or, where the search reads qualifiers, is its tag.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultFilter } from "../../src/lib/filters";
import { createFilterControls, type FilterElements, type FilterOptions } from "../../src/ui/filterControls";

let els: FilterElements;
const onChange = vi.fn();

beforeEach(() => {
  els = {
    search: document.createElement("input"),
    severities: document.createElement("div"),
    validators: document.createElement("div"),
  };
  onChange.mockClear();
});

const create = (options?: FilterOptions) => createFilterControls(els, onChange, options);
const chips = (group: HTMLElement = els.severities): HTMLButtonElement[] => [
  ...group.querySelectorAll<HTMLButtonElement>(".chip"),
];
const toggle = (label: string, group: HTMLElement = els.severities): HTMLButtonElement =>
  chips(group).find((chip) => chip.textContent?.startsWith(label))!;
const disabled = (group: HTMLElement = els.severities): boolean[] =>
  chips(group).map((chip) => chip.getAttribute("aria-disabled") === "true");
/** Each toggle as `label:pressed`. */
const pressed = (group: HTMLElement = els.severities): string[] =>
  chips(group).map((chip) => `${chip.textContent?.replace(/[\d,]+$/, "")}:${chip.getAttribute("aria-pressed")}`);
const VALIDATORS = ["dandi", "nwbinspector", "pynwb"];
const COUNTS = {
  severities: { ERROR: 3, WARNING: 0, HINT: 1 },
  validators: new Map([
    ["nwbinspector", 1234],
    ["pynwb", 5],
  ]),
};

describe("severity toggles that show or hide a severity", () => {
  it("start on, and take a severity out of the filter apart from the search", () => {
    const controls = create();
    expect(els.severities.classList.contains("search-tags")).toBe(false);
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
    const controls = create({ searchTags: true });
    expect(els.severities.classList.contains("search-tags")).toBe(true);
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
    create({ searchTags: true });
    toggle("Error").click();
    toggle("Hint").click();
    expect(els.search.value).toBe("severity:error,hint");
    expect(pressed()).toEqual(["Error:true", "Warning:false", "Hint:true"]);
    toggle("Error").click();
    expect(els.search.value).toBe("severity:hint");
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:true"]);
  });

  it("are pressed by a tag typed or put in the search some other way", () => {
    const controls = create({ searchTags: true });
    els.search.value = "Severity:HINT";
    els.search.dispatchEvent(new Event("input"));
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:true"]);
    controls.setQuery("severity:warning");
    expect(pressed()).toEqual(["Error:false", "Warning:true", "Hint:false"]);
    controls.reset();
    expect(pressed()).toEqual(["Error:false", "Warning:false", "Hint:false"]);
  });

  it("put the severities a link keeps apart from its search in it", () => {
    const controls = create({ searchTags: true });
    controls.set({ ...defaultFilter(), query: "allen", severities: new Set(["WARNING"]) });
    expect(controls.filter.query).toBe("allen severity:warning");
    expect(controls.filter.severities).toEqual(defaultFilter().severities);
    expect(els.search.value).toBe("allen severity:warning");
    expect(pressed()).toEqual(["Error:false", "Warning:true", "Hint:false"]);
  });
});

describe("validator toggles that show or hide a validator", () => {
  it("wait for the validators, then start on", () => {
    const controls = create();
    expect(els.validators.hidden).toBe(true);
    expect(chips(els.validators)).toEqual([]);
    controls.setValidators(VALIDATORS);
    expect(els.validators.hidden).toBe(false);
    expect(els.validators.classList.contains("search-tags")).toBe(false);
    expect(pressed(els.validators)).toEqual(["dandi:true", "nwbinspector:true", "pynwb:true"]);
  });

  it("keep each count as wide as the most it can show, so the toggles stay put as it is recounted", () => {
    const controls = create();
    controls.setValidators(VALIDATORS);
    const most = (group?: HTMLElement): (string | undefined)[] =>
      chips(group).map((chip) => chip.querySelector<HTMLElement>(".chip-count")?.dataset.most);
    controls.setCounts(COUNTS);
    expect(most()).toEqual(["3", "0", "1"]);
    expect(most(els.validators)).toEqual(["0", "1,234", "5"]);
    controls.setCounts(
      { severities: { ERROR: 1, WARNING: 0, HINT: 0 }, validators: new Map([["pynwb", 5]]) },
      { severities: { ERROR: 2037, WARNING: 36, HINT: 11 }, validators: COUNTS.validators },
    );
    expect(chips().map((chip) => chip.textContent)).toEqual(["Error1", "Warning0", "Hint0"]);
    expect(most()).toEqual(["2,037", "36", "11"]);
    expect(most(els.validators)).toEqual(["0", "1,234", "5"]);
  });

  it("show each severity's and validator's count, fading and disabling those with none", () => {
    const controls = create();
    controls.setValidators(VALIDATORS);
    controls.setCounts(COUNTS);
    expect(chips().map((chip) => chip.textContent)).toEqual(["Error3", "Warning0", "Hint1"]);
    expect(chips(els.validators).map((chip) => chip.textContent)).toEqual(["dandi0", "nwbinspector1,234", "pynwb5"]);
    const faded = (group?: HTMLElement): boolean[] => chips(group).map((chip) => chip.classList.contains("none"));
    expect(faded()).toEqual([false, true, false]);
    expect(faded(els.validators)).toEqual([true, false, false]);
    expect(disabled()).toEqual([false, true, false]);
    expect(disabled(els.validators)).toEqual([true, false, false]);
    expect(toggle("Warning").title).toBe("None left with the other filters");
    // Pressed or not, a click could hide or show none of them, so it does nothing.
    toggle("Warning").click();
    toggle("dandi", els.validators).click();
    expect(onChange).not.toHaveBeenCalled();
    expect(controls.filter).toEqual(defaultFilter());
    // Once there are some, it takes clicks again.
    controls.setCounts({ ...COUNTS, severities: { ...COUNTS.severities, WARNING: 2 } });
    expect(disabled()).toEqual([false, false, false]);
    expect(toggle("Warning").hasAttribute("title")).toBe(false);
    toggle("Warning").click();
    expect(controls.filter.severities).toEqual(new Set(["ERROR", "HINT"]));
  });

  it("take a validator out of the filter apart from the search, and put it back", () => {
    const controls = create();
    controls.setValidators(VALIDATORS);
    toggle("pynwb", els.validators).click();
    expect(controls.filter.validators).toEqual(new Set(["dandi", "nwbinspector"]));
    expect(controls.filter.query).toBe("");
    expect(pressed(els.validators)).toEqual(["dandi:true", "nwbinspector:true", "pynwb:false"]);
    expect(onChange).toHaveBeenLastCalledWith(controls.filter, false);
    toggle("pynwb", els.validators).click();
    expect(controls.filter.validators).toBeNull();
    expect(pressed(els.validators)).toEqual(["dandi:true", "nwbinspector:true", "pynwb:true"]);
  });

  it("take a link's validators, fitted to those offered", () => {
    const controls = create();
    controls.setValidators(VALIDATORS);
    controls.set({ ...defaultFilter(), validators: new Set(["pynwb", "bids-validator"]) });
    expect(controls.filter.validators).toEqual(new Set(["pynwb"]));
    expect(pressed(els.validators)).toEqual(["dandi:false", "nwbinspector:false", "pynwb:true"]);
    controls.set({ ...defaultFilter(), validators: new Set(["bids-validator"]) });
    expect(controls.filter.validators).toBeNull();
  });

  it("keep their toggles and counts for the same validators, and fit the filter to others", () => {
    const controls = create();
    controls.setValidators(VALIDATORS);
    controls.setCounts(COUNTS);
    const before = chips(els.validators);
    toggle("dandi", els.validators).click();
    controls.setValidators([...VALIDATORS]);
    expect(chips(els.validators)).toEqual(before);
    expect(chips(els.validators).map((chip) => chip.textContent)).toEqual(["dandi0", "nwbinspector1,234", "pynwb5"]);
    controls.setValidators(["nwbinspector", "pynwb"]);
    expect(controls.filter.validators).toBeNull();
    expect(pressed(els.validators)).toEqual(["nwbinspector:true", "pynwb:true"]);
    controls.setValidators([]);
    expect(els.validators.hidden).toBe(true);
  });
});

describe("validator toggles that are the search's tags", () => {
  it("start off, and put their tag in the search and take it out", () => {
    const controls = create({ searchTags: true });
    controls.setValidators(VALIDATORS);
    expect(els.validators.classList.contains("search-tags")).toBe(true);
    expect(pressed(els.validators)).toEqual(["dandi:false", "nwbinspector:false", "pynwb:false"]);
    expect(toggle("pynwb", els.validators).title).toBe("Search for validator:pynwb");
    toggle("pynwb", els.validators).click();
    toggle("dandi", els.validators).click();
    expect(els.search.value).toBe("validator:pynwb,dandi");
    expect(controls.filter.validators).toBeNull();
    expect(pressed(els.validators)).toEqual(["dandi:true", "nwbinspector:false", "pynwb:true"]);
    expect(toggle("pynwb", els.validators).title).toBe("Take validator:pynwb out of the search");
    expect(onChange).toHaveBeenLastCalledWith(controls.filter, false);
    toggle("pynwb", els.validators).click();
    expect(els.search.value).toBe("validator:dandi");
  });

  it("put the validators a link keeps apart from its search in it, of those offered", () => {
    const controls = create({ searchTags: true });
    controls.setValidators(VALIDATORS);
    controls.set({ ...defaultFilter(), query: "allen", validators: new Set(["pynwb", "bids-validator"]) });
    expect(controls.filter.query).toBe("allen validator:pynwb");
    expect(controls.filter.validators).toBeNull();
    expect(pressed(els.validators)).toEqual(["dandi:false", "nwbinspector:false", "pynwb:true"]);
    controls.set({ ...defaultFilter(), validators: new Set(["bids-validator"]) });
    expect(controls.filter.query).toBe("");
  });

  it("disable those with none left but the tags in the search, which can still be taken out", () => {
    const controls = create({ searchTags: true });
    controls.setValidators(VALIDATORS);
    controls.setQuery("severity:warning");
    controls.setCounts(COUNTS);
    expect(disabled()).toEqual([false, false, false]);
    expect(disabled(els.validators)).toEqual([true, false, false]);
    toggle("dandi", els.validators).click();
    expect(els.search.value).toBe("severity:warning");
    toggle("Warning").click();
    expect(els.search.value).toBe("");
    expect(disabled()).toEqual([false, true, false]);
    expect(toggle("Warning").title).toBe("None left with the other filters");
  });
});
