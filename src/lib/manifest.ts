// manifest.json, on each capsule tag's branch of the records: the SHA-256 of each file the
// dashboard reads there, and the name of the file's gzipped copy, as the records'
// code/manifest.py writes them.
import { readSha256 } from "./digest";

export interface ManifestEntry {
  /** The SHA-256 of the file's content, or null where the manifest gives none. */
  sha256: string | null;
  /** The name of its gzipped copy, or null where it has none. */
  gzip: string | null;
}

/** The manifest's entries by file name. */
export type Manifest = ReadonlyMap<string, ManifestEntry>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a manifest; what it cannot read lists nothing, so those files are read plain. */
export function readManifest(text: string): Manifest {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return new Map();
  }
  const files = isObject(manifest) && isObject(manifest.files) ? manifest.files : {};
  const entries = new Map<string, ManifestEntry>();
  for (const [name, entry] of Object.entries(files)) {
    if (!isObject(entry)) continue;
    entries.set(name, {
      sha256: typeof entry.sha256 === "string" ? readSha256(entry.sha256) : null,
      gzip: typeof entry.gzip === "string" ? entry.gzip : null,
    });
  }
  return entries;
}
