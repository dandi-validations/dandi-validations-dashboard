import { describe, expect, it } from "vitest";
import { dandisetsByIssue } from "../../src/lib/issueQuery";
import {
  applySuggestion,
  hasTag,
  suggestionTip,
  toggleTag,
  suggestIssueTerms,
  withSeverityTag,
  withValidatorTag,
  type Suggestion,
  type SuggestionGroup,
} from "../../src/lib/issueSuggestions";
import { issueKey, readCapsuleIssues, readCommonIssues, type CommonIssue } from "../../src/lib/issues";
import { fixture } from "./helpers/fixtures";

// Five issues: four errors (two of nwbinspector, two of pynwb against NWB) and a warning of
// nwbinspector, in 6 to 11 Dandisets each; the state has 000004 and 000005 with all five.
const ISSUES = readCommonIssues(fixture("common_issues.tsv"));
const BY_ISSUE = dandisetsByIssue(ISSUES, readCapsuleIssues(fixture("capsule_issues.jsonl")));
const dandisetsOf = (issue: CommonIssue): ReadonlySet<string> => BY_ISSUE.get(issueKey(issue)) ?? new Set();

/** Each group of suggestions for a search with the caret at its end, as `label: text (hint)`. */
function suggest(query: string, caret = query.length): string[][] {
  return suggestIssueTerms(query, caret, ISSUES, dandisetsOf).map((group: SuggestionGroup) => [
    group.label,
    ...group.suggestions.map((suggestion) => `${suggestion.text} (${suggestion.hint})`),
  ]);
}

describe("suggestIssueTerms", () => {
  it("offers every qualifier to an empty search, each with what it finds", () => {
    expect(suggest("")).toEqual([
      [
        "Qualifiers",
        "severity: (Of a severity)",
        "validator: (From a validator)",
        "standard: (Reported against a standard)",
        "dandiset: (Found in a Dandiset)",
        "dandisets: (In this many Dandisets)",
        "results: (With this many results)",
        "assets: (In this many assets)",
        "ids: (Grouped from this many IDs)",
      ],
    ]);
    const [first] = suggestIssueTerms("", 0, ISSUES, dandisetsOf)[0].suggestions;
    expect(first.complete).toBe(false);
  });

  it.each([
    [
      "the qualifiers a word starts",
      "dand",
      [["Qualifiers", "dandiset: (Found in a Dandiset)", "dandisets: (In this many Dandisets)"]],
    ],
    [
      "the values a word is in, once two letters are typed",
      "nwb",
      [
        [
          "Matching values",
          "validator:nwbinspector (3 issues)",
          "validator:pynwb (2 issues)",
          "standard:NWB (2 issues)",
        ],
      ],
    ],
    [
      "the severities some issue has, the most common first",
      "severity:",
      [["Severities", "severity:error (4 issues)", "severity:warning (1 issue)"]],
    ],
    ["the severities a value starts", "severity:w", [["Severities", "severity:warning (1 issue)"]]],
    [
      "the issues an excluded value leaves",
      "-severity:",
      [["Severities", "-severity:error (1 issue)", "-severity:warning (4 issues)"]],
    ],
    ["counts given the rest of the search", "validator:pynwb severity:", [["Severities", "severity:error (2 issues)"]]],
    [
      "the validators",
      "validator:",
      [["Validators", "validator:nwbinspector (3 issues)", "validator:pynwb (2 issues)"]],
    ],
    ["the standards", "standard:n", [["Standards", "standard:NWB (2 issues)"]]],
    [
      "the Dandisets with the most of the issues",
      "dandiset:",
      [["Dandisets", "dandiset:000004 (5 issues)", "dandiset:000005 (5 issues)"]],
    ],
    ["the Dandisets an ID is in", "dandiset:5", [["Dandisets", "dandiset:000005 (5 issues)"]]],
    [
      "the bounds of a count that some issue meets",
      "dandisets:",
      [["In this many Dandisets", "dandisets:>1 (5 issues)", "dandisets:>5 (5 issues)", "dandisets:>10 (1 issue)"]],
    ],
    ["a bound as typed", "dandisets:>8", [["In this many Dandisets", "dandisets:>8 (2 issues)"]]],
    ["a count under the name typed", "files:>1000", [["In this many assets", "files:>1000 (1 issue)"]]],
    ["the qualifier a slip meant", "validatr:p", [["Did you mean", "validator: (From a validator)"]]],
    ["the qualifiers to exclude after a dash", "-r", [["Qualifiers", "-results: (With this many results)"]]],
    ["the excluded qualifiers after a lone dash", "-", [["Qualifiers", "-severity: (Of a severity)"]]],
    ["nothing for a name that is no qualifier's", "description:", []],
    ["nothing for a value no issue has", "severity:hint", []],
    ["no second term of a field an issue has one of", "severity:error severity:w", []],
    [
      "the qualifiers but of a field the search gives",
      "severity:error s",
      [["Qualifiers", "standard: (Reported against a standard)"]],
    ],
    [
      "the values but of a field the search gives",
      "validator:pynwb nwb",
      [["Matching values", "standard:NWB (2 issues)"]],
    ],
    [
      "a field the search gives to exclude",
      "severity:error -severity:",
      [["Severities", "-severity:error (0 issues)"]],
    ],
  ])("offers %s", (_, query, groups) => {
    const offered = suggest(query);
    // A lone dash offers every qualifier; the first is enough to show it excluded.
    expect(query === "-" ? offered.map((group) => group.slice(0, 2)) : offered).toEqual(groups);
  });

  it("suggests for the term the caret is in, not the last", () => {
    // No pynwb issue is a warning.
    expect(suggest("severity:w validator:pynwb", 10)).toEqual([]);
    expect(suggest("severity: validator:nwbinspector", 9)).toEqual([
      ["Severities", "severity:error (2 issues)", "severity:warning (1 issue)"],
    ]);
  });
});

