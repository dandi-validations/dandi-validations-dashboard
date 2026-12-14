import { describe, expect, it } from "vitest";
import {
  defaultFilter,
  fitValidators,
  isDefaultFilter,
  matchesControls,
  matchesIssue,
  matchesTerms,
  searchTerms,
  toggleValidator,
} from "../../src/lib/filters";
import type { IssueIdentity } from "../../src/lib/issues";

const ISSUE: IssueIdentity = {
  issue: "NWBI.check_subject_age",
  severity: "ERROR",
  validator: "nwbinspector",
  standard: "",
};

describe("filters", () => {
  it("lets every issue through by default", () => {
    expect(matchesIssue(ISSUE, defaultFilter())).toBe(true);
    expect(isDefaultFilter(defaultFilter())).toBe(true);
  });

  it("filters by severity and validator", () => {
    expect(matchesIssue(ISSUE, { ...defaultFilter(), severities: new Set(["WARNING"]) })).toBe(false);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), validators: new Set(["pynwb"]) })).toBe(false);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), validators: new Set(["pynwb", "nwbinspector"]) })).toBe(true);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), validators: new Set() })).toBe(false);
    expect(isDefaultFilter({ ...defaultFilter(), validators: new Set(["pynwb"]) })).toBe(false);
  });

  it("checks the severities and the validators alone, whatever the search", () => {
    expect(matchesControls(ISSUE, { ...defaultFilter(), query: "nothing like it" })).toBe(true);
    expect(matchesControls(ISSUE, { ...defaultFilter(), severities: new Set(["WARNING"]) })).toBe(false);
    expect(matchesControls(ISSUE, { ...defaultFilter(), validators: new Set(["pynwb"]) })).toBe(false);
  });

  it("searches every word, in any case, in the issue and any other text given", () => {
    expect(matchesIssue(ISSUE, { ...defaultFilter(), query: "SUBJECT  age" })).toBe(true);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), query: "subject sex" })).toBe(false);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), query: "missing" }, "Subject is missing age")).toBe(true);
    expect(searchTerms("  a  B ")).toEqual(["a", "b"]);
    expect(matchesTerms([], null)).toBe(true);
    expect(matchesTerms(["x"], null, undefined)).toBe(false);
  });
});

describe("the validators shown", () => {
  const OFFERED = ["dandi", "nwbinspector", "pynwb"];

  it.each([
    ["every one, as all", null, "pynwb", ["dandi", "nwbinspector"]],
    ["one, off", new Set(["dandi", "pynwb"]), "pynwb", ["dandi"]],
    ["one, back on, in the order offered", new Set(["pynwb"]), "dandi", ["dandi", "pynwb"]],
    ["the last, off", new Set(["pynwb"]), "pynwb", []],
    ["the last, back on, as all", new Set(["dandi", "pynwb"]), "nwbinspector", null],
  ])("toggle %s", (_name, shown, validator, expected) => {
    const next = toggleValidator(shown, validator, OFFERED);
    expect(next === null ? null : [...next]).toEqual(expected);
  });

  it.each([
    ["every one", null, null],
    ["none", [], []],
    ["some of those offered, in their order", ["pynwb", "dandi", "bids-validator"], ["dandi", "pynwb"]],
    ["all of those offered, as every one", ["pynwb", "nwbinspector", "dandi"], null],
    ["none of those offered, as every one", ["bids-validator"], null],
  ])("fit %s to those offered", (_name, shown, expected) => {
    const fitted = fitValidators(shown === null ? null : new Set(shown), OFFERED);
    expect(fitted === null ? null : [...fitted]).toEqual(expected);
  });
});
