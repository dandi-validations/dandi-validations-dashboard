// The counts on the severity and validator toggles: each row's of the issues the rest of the filter keeps.
import { describe, expect, it } from "vitest";
import {
  filterFacets,
  queryFacets,
  severityCounts,
  unfilteredFacets,
  validatorCounts,
  type FacetCounts,
} from "../../src/lib/facets";
import { defaultFilter } from "../../src/lib/filters";
import { parseIssueQuery } from "../../src/lib/issueQuery";
import { readCommonIssues } from "../../src/lib/issues";
import type { Severity } from "../../src/lib/severity";
import { fixture } from "./helpers/fixtures";

// Five issues: four errors (two of nwbinspector, two of pynwb) and a warning of nwbinspector, in 6 to 11
// Dandisets each.
const ISSUES = readCommonIssues(fixture("common_issues.tsv"));

/** The counts as plain objects, the validators sorted. */
const plain = ({ severities, validators }: FacetCounts) => ({
  severities,
  validators: Object.fromEntries([...validators].sort(([a], [b]) => a.localeCompare(b))),
});

describe("severityCounts and validatorCounts", () => {
  it("count the issues of each severity and of each validator, without blanks", () => {
    expect(severityCounts(ISSUES)).toEqual({ ERROR: 4, WARNING: 1, HINT: 0 });
    expect(validatorCounts([...ISSUES, { ...ISSUES[0], validator: "" }])).toEqual(
      new Map([
        ["nwbinspector", 3],
        ["pynwb", 2],
      ]),
    );
  });
});

describe("queryFacets", () => {
  const facets = (query: string) => plain(queryFacets(ISSUES, parseIssueQuery(query), () => new Set()));

  it.each([
    ["no search, as every issue", "", { ERROR: 4, WARNING: 1, HINT: 0 }, { nwbinspector: 3, pynwb: 2 }],
    [
      "a validator, the severities among its issues alone",
      "validator:pynwb",
      { ERROR: 2, WARNING: 0, HINT: 0 },
      {
        nwbinspector: 3,
        pynwb: 2,
      },
    ],
    [
      "a severity and a validator, each row by the other's term",
      "severity:warning validator:pynwb",
      { ERROR: 2, WARNING: 0, HINT: 0 },
      { nwbinspector: 1 },
    ],
    ["words", "check_units", { ERROR: 1, WARNING: 1, HINT: 0 }, { nwbinspector: 2 }],
    ["a count", "dandisets:>8", { ERROR: 2, WARNING: 0, HINT: 0 }, { nwbinspector: 1, pynwb: 1 }],
    [
      "an excluded severity, which the toggles never write",
      "-severity:error",
      { ERROR: 0, WARNING: 1, HINT: 0 },
      {
        nwbinspector: 1,
      },
    ],
  ])("counts for %s", (_name, query, severities, validators) => {
    expect(facets(query)).toEqual({ severities, validators });
  });
});

describe("filterFacets", () => {
  const result = (issue: string, severity: Severity, validator: string, message = "") => ({
    issue,
    severity,
    validator,
    standard: "",
    message,
  });
  const RESULTS = [
    result("A", "ERROR", "dandi"),
    result("A", "ERROR", "dandi", "skip"),
    result("B", "WARNING", "pynwb"),
    result("C", "INFO", "dandi"),
    result("D", "HINT", "dandi", "skip"),
  ];
  const kept = (item: { message: string }): boolean => item.message !== "skip";

  it("counts each issue once, of the items that pass, never INFO", () => {
    expect(plain(filterFacets(RESULTS, defaultFilter(), kept))).toEqual({
      severities: { ERROR: 1, WARNING: 1, HINT: 0 },
      validators: { dandi: 1, pynwb: 1 },
    });
  });

  it("counts each row by the other row's toggles", () => {
    const filter = { ...defaultFilter(), severities: new Set(["ERROR"] as const), validators: new Set(["pynwb"]) };
    expect(plain(filterFacets(RESULTS, filter, () => true))).toEqual({
      severities: { ERROR: 0, WARNING: 1, HINT: 0 },
      validators: { dandi: 1 },
    });
  });
});

describe("unfilteredFacets", () => {
  it("counts every issue, the most any filter can leave, the same counts each time for the same issues", () => {
    const facets = unfilteredFacets(ISSUES);
    expect(plain(facets)).toEqual(plain({ severities: severityCounts(ISSUES), validators: validatorCounts(ISSUES) }));
    expect(unfilteredFacets(ISSUES)).toBe(facets);
    expect(unfilteredFacets([...ISSUES])).not.toBe(facets);
  });
});
