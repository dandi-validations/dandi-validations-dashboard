import { describe, expect, it } from "vitest";
import {
  QUALIFIERS,
  closestQualifier,
  dandisetsByIssue,
  formatTerm,
  matchesIssueQuery,
  parseIssueQuery,
  parseTerms,
  qualifierInfo,
  readCountRange,
  termAt,
  type IssueQuery,
} from "../../src/lib/issueQuery";
import { issueKey, readCapsuleIssues, readCommonIssues, type CommonIssue } from "../../src/lib/issues";
import { fixture } from "./helpers/fixtures";

const ISSUES = readCommonIssues(fixture("common_issues.tsv"));
const STATE = readCapsuleIssues(fixture("capsule_issues.jsonl"));
const BY_ISSUE = dandisetsByIssue(ISSUES, STATE);
const dandisetsOf = (issue: CommonIssue): ReadonlySet<string> => BY_ISSUE.get(issueKey(issue)) ?? new Set();

/** The issues a search finds in the fixture, in its order. */
const find = (query: string): string[] =>
  ISSUES.filter((issue) => matchesIssueQuery(issue, parseIssueQuery(query), dandisetsOf)).map((issue) => issue.issue);

const SUBJECT_AGE = "NWBI.check_subject_age";
const DESCRIPTION = "pynwb.VectorIndex/description: argument missing";
const DURATION =
  "NWBI.During evaluation of 'check_units_table_duration' - <class 'TypeError'>: Indexing arrays must have integer dtypes";
const RESOLUTION = "NWBI.check_units_resolution_is_set";
const INCORRECT_TYPE = "pynwb.VectorIndex: incorrect type - expected 'uint8', got 'int32'";
const ALL = [SUBJECT_AGE, DESCRIPTION, DURATION, RESOLUTION, INCORRECT_TYPE];

describe("parseIssueQuery", () => {
  it("reads words, phrases and qualifiers, each of which may be excluded", () => {
    expect(parseIssueQuery('Subject -"argument missing" severity:Error,warn -validator:PyNWB dandisets:>5')).toEqual({
      conditions: [
        { kind: "text", text: "subject", negated: false },
        { kind: "text", text: "argument missing", negated: true },
        { kind: "severity", severities: ["ERROR", "WARNING"], negated: false },
        { kind: "validator", values: ["pynwb"], negated: true },
        { kind: "count", field: "dandisets", range: { min: 6, max: Infinity }, negated: false },
      ],
      notes: [],
    } satisfies IssueQuery);
  });

  it.each([
    ["an unknown name", "description: argument", ["description:", "argument"]],
    ["a quoted qualifier", '"severity:error"', ["severity:error"]],
    ["a lone dash", "- check", ["check"]],
    ["a quote not yet closed", 'check "argument miss', ["check", "argument miss"]],
  ])("reads %s as text", (_, query, texts) => {
    const { conditions } = parseIssueQuery(query);
    expect(conditions.map((each) => (each.kind === "text" ? each.text : each.kind))).toEqual(texts);
  });

  it("calls assets files, and reads a Dandiset with or without its leading zeros", () => {
    expect(parseIssueQuery("assets:3 dandiset:4,000005").conditions).toEqual([
      { kind: "count", field: "files", range: { min: 3, max: 3 }, negated: false },
      { kind: "dandiset", dandisets: ["000004", "000005"], negated: false },
    ]);
  });

  it("leaves out a qualifier with no value yet, as while it is typed", () => {
    expect(parseIssueQuery('severity: validator:, dandisets: ""')).toEqual({ conditions: [], notes: [] });
  });

  it.each([
    ["severity:info", "a severity is error, warning or hint"],
    ["-results:lots", "a count is a number, a comparison such as >10, or a range such as 5..20"],
    ["ids:>=x", "a count is a number, a comparison such as >10, or a range such as 5..20"],
    ["dandiset:>3", "a Dandiset is its ID, such as 000020 (dandisets: counts them)"],
  ])("names %s, which it cannot read, and leaves it out", (token, reason) => {
    expect(parseIssueQuery(`check ${token}`)).toEqual({
      conditions: [{ kind: "text", text: "check", negated: false }],
      notes: [{ lead: "Ignored ", token, rest: `, as ${reason}.` }],
    });
  });

  it.each([
    [
      "severity:error severity:warning",
      "severity:warning",
      "an issue has one severity: give several in one term, as in severity:error,warning",
    ],
    [
      "validator:pynwb,x Validator:X,nwbinspector",
      "Validator:X,nwbinspector",
      "an issue has one validator: give several in one term, as in validator:pynwb,x,nwbinspector",
    ],
    [
      'standard:"DANDI LAYOUT" standard:NWB',
      "standard:NWB",
      'an issue has one standard: give several in one term, as in standard:"DANDI LAYOUT,NWB"',
    ],
  ])("leaves out the second term of a field an issue has one of in %j, and names it", (query, token, reason) => {
    const { conditions, notes } = parseIssueQuery(query);
    expect(conditions.length).toBe(1);
    expect(notes).toEqual([{ lead: "Ignored ", token, rest: `, as ${reason}.` }]);
  });

  it.each([
    ["excluded values", "-severity:hint -severity:warning severity:error"],
    ["a qualifier given no value", "severity: severity:error"],
    ["the Dandisets an issue is found in", "dandiset:20 dandiset:21"],
    ["a count's bounds", "dandisets:>1 dandisets:<10"],
  ])("reads every term of %s, as repeating one means something", (_, query) => {
    const { conditions, notes } = parseIssueQuery(query);
    expect(notes).toEqual([]);
    expect(conditions.length).toBe(query.split(" ").filter((term) => !term.endsWith(":")).length);
  });

  it("searches a name close to a qualifier's as text, and asks whether it was meant", () => {
    expect(parseIssueQuery("validatr:pynwb description:")).toEqual({
      conditions: [
        { kind: "text", text: "validatr:pynwb", negated: false },
        { kind: "text", text: "description:", negated: false },
      ],
      notes: [
        {
          lead: "Searched ",
          token: "validatr:pynwb",
          rest: " as text, as no qualifier is validatr:. Did you mean validator:?",
        },
      ],
    });
  });
});

