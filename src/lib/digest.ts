// The SHA-256 of what the page read, which the records publish for each file the page keeps
// between visits (see lib/fileCache.ts), so that a kept copy is reused only while it is current.
import type { Bytes } from "./gzip";

const SHA256 = /^[0-9a-f]{64}$/;

/** A SHA-256 as the records write it, in lowercase hex, or null for anything else. */
export function readSha256(value: string | undefined): string | null {
  const text = value?.trim().toLowerCase() ?? "";
  return SHA256.test(text) ? text : null;
}

/** Whether this page can hash: browsers give `crypto.subtle` to secure contexts (https, localhost) only. */
export function canDigest(): boolean {
  return (globalThis.crypto as Crypto | undefined)?.subtle !== undefined;
}

export async function sha256(bytes: Bytes): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
