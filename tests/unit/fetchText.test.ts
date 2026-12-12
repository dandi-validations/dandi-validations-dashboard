import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceError, fetchText } from "../../src/lib/fetchText";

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
