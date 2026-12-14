// Keeps the files the page read in the browser's IndexedDB between visits, each with the SHA-256
// of its content, so that a returning visitor downloads only the files whose SHA-256 the records
// now give differently. The browser's own HTTP cache does the same for five minutes at a time,
// but drops what it likes when it likes; GitHub cannot be asked for its ETags from the page.
//
// One copy is kept per URL, gzipped where it was read gzipped. Past a budget, the copies used
// longest ago are dropped. Anything that goes wrong here leaves the page reading from GitHub.
import type { Bytes } from "./gzip";

export interface StoredFile {
  /** Where it was read from. */
  url: string;
  /** The SHA-256 of its content, unpacked. */
  sha256: string;
  /** Whether `body` is gzipped. */
  gzip: boolean;
  /** The file as it was read. */
  body: Bytes;
}

export interface FileCache {
  /** The copy kept of a URL, if its content has this SHA-256, which counts as using it now. */
  get(url: string, sha256: string): Promise<StoredFile | null>;
  /** Keeps a copy of a URL in place of any other, then drops the copies used longest ago past the budget. */
  put(file: StoredFile): Promise<void>;
}

/** What the copies may take up together, in bytes: the results of hundreds of Dandisets, gzipped. */
export const CACHE_BUDGET = 64 * 1024 * 1024;

export interface FileCacheOptions {
  budget?: number;
  now?: () => number;
}

const DATABASE = "dandi-validations-dashboard";
const VERSION = 1;
/** What is known of each copy, by URL, read whole to choose what to drop. */
const ENTRIES = "entries";
/** The copies themselves, by URL, read one at a time. */
const BODIES = "bodies";

interface Entry {
  url: string;
  sha256: string;
  gzip: boolean;
  bytes: number;
  usedAt: number;
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB failed"));
  });
}

/** When a transaction is over; a request that fails first leaves it to fail unheard. */
function committed(transaction: IDBTransaction): Promise<void> {
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB aborted"));
  });
  done.catch(() => undefined);
  return done;
}

function isEntry(value: unknown): value is Entry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<Entry>;
  return (
    typeof entry.url === "string" &&
    typeof entry.sha256 === "string" &&
    typeof entry.gzip === "boolean" &&
    typeof entry.bytes === "number" &&
    typeof entry.usedAt === "number"
  );
}

/** A copy as IndexedDB gives it back, which can be an array of another realm than the page's. */
function asBytes(value: unknown): Bytes | null {
  if (!ArrayBuffer.isView(value)) return null;
  return new Uint8Array(value.buffer as ArrayBuffer, value.byteOffset, value.byteLength);
}

function createFileCache(database: IDBDatabase, budget: number, now: () => number): FileCache {
  return {
    async get(url, sha256) {
      const transaction = database.transaction([ENTRIES, BODIES], "readwrite");
      const done = committed(transaction);
      const entries = transaction.objectStore(ENTRIES);
      const entry: unknown = await settled(entries.get(url));
      const current = isEntry(entry) && entry.sha256 === sha256;
      const body = current ? asBytes(await settled(transaction.objectStore(BODIES).get(url))) : null;
      if (current && body !== null) entries.put({ ...entry, usedAt: now() });
      await done;
      return current && body !== null ? { url, sha256, gzip: entry.gzip, body } : null;
    },

    async put(file) {
      const bytes = file.body.byteLength;
      if (bytes > budget) return;
      const transaction = database.transaction([ENTRIES, BODIES], "readwrite");
      const done = committed(transaction);
      const entries = transaction.objectStore(ENTRIES);
      const bodies = transaction.objectStore(BODIES);
      const kept: Entry = { url: file.url, sha256: file.sha256, gzip: file.gzip, bytes, usedAt: now() };
      entries.put(kept);
      bodies.put(file.body, file.url);
      const all = (await settled(entries.getAll())).filter(isEntry);
      let total = all.reduce((sum, entry) => sum + entry.bytes, 0);
      for (const entry of all.sort((a, b) => a.usedAt - b.usedAt)) {
        if (total <= budget) break;
        if (entry.url === file.url) continue;
        entries.delete(entry.url);
        bodies.delete(entry.url);
        total -= entry.bytes;
      }
      await done;
    },
  };
}

/**
 * Opens the copies kept in IndexedDB, or gives null where the browser keeps none: no IndexedDB,
 * one the page may not use (as in some private windows), or one that fails to open.
 */
export async function openFileCache(
  factory: () => IDBFactory | undefined,
  { budget = CACHE_BUDGET, now = Date.now }: FileCacheOptions = {},
): Promise<FileCache | null> {
  try {
    const databases = factory();
    if (databases === undefined) return null;
    const opening = databases.open(DATABASE, VERSION);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(ENTRIES, { keyPath: "url" });
      opening.result.createObjectStore(BODIES);
    };
    const database = await settled(opening);
    // Another tab that opens a later version of the database takes it over.
    database.onversionchange = () => database.close();
    return createFileCache(database, budget, now);
  } catch {
    return null;
  }
}
