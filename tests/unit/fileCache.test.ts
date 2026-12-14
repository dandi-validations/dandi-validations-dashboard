import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { openFileCache, type FileCache, type StoredFile } from "../../src/lib/fileCache";

const SHA = (n: number): string => String(n).repeat(64).slice(0, 64);

function file(url: string, sha256: string, bytes: number, gzip = true): StoredFile {
  return { url, sha256, gzip, body: new Uint8Array(bytes).fill(7) };
}

/** A cache over a fresh database, on a clock that ticks once per reading. */
async function open(budget = 100): Promise<{ cache: FileCache; databases: IDBFactory }> {
  const databases = new IDBFactory();
  let time = 0;
  const cache = await openFileCache(() => databases, { budget, now: () => ++time });
  if (cache === null) throw new Error("No cache opened");
  return { cache, databases };
}

describe("the file cache", () => {
  it("gives back a kept file while its SHA-256 is the one asked for, and none after", async () => {
    const { cache } = await open();
    await cache.put(file("https://example.org/capsules.tsv.gz", SHA(1), 10));
    const kept = await cache.get("https://example.org/capsules.tsv.gz", SHA(1));
    expect(kept).toMatchObject({ url: "https://example.org/capsules.tsv.gz", sha256: SHA(1), gzip: true });
    expect(Array.from(kept?.body ?? [])).toEqual(Array(10).fill(7));
    expect(await cache.get("https://example.org/capsules.tsv.gz", SHA(2))).toBe(null);
    expect(await cache.get("https://example.org/other.tsv.gz", SHA(1))).toBe(null);
  });

  it("keeps one copy of a URL, the last one put", async () => {
    const { cache } = await open();
    await cache.put(file("https://example.org/a", SHA(1), 10));
    await cache.put(file("https://example.org/a", SHA(2), 20, false));
    expect(await cache.get("https://example.org/a", SHA(1))).toBe(null);
    expect(await cache.get("https://example.org/a", SHA(2))).toMatchObject({ gzip: false });
  });

  it("drops the copies used longest ago once they outgrow the budget", async () => {
    const { cache } = await open(100);
    await cache.put(file("https://example.org/a", SHA(1), 40));
    await cache.put(file("https://example.org/b", SHA(2), 40));
    // Reading a uses it, so b is now the one used longest ago.
    expect(await cache.get("https://example.org/a", SHA(1))).not.toBe(null);
    await cache.put(file("https://example.org/c", SHA(3), 40));
    expect(await cache.get("https://example.org/b", SHA(2))).toBe(null);
    expect(await cache.get("https://example.org/a", SHA(1))).not.toBe(null);
    expect(await cache.get("https://example.org/c", SHA(3))).not.toBe(null);
  });

  it("keeps nothing larger than the budget, and drops nothing for it", async () => {
    const { cache } = await open(100);
    await cache.put(file("https://example.org/a", SHA(1), 60));
    await cache.put(file("https://example.org/huge", SHA(2), 101));
    expect(await cache.get("https://example.org/huge", SHA(2))).toBe(null);
    expect(await cache.get("https://example.org/a", SHA(1))).not.toBe(null);
  });

  it("keeps the copies from one visit to the next", async () => {
    const { cache, databases } = await open();
    await cache.put(file("https://example.org/a", SHA(1), 10));
    const later = await openFileCache(() => databases);
    expect(await later?.get("https://example.org/a", SHA(1))).not.toBe(null);
  });

  it.each([
    ["no IndexedDB", () => undefined],
    [
      "an IndexedDB the page may not use",
      () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    ],
  ])("is not there with %s", async (_, factory) => {
    expect(await openFileCache(factory)).toBe(null);
  });

  it("is not there when the database fails to open", async () => {
    const failing = {
      open: () => {
        const request = { onsuccess: null, onerror: null, onupgradeneeded: null } as unknown as IDBOpenDBRequest;
        Object.defineProperty(request, "error", { value: new DOMException("Quota", "QuotaExceededError") });
        setTimeout(() => request.onerror?.call(request, new Event("error")));
        return request;
      },
    } as unknown as IDBFactory;
    expect(await openFileCache(() => failing)).toBe(null);
  });
});
