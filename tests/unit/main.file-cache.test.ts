// @vitest-environment jsdom
// Boots on a Dandiset of the newest tag in a browser with IndexedDB, on records that give the
// SHA-256 of every file the page reads, as the records' manifests and capsules.tsv do. The tag's
// tables and the Dandiset's results are kept as they are read; read again, as on a Refresh, they
// come from there, and only the summary and the manifest come from GitHub.
import { createHash } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { openFileCache } from "../../src/lib/fileCache";
import { MOCK_TAG, mockFiles } from "../../src/lib/mockData";
import { recordsFileUrl, recordsManifestUrl, resultsUrl, type RecordsFile } from "../../src/lib/sources";
import { bootMain, el, githubFetch, stubScrolling } from "./helpers/mainHarness";
import type { FetchRouter } from "@brain-bbqs/test-utils/vitest";

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const TABLES: RecordsFile[] = ["capsules.tsv", "common_issues.tsv", "capsule_issues.jsonl"];

const files = mockFiles();
const RESULTS = resultsUrl("999001", MOCK_TAG, true);
const results = files.get(RESULTS) ?? "";
const capsules = (files.get(recordsFileUrl(MOCK_TAG, "capsules.tsv")) ?? "").replace(
  /^(999001\t.*)\tn\/a\ttrue$/m,
  `$1\t${sha256(results)}\ttrue`,
);
for (const gzip of [false, true]) files.set(recordsFileUrl(MOCK_TAG, "capsules.tsv", gzip), capsules);
const listed = TABLES.map((file) => {
  const text = files.get(recordsFileUrl(MOCK_TAG, file)) ?? "";
  return [file, { sha256: sha256(text), gzip: `${file}.gz` }];
});
files.set(recordsManifestUrl(MOCK_TAG), JSON.stringify({ files: Object.fromEntries(listed) }));

const databases = new IDBFactory();
let fetchMock: FetchRouter;

beforeAll(async () => {
  fetchMock = githubFetch(files);
  await bootMain({
    url: "?dandiset=999001",
    fetch: fetchMock,
    beforeImport: () => {
      stubScrolling();
      Object.defineProperty(window, "indexedDB", { value: databases, configurable: true });
    },
  });
});

async function isKept(url: string, sha: string): Promise<boolean> {
  const cache = await openFileCache(() => databases);
  return (await cache?.get(url, sha)) != null;
}

describe("the files the page keeps between visits", () => {
  it("are the gzipped tables and results it read, under their SHA-256", async () => {
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    await vi.waitFor(async () => {
      expect(await isKept(RESULTS, sha256(results))).toBe(true);
      for (const [file, entry] of listed as [RecordsFile, { sha256: string }][]) {
        expect(await isKept(recordsFileUrl(MOCK_TAG, file, true), entry.sha256)).toBe(true);
      }
    });
  });

  it("are read in place of GitHub while the records give the same SHA-256", async () => {
    el("refresh-btn").click();
    await vi.waitFor(() => expect(el<HTMLButtonElement>("refresh-btn").disabled).toBe(false));
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    expect(fetchMock.callsTo("manifest.json").length).toBe(2);
    expect(fetchMock.callsTo("summary.tsv").length).toBe(2);
    for (const file of TABLES) expect(fetchMock.callsTo(recordsFileUrl(MOCK_TAG, file, true)).length).toBe(1);
    expect(fetchMock.callsTo(RESULTS).length).toBe(1);
    expect(el("dandiset-issues").querySelectorAll(":scope > li").length).toBe(4);
  });
});