describe("applySuggestion", () => {
  const whole = (text: string): Suggestion => ({ text, key: "", value: "", hint: "", complete: true });

  it("puts a whole term in place of the one at the caret, with a space after it", () => {
    expect(applySuggestion("severity:e  x", 10, whole("severity:error"))).toEqual({
      query: "severity:error x",
      caret: 15,
    });
    expect(applySuggestion("a ", 2, whole("severity:error"))).toEqual({ query: "a severity:error ", caret: 17 });
  });

  it("leaves the caret after a qualifier's key, for its value", () => {
    const key: Suggestion = { text: "dandisets:", key: "dandisets", value: "", hint: "", complete: false };
    expect(applySuggestion("x dand y", 6, key)).toEqual({ query: "x dandisets: y", caret: 12 });
  });
});

describe("hasTag and toggleTag", () => {
  it.each([
    ["validator:pynwb", true],
    ["x Validator:PYNWB", true],
    ['validator:"pynwb"', true],
    ["-validator:pynwb", false],
    ["validator:nwbinspector,PyNWB", true],
    ["validator:nwbinspector validator:pynwb", false],
    ["validator: validator:pynwb", true],
    ["pynwb", false],
  ])("finds the tag validator:pynwb in %j: %s", (query, found) => {
    expect(hasTag(query, "validator", "pynwb")).toBe(found);
  });

  it("finds assets under their other name", () => {
    expect(hasTag("files:>10", "assets", ">10")).toBe(true);
  });

  it.each([
    ["", "standard:NWB"],
    ["allen  ", "allen standard:NWB"],
    ["allen standard:nwb  x", "allen x"],
    ["standard:NWB", ""],
    ["-standard:NWB", "-standard:NWB standard:NWB"],
    ["standard:BIDS x", "standard:BIDS,NWB x"],
    ["x standard:BIDS,nwb", "x standard:BIDS"],
    ["standard:BIDS standard:NWB", "standard:BIDS,NWB standard:NWB"],
  ])("toggles standard:NWB in %j to %j", (query, toggled) => {
    expect(toggleTag(query, "standard", "NWB")).toBe(toggled);
  });

  it("quotes a value with a space", () => {
    expect(toggleTag("", "standard", "DANDI LAYOUT")).toBe('standard:"DANDI LAYOUT"');
    expect(toggleTag('standard:"DANDI LAYOUT"', "standard", "DANDI LAYOUT")).toBe("");
    expect(toggleTag("standard:NWB", "standard", "DANDI LAYOUT")).toBe('standard:"NWB,DANDI LAYOUT"');
  });

  it("adds a term of its own for a field that may be repeated, and takes it out", () => {
    expect(toggleTag("dandiset:000020", "dandiset", "000021")).toBe("dandiset:000020 dandiset:000021");
    expect(toggleTag("dandiset:000021  x", "dandiset", "000021")).toBe("x");
    expect(hasTag("dandiset:000020 dandiset:000021", "dandiset", "000021")).toBe(true);
  });

  it("joins the severities picked in one term, any of which may match", () => {
    let query = toggleTag("allen", "severity", "error");
    expect(query).toBe("allen severity:error");
    query = toggleTag(query, "severity", "warning");
    expect(query).toBe("allen severity:error,warning");
    expect(hasTag(query, "severity", "warning")).toBe(true);
    expect(toggleTag(query, "severity", "error")).toBe("allen severity:warning");
  });
});

