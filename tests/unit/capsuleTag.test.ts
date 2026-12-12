import { describe, expect, it } from "vitest";
import { codebaseVersion, parseCapsuleTag, tagOfCapsule } from "../../src/lib/capsuleTag";

const TAG = "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0";

describe("parseCapsuleTag", () => {
  it("spells out the tools and versions of a tag", () => {
    expect(parseCapsuleTag(TAG)).toEqual([
      { name: "dandi", version: "0.82.0" },
      { name: "dandischema", version: "0.14.0" },
      { name: "nwbinspector", version: "0.7.2" },
      { name: "pynwb", version: "4.2.0" },
      { name: "hdmf", version: "6.2.0" },
      { name: "bids-validator", version: "3.0.2" },
      { name: "dandi-validations", version: "0.12.0" },
    ]);
  });

  it("reads the older dash-separated tags, and keeps an unknown letter as it is", () => {
    expect(parseCapsuleTag("d0.82.0-s0.14.0-x1")).toEqual([
      { name: "dandi", version: "0.82.0" },
      { name: "dandischema", version: "0.14.0" },
      { name: "x", version: "1" },
    ]);
  });

  it.each(["", "main", "d0.82.0-rc1", "summary"])("is null for %j", (tag) => {
    expect(parseCapsuleTag(tag)).toBe(null);
  });
});

describe("codebaseVersion and tagOfCapsule", () => {
  it("reads the version of DANDI Validations a tag ends with", () => {
    expect(codebaseVersion(TAG)).toBe("v0.12.0");
    expect(codebaseVersion("summary")).toBe(null);
  });

  it("reads the tag at the end of a capsule's directory", () => {
    expect(tagOfCapsule(`pipeline-dandi+validate_tag-${TAG}`)).toBe(TAG);
    expect(tagOfCapsule("pipeline-dandi+validate")).toBe(null);
  });
});
