// Downloads one of the records' files as text, reporting progress for the large ones (a
// Dandiset's results can run to tens of megabytes).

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

async function readBody(response: Response, onProgress: FetchTextOptions["onProgress"]): Promise<string> {
  if (!onProgress || !response.body) return response.text();
  const announced = Number(response.headers.get("content-length"));
  // A compressed response announces its compressed size, which the bytes read here outgrow.
  const total = Number.isFinite(announced) && announced > 0 ? announced : null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    loaded += value.byteLength;
    text += decoder.decode(value, { stream: true });
    onProgress({ loaded, total: total !== null && loaded <= total ? total : null });
  }
  return text + decoder.decode();
}

/** Fetches a URL as text, failing with a SourceError on anything but a 2xx answer. */
export const fetchText: FetchText = async (url, options = {}) => {
  let response: Response;
  try {
    response = await fetch(url, { signal: options.signal, cache: options.fresh ? "no-cache" : "default" });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new SourceError("GitHub could not be reached. Check the connection and try again.");
  }
  if (!response.ok) throw new SourceError(`${url} answered ${response.status}.`, response.status);
  return readBody(response, options.onProgress);
};
