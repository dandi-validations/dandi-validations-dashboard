import { describe, expect, it } from "vitest";
import { TsvError, numberCell, parseTsv, requireColumns, textCell } from "../../src/lib/tsv";

describe("parseTsv", () => {
  it("reads rows by the header, skipping blank lines and tolerating CRLF", () => {
    expect(parseTsv("a\tb\r\n1\t2\n\n3\t\n")).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "" },
    ]);
  });

  it("fills a short row's missing cells with empty strings", () => {
    expect(parseTsv("a\tb\tc\n1")).toEqual([{ a: "1", b: "", c: "" }]);
  });

  it("reads nothing from an empty file or a bare header", () => {
    expect(parseTsv("")).toEqual([]);
    expect(parseTsv("a\tb\n")).toEqual([]);
  });
});

describe("requireColumns", () => {
  it("passes a table with every column, and an empty one", () => {
    expect(() => requireColumns(parseTsv("a\tb\n1\t2"), ["a", "b"], "t.tsv")).not.toThrow();
    expect(() => requireColumns([], ["a"], "t.tsv")).not.toThrow();
  });

  it("names the columns a table lacks", () => {
    expect(() => requireColumns(parseTsv("a\n1"), ["a", "b", "c"], "t.tsv")).toThrow(
      new TsvError("t.tsv has no b, c column."),
    );
  });
});

describe("cells", () => {
  it.each([
    ["12", 12],
    [" 3.5 ", 3.5],
    ["n/a", null],
    ["N/A", null],
    ["", null],
    ["abc", null],
    [undefined, null],
  ])("numberCell(%j) is %j", (value, expected) => {
    expect(numberCell(value)).toBe(expected);
  });

  it.each([
    [" draft ", "draft"],
    ["n/a", null],
    ["", null],
    [undefined, null],
  ])("textCell(%j) is %j", (value, expected) => {
    expect(textCell(value)).toBe(expected);
  });
});
