import { afterEach, describe, expect, it, vi } from "vitest";
import { canDigest, readSha256, sha256 } from "../../src/lib/digest";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sha256", () => {
  it.each([
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  ])("hashes %j as the records do, in lowercase hex", async (content, expected) => {
    expect(await sha256(new TextEncoder().encode(content))).toBe(expected);
  });

  it("is not offered where the page has no crypto.subtle, as outside a secure context", () => {
    expect(canDigest()).toBe(true);
    vi.stubGlobal("crypto", {});
    expect(canDigest()).toBe(false);
    vi.stubGlobal("crypto", undefined);
    expect(canDigest()).toBe(false);
  });
});

describe("readSha256", () => {
  const sha = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

  it.each([
    [sha, sha],
    [` ${sha.toUpperCase()} `, sha],
    ["n/a", null],
    [sha.slice(1), null],
    [`${sha.slice(1)}g`, null],
    [undefined, null],
  ])("reads %j as %j", (value, expected) => {
    expect(readSha256(value)).toBe(expected);
  });
});
