import { describe, expect, it } from "vitest";
import { EMPTY_ROUTE, readRoute, sameRoute, writeRoute } from "../../src/lib/route";

const TAG = "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0";

describe("readRoute", () => {
  it("reads the tag, the Dandiset and its issue", () => {
    expect(readRoute(`?tag=${TAG}&dandiset=000008&issue=NWBI.check_subject_age`)).toEqual({
      tag: TAG,
      dandiset: "000008",
      issue: "NWBI.check_subject_age",
    });
    expect(readRoute("")).toEqual(EMPTY_ROUTE);
  });

  it("drops what cannot be one, and an issue without a Dandiset", () => {
    expect(readRoute("?tag=../x&dandiset=8&issue=a")).toEqual(EMPTY_ROUTE);
    expect(readRoute("?issue=a")).toEqual(EMPTY_ROUTE);
    expect(readRoute("?dandiset=000008&issue=")).toEqual({ tag: null, dandiset: "000008", issue: null });
  });
});

describe("writeRoute", () => {
  it("round-trips a route, keeping the test flags bare", () => {
    const route = { tag: TAG, dandiset: "000008", issue: "pynwb.VectorIndex: incorrect type - expected 'uint8'" };
    const search = writeRoute("?test&mock_data", route);
    expect(search.startsWith("?test&mock_data&tag=")).toBe(true);
    expect(readRoute(search)).toEqual(route);
  });

  it("removes what the route no longer has", () => {
    expect(writeRoute(`?tag=${TAG}&dandiset=000008&issue=x`, { tag: TAG, dandiset: null, issue: null })).toBe(
      `?tag=${TAG}`,
    );
    expect(writeRoute("?dandiset=000008", EMPTY_ROUTE)).toBe("");
  });

  it("compares routes", () => {
    expect(sameRoute(EMPTY_ROUTE, { tag: null, dandiset: null, issue: null })).toBe(true);
    expect(sameRoute(EMPTY_ROUTE, { ...EMPTY_ROUTE, dandiset: "000008" })).toBe(false);
  });
});