describe("parseTerms and termAt", () => {
  it("places each term in the search", () => {
    expect(parseTerms(' -Severity:error "a b"  x:"c d')).toEqual([
      { start: 1, end: 16, negated: true, key: "severity", qualifier: "severity", value: "error" },
      { start: 17, end: 22, negated: false, key: null, qualifier: null, value: "a b" },
      { start: 24, end: 30, negated: false, key: "x", qualifier: null, value: "c d" },
    ]);
    expect(parseTerms("files:3")[0].qualifier).toBe("files");
  });

  it("finds the term the caret is in or just after, or an empty one between terms", () => {
    expect(termAt("severity:e x", 10).value).toBe("e");
    expect(termAt("severity:e x", 11).value).toBe("x");
    expect(termAt("a  b", 2)).toEqual({ start: 2, end: 2, negated: false, key: null, qualifier: null, value: "" });
  });

  it.each([
    ["validatr", "validator"],
    ["id", "ids"],
    ["result", "results"],
    ["description", null],
  ])("takes %s for the qualifier %s", (name, meant) => {
    expect(closestQualifier(name)?.key ?? null).toBe(meant);
  });
});

describe("readCountRange", () => {
  it.each([
    ["12", { min: 12, max: 12 }],
    ["1,000", { min: 1000, max: 1000 }],
    [">10", { min: 11, max: Infinity }],
    [">=10", { min: 10, max: Infinity }],
    ["<10", { min: 0, max: 9 }],
    ["<=10", { min: 0, max: 10 }],
    ["5..20", { min: 5, max: 20 }],
    ["5..*", { min: 5, max: Infinity }],
    ["*..20", { min: 0, max: 20 }],
  ])("reads %s", (text, range) => {
    expect(readCountRange(text)).toEqual(range);
  });

  it.each(["", ">", "1.5", "-3", "1,00", "a..b", "5..", "=5"])("cannot read %j", (text) => {
    expect(readCountRange(text)).toBe(null);
  });
});

describe("matchesIssueQuery", () => {
  it.each([
    ["", ALL],
    ["SUBJECT age", [SUBJECT_AGE]],
    ["-check", [DESCRIPTION, INCORRECT_TYPE]],
    ['"incorrect type"', [INCORRECT_TYPE]],
    ["severity:warning", [RESOLUTION]],
    ["severity:w,e -validator:nwbinspector", [DESCRIPTION, INCORRECT_TYPE]],
    ["validator:pynwb standard:nwb", [DESCRIPTION, INCORRECT_TYPE]],
    // nwbinspector's results name no standard, and are counted as NWB's.
    ["standard:nwb -validator:pynwb", [SUBJECT_AGE, DURATION, RESOLUTION]],
    ["dandisets:>8", [SUBJECT_AGE, DESCRIPTION]],
    ["dandisets:6..8 -severity:warning", [DURATION, INCORRECT_TYPE]],
    ["results:>=1,000 assets:<1000", [DESCRIPTION, INCORRECT_TYPE]],
    ["ids:>1", [DESCRIPTION, INCORRECT_TYPE]],
    // The ID with the most results is searched as well as the issue.
    ["electrodes_index -incorrect", [DESCRIPTION]],
    ["dandiset:4 -validator:pynwb", [SUBJECT_AGE, DURATION, RESOLUTION]],
    ["-dandiset:000004", []],
    ["dandiset:999999", []],
    ["severity:nonsense check_subject", [SUBJECT_AGE]],
  ])("finds what %j asks for", (query, found) => {
    expect(find(query)).toEqual(found);
  });
});

describe("dandisetsByIssue", () => {
  it("takes every Dandiset with an issue from the state", () => {
    const [subjectAge] = ISSUES;
    expect([...(BY_ISSUE.get(issueKey(subjectAge)) ?? [])]).toEqual(["000004", "000005"]);
  });

  it("falls back on the examples without the state", () => {
    const [subjectAge] = ISSUES;
    expect([...(dandisetsByIssue(ISSUES, null).get(issueKey(subjectAge)) ?? [])]).toEqual(subjectAge.exampleDandisets);
  });
});

describe("formatTerm", () => {
  it("quotes a value with a space or a quote, and marks an excluded one", () => {
    expect(formatTerm("validator", "pynwb")).toBe("validator:pynwb");
    expect(formatTerm("standard", 'a "b" c', true)).toBe('-standard:"a b c"');
  });
});

describe("QUALIFIERS", () => {
  it("lists every qualifier once, as it is typed, in the order suggestions list them", () => {
    expect(QUALIFIERS.map((info) => info.key)).toEqual([
      "severity",
      "validator",
      "standard",
      "dandiset",
      "dandisets",
      "results",
      "assets",
      "ids",
    ]);
    expect(qualifierInfo("files")).toEqual({ qualifier: "files", key: "assets", description: "In this many assets" });
  });
});
