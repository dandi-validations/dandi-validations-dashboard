import { describe, expect, it } from "vitest";
import { isRecord, parseRecord } from "../../src/lib/json";

describe("isRecord", () => {
  it.each([
    [{}, true],
    [{ a: 1 }, true],
    [[], false],
    [null, false],
    ["text", false],
    [3, false],
  ])("isRecord(%j) is %j", (value, expected) => {
    expect(isRecord(value)).toBe(expected);
  });
});

describe("parseRecord", () => {
  it.each([
    [null, {}],
    ["not json", {}],
    ["[1, 2]", {}],
    ["null", {}],
    ['"text"', {}],
    ['{"layout": "wide"}', { layout: "wide" }],
  ])("parseRecord(%j) is %j", (text, expected) => {
    expect(parseRecord(text)).toEqual(expected);
  });
});