describe("withSeverityTag", () => {
  it.each([
    ["allen", ["WARNING"], "allen severity:warning"],
    ["", ["HINT", "ERROR"], "severity:error,hint"],
    ["severity:warning ", ["WARNING"], "severity:warning "],
    ["severity:warning x", ["ERROR", "HINT"], "severity:warning,error,hint x"],
    ["allen", ["ERROR", "WARNING", "HINT"], "allen"],
    ["allen", [], "allen"],
  ] as const)("puts the severities of %j, %j, in it as %j", (query, severities, written) => {
    expect(withSeverityTag(query, new Set(severities))).toBe(written);
  });
});

describe("withValidatorTag", () => {
  it.each([
    ["allen", ["pynwb"], "allen validator:pynwb"],
    ["", ["nwbinspector", "pynwb"], "validator:nwbinspector,pynwb"],
    ["validator:pynwb x", ["pynwb", "dandi"], "validator:pynwb,dandi x"],
    ["allen", null, "allen"],
    ["allen", [], "allen"],
  ] as const)("puts the validators of %j, %j, in it as %j", (query, validators, written) => {
    expect(withValidatorTag(query, validators === null ? null : new Set(validators))).toBe(written);
  });
});

describe("suggestionTip", () => {
  /** A hint as it reads, its code in backticks. */
  const read = (query: string, caret = query.length): string | null =>
    suggestionTip(query, caret)
      ?.map((part) => (typeof part === "string" ? part : `\`${part.code}\``))
      .join("") ?? null;

  it.each([
    ["", 0],
    ["severity:error ", 15],
    ["-", 1],
  ])("tells a new term in %j how to leave one out and quote a phrase", (query, caret) => {
    expect(read(query, caret)).toBe(
      'Every term must match. Put `-` in front to leave a term out, as in `-severity:hint`, and quotes around words to find them together, as in `"argument missing"`.',
    );
  });

  it.each([
    ["severity:", "severity:error,warning"],
    ["-validator:py", "validator:pynwb,nwbinspector"],
    ["standard:", "standard:NWB,BIDS"],
    ["dandiset:20", "dandiset:000020,000021"],
  ])("tells a value of %j that it takes several", (query, example) => {
    expect(read(query)).toBe(`Commas take any of several, as in \`${example}\`.`);
  });

  it.each(["dandisets:", "results:>1", "assets:", "files:", "ids:"])("tells a count of %j it may be typed", (query) => {
    expect(read(query)).toBe("Or type your own: `12`, `<=5`, or a range such as `5..20` or `10..*`.");
  });

  it.each(["subject", "validatr:", "description:x"])("says nothing while %j is typed", (query) => {
    expect(read(query)).toBe(null);
  });
});
