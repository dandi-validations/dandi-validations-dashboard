import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canGunzip, gunzip, readAll } from "../../src/lib/gzip";

afterEach(() => {
  vi.unstubAllGlobals();
});

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe("gunzip", () => {
  it("unpacks a gzipped file to the bytes it was packed from", async () => {
    const results = '{"id": "NWBI.check_subject_age", "severity": "ERROR"}\n'.repeat(500);
    const packed = new Uint8Array(gzipSync(results));
    expect(packed.byteLength).toBeLessThan(results.length / 10);
    expect(text(await gunzip(packed))).toBe(results);
  });

  it("fails on anything that is not gzip", async () => {
    await expect(gunzip(new TextEncoder().encode("dandiset_id\tcapsule\n"))).rejects.toThrow();
  });

  it("is not offered by a browser without DecompressionStream", () => {
    expect(canGunzip()).toBe(true);
    vi.stubGlobal("DecompressionStream", undefined);
    expect(canGunzip()).toBe(false);
  });
});

describe("readAll", () => {
  it("joins a stream's chunks, counting the bytes read after each", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        for (const chunk of ["ab", "", "cde"]) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
    const counted: number[] = [];
    expect(text(await readAll(stream, (loaded) => counted.push(loaded)))).toBe("abcde");
    expect(counted).toEqual([2, 2, 5]);
  });
});
