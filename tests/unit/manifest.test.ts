import { describe, expect, it } from "vitest";
import { readManifest } from "../../src/lib/manifest";

const SHA = "34f8e9ab7fa6e7f768581e645e0b6a80db773b4be971b581dd436ced5abb0ebe";

describe("readManifest", () => {
  it("reads each file's SHA-256 and the name of its gzipped copy, as the records write them", () => {
    const manifest = readManifest(
      JSON.stringify({
        files: {
          "capsules.tsv": { sha256: SHA, bytes: 332617, gzip: "capsules.tsv.gz", gzip_bytes: 56445 },
          "common_issues.tsv": { sha256: "not a hash", bytes: 3 },
          "capsule_issues.jsonl": "not an entry",
        },
      }),
    );
    expect([...manifest]).toEqual([
      ["capsules.tsv", { sha256: SHA, gzip: "capsules.tsv.gz" }],
      ["common_issues.tsv", { sha256: null, gzip: null }],
    ]);
  });

  it.each([["not JSON"], ["[]"], ['{"files": []}'], ["{}"], [""]])("lists nothing for %j", (text) => {
    expect(readManifest(text).size).toBe(0);
  });
});
