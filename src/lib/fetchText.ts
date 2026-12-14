// Downloads one of the records' files as text, reporting progress for the large ones (a
// Dandiset's results can run to tens of megabytes). A gzipped copy is unpacked here. A file whose
// SHA-256 the records give is kept between visits (see lib/fileCache.ts), and read from there
// for as long as the records give the same SHA-256.
import { canDigest, sha256 } from "./digest";
import type { FileCache } from "./fileCache";
import { gunzip, readAll, type Bytes } from "./gzip";

export interface FetchProgress {
  loaded: number;
  /** The size the server announced, or null when it did not. */
  total: number | null;
}

export interface FetchTextOptions {
  signal?: AbortSignal;
  onProgress?: (progress: FetchProgress) => void;
  /** Revalidate with GitHub rather than take the browser's copy, which it keeps for five minutes. */
  fresh?: boolean;
  /** The file is a gzipped copy, to unpack. */
  gzip?: boolean;
  /** The SHA-256 the records give for the file's content, under which a copy kept from a visit before is read. */
  sha256?: string | null;
}

/** A file that could not be read, saying whether it is simply not there. */
export class SourceError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "SourceError";
    this.status = status;
  }

  get notFound(): boolean {
    return this.status === 404;
  }
}

export type FetchText = (url: string, options?: FetchTextOptions) => Promise<string>;

async function readBody(response: Response, onProgress: FetchTextOptions["onProgress"]): Promise<Bytes> {
  if (!onProgress || !response.body) return new Uint8Array(await response.arrayBuffer());
  const announced = Number(response.headers.get("content-length"));
  // A response GitHub compressed announces its compressed size, which the bytes read here outgrow.
  // A gzipped copy is served as it is, so its size is the one the bytes read here count up to.
  const total = Number.isFinite(announced) && announced > 0 ? announced : null;
  return readAll(response.body, (loaded) => {
    onProgress({ loaded, total: total !== null && loaded <= total ? total : null });
  });
}

/** Downloads a URL, failing with a SourceError on anything but a 2xx answer. */
async function download(url: string, options: FetchTextOptions): Promise<Bytes> {
  let response: Response;
  try {
    response = await fetch(url, { signal: options.signal, cache: options.fresh ? "no-cache" : "default" });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new SourceError("GitHub could not be reached. Check the connection and try again.");
  }
  if (!response.ok) throw new SourceError(`${url} answered ${response.status}.`, response.status);
  return readBody(response, options.onProgress);
}

async function unpack(url: string, body: Bytes, gzip: boolean): Promise<Bytes> {
  if (!gzip) return body;
  try {
    return await gunzip(body);
  } catch {
    throw new SourceError(`${url} could not be unpacked: it is not gzip.`);
  }
}

const decoder = new TextDecoder();

/** Keeps a copy under the SHA-256 of what it holds, which is not always what the records gave. */
async function keep(cache: FileCache, url: string, body: Bytes, content: Bytes, gzip: boolean): Promise<void> {
  await cache.put({ url, sha256: await sha256(content), gzip, body });
}

/**
 * Reads URLs as text, keeping the files the records give a SHA-256 for in the cache, when there is
 * one: each is read from there while the records give the same SHA-256, and from GitHub otherwise.
 */
export function createFetchText(cache: Promise<FileCache | null> | null = null): FetchText {
  return async (url, options = {}) => {
    const expected = options.sha256 ?? null;
    const kept = expected !== null && cache !== null ? await cache : null;
    if (kept !== null && expected !== null) {
      const stored = await kept.get(url, expected).catch(() => null);
      const content = stored === null ? null : await unpack(url, stored.body, stored.gzip).catch(() => null);
      if (content !== null) return decoder.decode(content);
    }
    const body = await download(url, options);
    const content = await unpack(url, body, options.gzip ?? false);
    // GitHub's caches can serve a file a few minutes older than the records that name it, so the
    // copy is kept under the SHA-256 of what it holds: it is then never taken for a newer one.
    if (kept !== null && canDigest()) void keep(kept, url, body, content, options.gzip ?? false).catch(() => {});
    return decoder.decode(content);
  };
}

/** Reads URLs as text, from GitHub every time. */
export const fetchText: FetchText = createFetchText();
