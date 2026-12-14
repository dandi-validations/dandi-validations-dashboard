import { describe, expect, it } from "vitest";
import {
  defaultFilter,
  isDefaultFilter,
  matchesControls,
  matchesIssue,
  matchesTerms,
  searchTerms,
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
    expect(matchesIssue(ISSUE, { ...defaultFilter(), validator: "pynwb" })).toBe(false);
    expect(matchesIssue(ISSUE, { ...defaultFilter(), validator: "nwbinspector" })).toBe(true);
    expect(isDefaultFilter({ ...defaultFilter(), validator: "pynwb" })).toBe(false);
  });

  it("checks the severities and the validator alone, whatever the search", () => {
    expect(matchesControls(ISSUE, { ...defaultFilter(), query: "nothing like it" })).toBe(true);
    expect(matchesControls(ISSUE, { ...defaultFilter(), severities: new Set(["WARNING"]) })).toBe(false);
    expect(matchesControls(ISSUE, { ...defaultFilter(), validator: "pynwb" })).toBe(false);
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
