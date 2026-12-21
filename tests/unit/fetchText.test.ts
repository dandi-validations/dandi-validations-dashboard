import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceError, createFetchText } from "../../src/lib/fetchText";
import type { FileCache, StoredFile } from "../../src/lib/fileCache";

const fetchText = createFetchText();

afterEach(() => {
  vi.unstubAllGlobals();
});

function streamed(chunks: string[], headers: Record<string, string> = {}): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers });
}

describe("fetchText", () => {
  it("reads a file as text, from the browser's copy unless asked to revalidate it", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response("a\tb\n")));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchText("https://example.org/a.tsv")).toBe("a\tb\n");
    expect(fetchMock.mock.lastCall?.[1]?.cache).toBe("default");
    await fetchText("https://example.org/a.tsv", { fresh: true });
    expect(fetchMock.mock.lastCall?.[1]?.cache).toBe("no-cache");
  });

  it("reports progress as the body arrives, against the size the server announced", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(streamed(["ab", "cd"], { "content-length": "4" }))),
    );
    const progress: unknown[] = [];
    expect(await fetchText("https://example.org/r.jsonl", { onProgress: (p) => progress.push(p) })).toBe("abcd");
    expect(progress).toEqual([
      { loaded: 2, total: 4 },
      { loaded: 4, total: 4 },
    ]);
  });

  it("drops a total the body outgrows (a compressed response's) or that is not given", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(streamed(["abc", "de"], { "content-length": "3" }))),
    );
    const progress: unknown[] = [];
    await fetchText("https://example.org/r.jsonl", { onProgress: (p) => progress.push(p) });
    expect(progress).toEqual([
      { loaded: 3, total: 3 },
      { loaded: 5, total: null },
    ]);
  });

  it("fails with the status on an error answer, saying when the file is not there", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("404: Not Found", { status: 404 }))),
    );
    const error = await fetchText("https://example.org/missing").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).notFound).toBe(true);
    expect((error as SourceError).status).toBe(404);
  });

  it("fails plainly when GitHub cannot be reached, unless the read was called off", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const error = await fetchText("https://example.org/").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).notFound).toBe(false);
    expect((error as Error).message).toContain("could not be reached");

    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException("Aborted", "AbortError");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(abort)),
    );
    await expect(fetchText("https://example.org/", { signal: controller.signal })).rejects.toBe(abort);
  });
});

describe("fetchText on gzipped copies", () => {
  it("unpacks a gzipped copy, counting its progress against the size GitHub announces for it", async () => {
    const packed = gzipSync("a\tb\n".repeat(1000));
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(packed, { headers: { "content-length": String(packed.length) } }))),
    );
    const progress: { loaded: number; total: number | null }[] = [];
    const text = await fetchText("https://example.org/a.tsv.gz", { gzip: true, onProgress: (p) => progress.push(p) });
    expect(text).toBe("a\tb\n".repeat(1000));
    expect(progress.at(-1)).toEqual({ loaded: packed.length, total: packed.length });
  });

  it("fails on a copy that is not gzip", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("a\tb\n"))),
    );
    const error = await fetchText("https://example.org/a.tsv.gz", { gzip: true }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as Error).message).toContain("could not be unpacked");
  });
});

describe("fetchText with a cache", () => {
  const URL = "https://example.org/validation.jsonl.gz";
  const CONTENT = '{"id": "NWBI.check_subject_age"}\n';
  const SHA = createHash("sha256").update(CONTENT).digest("hex");
  const PACKED = new Uint8Array(gzipSync(CONTENT));

  /** A cache in memory that records what is put in it, and when the last put is done. */
  function memoryCache(kept: StoredFile[] = []): FileCache & { kept: StoredFile[]; stored: Promise<void> } {
    let stored!: () => void;
    const cache = {
      kept,
      stored: new Promise<void>((resolve) => (stored = resolve)),
      get: (url: string, sha256: string) =>
        Promise.resolve(kept.find((file) => file.url === url && file.sha256 === sha256) ?? null),
      put: (file: StoredFile) => {
        kept.push(file);
        stored();
        return Promise.resolve();
      },
    };
    return cache;
  }

  function serve(body: BodyInit = PACKED) {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(body)));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("keeps a file the records give a SHA-256 for, gzipped as it was read, and reads it from there after", async () => {
    const fetchMock = serve();
    const cache = memoryCache();
    const read = createFetchText(Promise.resolve(cache));
    expect(await read(URL, { gzip: true, sha256: SHA })).toBe(CONTENT);
    await cache.stored;
    expect(cache.kept).toEqual([{ url: URL, sha256: SHA, gzip: true, body: PACKED }]);
    expect(await read(URL, { gzip: true, sha256: SHA, fresh: true })).toBe(CONTENT);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads a file again once the records give another SHA-256 for it", async () => {
    const fetchMock = serve();
    const cache = memoryCache([{ url: URL, sha256: "0".repeat(64), gzip: true, body: PACKED }]);
    expect(await createFetchText(Promise.resolve(cache))(URL, { gzip: true, sha256: SHA })).toBe(CONTENT);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps a file under the SHA-256 of what GitHub served, not the one the records gave", async () => {
    serve();
    const cache = memoryCache();
    // GitHub's caches can serve a file a few minutes older than the manifest that names it.
    await createFetchText(Promise.resolve(cache))(URL, { gzip: true, sha256: "f".repeat(64) });
    await cache.stored;
    expect(cache.kept[0].sha256).toBe(SHA);
  });

  it("keeps nothing the records give no SHA-256 for, nor where the page cannot hash", async () => {
    serve();
    const cache = memoryCache();
    const read = createFetchText(Promise.resolve(cache));
    await read(URL, { gzip: true });
    vi.stubGlobal("crypto", {});
    await read(URL, { gzip: true, sha256: SHA });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(cache.kept).toEqual([]);
  });

  it("reads from GitHub when the cache fails, or holds a copy it cannot unpack", async () => {
    const fetchMock = serve();
    const broken: FileCache = {
      get: () => Promise.reject(new DOMException("Gone", "UnknownError")),
      put: () => Promise.reject(new DOMException("Full", "QuotaExceededError")),
    };
    expect(await createFetchText(Promise.resolve(broken))(URL, { gzip: true, sha256: SHA })).toBe(CONTENT);
    const garbled = memoryCache([{ url: URL, sha256: SHA, gzip: true, body: new TextEncoder().encode("garbled") }]);
    expect(await createFetchText(Promise.resolve(garbled))(URL, { gzip: true, sha256: SHA })).toBe(CONTENT);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reads from GitHub where the browser keeps no cache", async () => {
    const fetchMock = serve(CONTENT);
    expect(await createFetchText(Promise.resolve(null))(URL, { sha256: SHA })).toBe(CONTENT);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
