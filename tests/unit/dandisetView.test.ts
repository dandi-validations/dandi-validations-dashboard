// @vitest-environment jsdom
// The Dandiset's split view against the page's own markup and hand-made capsules and results, for
// what the mock records do not hold: a screen too narrow for a pane beside the list, results still
// being read or that could not be, lines that are no result, a list longer than a page, long and many
// messages, results about the Dandiset as a whole, and a capsule the records say little of.
import { bodyOf, installMatchMedia, mountHtml, readIndexHtml } from "@brain-bbqs/test-utils/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Capsule } from "../../src/lib/capsules";
import type { DandisetIssues } from "../../src/lib/issues";
import { DEFAULT_DANDISET_PAGE, type DandisetPageState } from "../../src/lib/pageState";
import { readResults } from "../../src/lib/results";
import {
  createDandisetView,
  NARROW,
  type DandisetContext,
  type DandisetView,
  type ResultsState,
} from "../../src/ui/dandiset";
import { getElements, type AppElements } from "../../src/ui/elements";
import { createTooltip } from "../../src/ui/tooltip";

const ID = "999001";
const TAG = "d0.0.2";
const BLOB = "https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef01-2345";

let narrow = false;
let els: AppElements;
let view: DandisetView;
const pin = vi.fn<(issue: string | null) => void>();
const retryResults = vi.fn<() => void>();
const onChange = vi.fn<(typing: boolean) => void>();

/** The page's markup with a view of its own, on a screen as narrow as `narrow` says. */
function mount(): void {
  installMatchMedia((query) => narrow && query === NARROW);
  mountHtml(bodyOf(readIndexHtml(), { stripScripts: true }));
  els = getElements();
  view = createDandisetView(els, createTooltip(els.tooltip), { pin, retryResults }, onChange, window, {
    locale: "en-US",
    timeZone: "UTC",
  });
}

function resize(to: boolean): void {
  narrow = to;
  window.dispatchEvent(new Event("resize"));
}

function capsule(over: Partial<Capsule> = {}): Capsule {
  return {
    dandisetId: ID,
    tag: TAG,
    status: "successful",
    dandisetVersion: "0.240101.0000",
    assets: 3,
    createdAt: "2000-01-02T03:04:05+00:00",
    exitCode: 0,
    wallClockSeconds: 61,
    peakRssBytes: 2048,
    totalResults: 5,
    severities: { error: 1, warning: 1, hint: 1, info: 3 },
    filesStreamed: 3,
    filesMissingContent: 0,
    filesWithIssues: 2,
    resultsSha256: null,
    resultsGzipped: false,
    resultsPlain: true,
    ...over,
  };
}

interface Line {
  id: string;
  severity?: string;
  message?: string;
  path?: string | null;
  object?: string;
  validator?: string;
  standard?: string;
}

/** A line of validation.jsonl, as `dandi validate` writes it. */
function line({
  id,
  severity = "ERROR",
  message = "Wrong.",
  path = "a.nwb",
  object,
  validator = "dandi",
}: Line): string {
  return JSON.stringify({
    id,
    severity,
    message,
    path: path === null ? null : `/work/sourcedata/${ID}/${path}`,
    origin: { validator, standard: "" },
    within_asset_paths: object ? { [path ?? ""]: object } : null,
  });
}

const streamed = (path: string): string =>
  line({ id: "DANDI.FILE_CONTENT_STREAMED", severity: "INFO", path, message: `It streams it from ${BLOB}` });

function loaded(...lines: string[]): ResultsState {
  return { kind: "loaded", results: readResults(lines.join("\n"), ID) };
}

function context(results: ResultsState, over: Partial<DandisetContext> = {}): DandisetContext {
  return { tag: TAG, dandisetId: ID, capsule: capsule(), line: null, results, pinnedIssue: null, ...over };
}

/** The page as a URL sets it up, with `name` picked. */
const picking = (name: string, over: Partial<DandisetPageState> = {}): DandisetPageState => ({
  ...DEFAULT_DANDISET_PAGE,
  open: new Set([name]),
  ...over,
});
/** What the page has picked, as its URL would hold it. */
const open = (): string[] => [...view.state.open];

const COUNTS: DandisetIssues = {
  dandisetId: ID,
  createdAt: null,
  issues: [
    {
      issue: "A.first",
      severity: "ERROR",
      validator: "dandi",
      standard: "",
      results: 3,
      files: 2,
      ids: { "A.first": 3 },
    },
    {
      issue: "B.second",
      severity: "WARNING",
      validator: "dandi",
      standard: "",
      results: 1,
      files: 1,
      ids: { "B.second (x)": 1, "B.second (y)": 1 },
    },
  ],
};

const TWO = [line({ id: "A.first" }), line({ id: "B.second", severity: "WARNING", path: "b.nwb" })];

const texts = (root: ParentNode, selector: string): string[] =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent?.trim() ?? "");
const items = (): HTMLButtonElement[] => [...els.dandisetIssues.querySelectorAll<HTMLButtonElement>(".pick-btn")];
const picked = (): string | undefined =>
  els.dandisetIssues.querySelector('[aria-current="true"] .pick-name')?.textContent ?? undefined;
const button = (root: ParentNode, text: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll("button")].find((each) => each.textContent === text);
  if (!found) throw new Error(`No button reads "${text}"`);
  return found;
};

beforeEach(() => {
  narrow = false;
  pin.mockClear();
  retryResults.mockClear();
  onChange.mockClear();
  mount();
});

describe("on a screen too narrow for a pane beside the list", () => {
  beforeEach(() => {
    narrow = true;
    mount();
  });

  it("opens nothing until an item is picked, then opens it under that item, and folds it on a second pick", () => {
    view.show(context(loaded(...TWO)));
    expect(els.dandisetDetail.hidden).toBe(true);
    expect(picked()).toBe(undefined);
    expect(items().map((item) => item.getAttribute("aria-expanded"))).toEqual(["false", "false"]);

    items()[0].click();
    expect(picked()).toBe("A.first");
    expect(els.dandisetDetail.hidden).toBe(false);
    expect(els.dandisetDetail.parentElement).toBe(items()[0].parentElement);
    expect(items().map((item) => item.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
    expect(open()).toEqual(["A.first"]);
    expect(onChange).toHaveBeenLastCalledWith(false);

    items()[0].click();
    expect(els.dandisetDetail.hidden).toBe(true);
    expect(els.dandisetDetail.parentElement).toBe(els.dandisetIssuesCard);
    expect(open()).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("opens the issue the URL picks, and the arrow keys move without opening another", () => {
    view.show(context(loaded(...TWO)), picking("B.second"));
    expect(picked()).toBe("B.second");
    expect(els.dandisetDetail.parentElement).toBe(items()[1].parentElement);
    items()[1].focus();
    items()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(document.activeElement).toBe(items()[0]);
    expect(picked()).toBe("B.second");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the one issue a link asked for open, whatever is picked, and keeps none of it", () => {
    view.show(context(loaded(...TWO), { pinnedIssue: "B.second" }));
    expect(els.pinnedIssue.hidden).toBe(false);
    expect(texts(els.dandisetIssues, ".pick-name")).toEqual(["B.second"]);
    expect(els.dandisetDetail.parentElement).toBe(items()[0].parentElement);
    items()[0].click();
    expect(els.dandisetDetail.hidden).toBe(false);
    expect(open()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    els.unpinIssueLink.dispatchEvent(new MouseEvent("click", { cancelable: true, button: 0 }));
    expect(pin).toHaveBeenCalledWith(null);
  });

  it("moves the pane beside the list once there is room, and back", () => {
    view.show(context(loaded(...TWO)));
    items()[1].click();
    resize(false);
    expect(els.dandisetDetail.parentElement).toBe(els.dandisetIssuesCard);
    expect(picked()).toBe("B.second");
    expect(items()[1].hasAttribute("aria-expanded")).toBe(false);
    resize(false);
    resize(true);
    expect(els.dandisetDetail.parentElement).toBe(items()[1].parentElement);
  });

  it("waits for a Dandiset before it draws anything for a new width", () => {
    resize(false);
    expect(els.dandisetIssues.childElementCount).toBe(0);
  });
});

describe("results still being read, or that could not be", () => {
  it("shows the records' counts until they are, and says what is still to come", () => {
    const loading: ResultsState = { kind: "loading", loaded: 0, total: null };
    view.show(context(loading, { line: COUNTS }));
    expect(els.resultsStatus.textContent).toBe(
      "Reading the full results from GitHub… Until then, the counts the records keep are shown.",
    );
    expect(els.resultsStatus.querySelector(".progress-fill")?.classList.contains("indeterminate")).toBe(true);
    expect(els.dandisetCount.textContent).toBe("2 issues · 4 results");
    expect(els.groupFilesBtn.disabled).toBe(true);
    expect(texts(els.dandisetDetail, "h4")).toEqual(["ID"]);
    expect(els.dandisetDetail.querySelector(".hint")?.textContent).toBe(
      "Its messages and assets are shown once the full results are read.",
    );
    items()[1].click();
    expect(texts(els.dandisetDetail, "h4")).toEqual(["IDs (2)"]);
    expect(texts(els.dandisetDetail, ".detail-stat-label")).toEqual(["result", "IDs"]);

    view.showProgress(context({ kind: "loading", loaded: 512, total: 2048 }, { line: COUNTS }));
    expect(els.resultsStatus.textContent).toContain("GitHub… 512 B of 2.0 KB. Until then");
    expect(els.resultsStatus.querySelector<HTMLElement>(".progress-fill")?.style.width).toBe("25%");
    view.showProgress(context({ kind: "loading", loaded: 512, total: null }, { line: COUNTS }));
    expect(els.resultsStatus.textContent).toContain("512 B.");
    expect(picked()).toBe("B.second");
    // Only the issue a link asked for, of the records' counts.
    view.show(context({ kind: "loading", loaded: 0, total: null }, { line: COUNTS, pinnedIssue: "A.first" }));
    expect(texts(els.dandisetIssues, ".pick-name")).toEqual(["A.first"]);
    expect(els.dandisetCount.textContent).toBe("1 of 2 issues · 3 results");
  });

  it("lists nothing, and counts nothing, while a Dandiset the records counted nothing of is read", () => {
    view.show(context({ kind: "loading", loaded: 0, total: null }));
    expect(els.resultsStatus.textContent).toBe("Reading the full results from GitHub…");
    expect(els.dandisetCount.textContent).toBe("");
    expect(els.dandisetEmpty.hidden).toBe(true);
    expect(els.dandisetDetail.hidden).toBe(true);
  });

  it("draws another Dandiset whole when its progress comes first", () => {
    view.show(context(loaded(...TWO)));
    view.showProgress(context({ kind: "loading", loaded: 0, total: null }, { dandisetId: "999002" }));
    expect(els.dandisetTitle.textContent).toBe("Dandiset 999002");
    expect(els.dandisetIssues.childElementCount).toBe(0);
  });

  it("says why they could not be read, with a way to try again", () => {
    view.show(context({ kind: "error", message: "GitHub answered 500." }));
    expect(els.resultsStatus.querySelector(".hint.err")?.textContent).toBe("GitHub answered 500.");
    expect(els.dandisetEmpty.textContent).toBe("No issues were found.");
    button(els.resultsStatus, "Try again").click();
    expect(retryResults).toHaveBeenCalledTimes(1);
  });

  it("says how many lines of the results were no result", () => {
    view.show(context(loaded(...TWO, "not json", "{}")));
    expect(els.resultsStatus.textContent).toBe("2 lines of validation.jsonl could not be read.");
    view.show(context(loaded(TWO[0], "not json")));
    expect(els.resultsStatus.textContent).toBe("1 line of validation.jsonl could not be read.");
  });
});

describe("the page's state", () => {
  const many = Array.from({ length: 60 }, (_, index) => line({ id: `C.check_${String(index).padStart(2, "0")}` }));
  const assets = Array.from({ length: 12 }, (_, index) => line({ id: "A.first", path: `sub-${index}.nwb` }));

  it("lists a page of a long list, and a page more each time it is asked", () => {
    view.show(context(loaded(...many)));
    expect(items().length).toBe(50);
    expect(els.dandisetMoreBtn.hidden).toBe(false);
    expect(els.dandisetMoreBtn.textContent).toBe("Show 10 more of 60 issues");
    els.dandisetMoreBtn.click();
    expect(items().length).toBe(60);
    expect(els.dandisetMoreBtn.hidden).toBe(true);
    expect(view.state.shown).toBe(100);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("is set up as a URL says, and as it was when the same Dandiset is drawn again", () => {
    const state = picking("a.nwb", {
      grouping: "file",
      shown: 100,
      filter: { ...DEFAULT_DANDISET_PAGE.filter, query: "c" },
    });
    view.show(context(loaded(...many)), state);
    expect(els.groupFilesBtn.getAttribute("aria-pressed")).toBe("true");
    expect(els.resultSearch.value).toBe("c");
    expect(picked()).toBe("a.nwb");
    view.show(context(loaded(...many)));
    expect(view.state).toEqual(state);
    // Another Dandiset starts as every one does.
    view.show(context(loaded(...TWO), { dandisetId: "999002" }));
    expect(view.state).toEqual(DEFAULT_DANDISET_PAGE);
  });

  it("names the results about the Dandiset as a whole with a dot", () => {
    view.show(context(loaded(...TWO, line({ id: "A.first", path: null }))), picking(".", { grouping: "file" }));
    expect(picked()).toBe("The Dandiset as a whole");
    items()[1].click();
    expect(open()).toEqual(["a.nwb"]);
    items()[0].click();
    expect(open()).toEqual(["."]);
  });

  it("keeps what the assets of the issue picked are filtered to, and drops it with the issue", () => {
    view.show(context(loaded(...assets, TWO[1])), picking("A.first", { assets: "sub-1" }));
    const filter = els.dandisetDetail.querySelector<HTMLInputElement>(".asset-filter")!;
    expect(filter.value).toBe("sub-1");
    expect(texts(els.dandisetDetail, ".file-path")).toEqual(["sub-1.nwb", "sub-10.nwb", "sub-11.nwb"]);
    filter.value = "sub-11";
    filter.dispatchEvent(new Event("input"));
    expect(view.state.assets).toBe("sub-11");
    expect(onChange).toHaveBeenLastCalledWith(true);
    // The same issue drawn again keeps it, as when its results are filtered.
    els.resultSearch.value = "nwb";
    els.resultSearch.dispatchEvent(new Event("input"));
    expect(els.dandisetDetail.querySelector<HTMLInputElement>(".asset-filter")?.value).toBe("sub-11");
    items()[1].click();
    expect(view.state.assets).toBe("");
    items()[0].click();
    expect(els.dandisetDetail.querySelector<HTMLInputElement>(".asset-filter")?.value).toBe("");
  });

  it("leaves an issue in too few assets to filter as it is, whatever a link says of them", () => {
    view.show(context(loaded(...TWO)), picking("A.first", { assets: "no such asset" }));
    expect(els.dandisetDetail.querySelector(".asset-filter")).toBe(null);
    expect(texts(els.dandisetDetail, ".file-path")).toEqual(["a.nwb"]);
  });
});

describe("what an item holds", () => {
  it("folds a long message to its first line, and cuts many messages short", () => {
    const traceback = "Traceback (most recent call last):\n  File x\nValueError: no";
    const messages = [traceback, "y".repeat(300), ...Array.from({ length: 5 }, (_, index) => `Message ${index}`)];
    view.show(context(loaded(...messages.map((message) => line({ id: "A.first", message })))));
    expect(texts(els.dandisetDetail, "h4")).toEqual(["Messages (7)", "Assets (1)"]);
    const list = els.dandisetDetail.querySelector(".message-list")!;
    expect(list.querySelectorAll(".message").length).toBe(5);
    button(list, "Show all 7 messages").click();
    expect(list.querySelectorAll(".message").length).toBe(7);
    const folded = [...list.querySelectorAll("details.message.long")];
    expect(folded.length).toBe(2);
    expect(texts(list, "details.message.long summary .message-text")).toContain("Traceback (most recent call last):");
    expect(texts(list, ".message-full")).toContain(traceback);
  });

  it("folds a message that starts with blank lines to its first words", () => {
    view.show(context(loaded(line({ id: "A.first", message: "\n \n" }))));
    expect(els.dandisetDetail.querySelector("details.message.long .message-text")?.textContent).toBe("\n \n");
  });

  it("names the objects of an asset and opens it in Neurosift only where the results say how", () => {
    view.show(
      context(
        loaded(
          streamed("a.nwb"),
          streamed("notes.md"),
          line({ id: "A.first", path: "a.nwb", object: "units/x" }),
          line({ id: "A.first", path: "a.nwb", object: "units/x" }),
          line({ id: "A.first", path: "notes.md" }),
          line({ id: "A.first", path: null }),
        ),
      ),
    );
    expect(texts(els.dandisetDetail, ".asset-table th")).toEqual(["Asset", "Objects", "Neurosift"]);
    const rows = [...els.dandisetDetail.querySelectorAll(".asset-table tbody tr")];
    expect(rows.map((row) => row.querySelector(".file-path")?.textContent)).toEqual(["a.nwb", "notes.md"]);
    expect(rows[0].querySelector(".asset-object")?.textContent).toBe("units/x");
    expect(rows[0].querySelector(".asset-rest")).toBe(null);
    expect(rows[0].querySelector("a")?.href).toContain("dandisetVersion=0.240101.0000");
    expect(rows[1].querySelector(".asset-objects")).toBe(null);
    expect(rows[1].querySelector("a")).toBe(null);
    expect(els.dandisetDetail.querySelector(".asset-filter")).toBe(null);
    expect(els.dandisetDetail.querySelector(".meter-figure")?.textContent).toBe("2 of 2 assets");
  });

  it("lists an asset's many results in part, and those about the Dandiset as a whole", () => {
    const lines = Array.from({ length: 60 }, (_, index) =>
      line({ id: `C.check_${index}`, severity: "WARNING", message: `Line one\nLine ${index}` }),
    );
    view.show(context(loaded(...lines, line({ id: "A.first", path: null })), { capsule: null }));
    els.groupFilesBtn.click();
    expect(texts(els.dandisetIssues, ".pick-name")).toEqual(["The Dandiset as a whole", "a.nwb"]);
    expect(els.dandisetDetail.querySelector(".detail-name")?.textContent).toBe("The Dandiset as a whole");
    expect(els.dandisetDetail.querySelector(".file-links")).toBe(null);

    items()[1].click();
    const list = els.dandisetDetail.querySelector(".result-list")!;
    expect(list.querySelectorAll(".result").length).toBe(50);
    expect(list.querySelectorAll("details.message.plain.long").length).toBe(50);
    expect(list.querySelector(".message-count")).toBe(null);
    button(list, "Show all 60 results").click();
    expect(list.querySelectorAll(".result").length).toBe(60);
    // With no capsule, an issue's assets are counted out of those it is in.
    els.groupIssuesBtn.click();
    expect(els.dandisetDetail.querySelector(".meter-figure")?.textContent).toBe("0 of 0 assets");
    items()[1].click();
    expect(els.dandisetDetail.querySelector(".meter-figure")?.textContent).toBe("1 of 1 asset");
  });
});

describe("the capsule's bar", () => {
  const stats = (): string[] => texts(els.dandisetStats, "li");

  it("says only what the records do of a capsule", () => {
    const bare = capsule({
      createdAt: null,
      wallClockSeconds: null,
      peakRssBytes: null,
      severities: { error: 1, warning: 2, hint: 0, info: 0 },
      filesStreamed: null,
      filesWithIssues: null,
      assets: 1,
    });
    view.show(context(loaded(...TWO), { capsule: bare }));
    expect(texts(els.dandisetMeta, "li")).toEqual(["Version 0.240101.0000"]);
    expect(stats()).toEqual(["1error", "2warnings", "0hints", "1asset"]);

    view.show(context(loaded(...TWO), { capsule: capsule({ assets: null, filesStreamed: 0 }) }));
    expect(stats()).toEqual(["1error", "1warning", "1hint"]);
    view.show(context(loaded(...TWO), { capsule: capsule({ filesWithIssues: null }) }));
    expect(stats()[3]).toBe("0 of 3assets with issues");
    view.show(context(loaded(...TWO), { capsule: capsule({ createdAt: "not a date" }) }));
    expect(texts(els.dandisetMeta, "li")).toEqual(["Version 0.240101.0000", "Ran 1 min 1 s", "Peak memory 2.0 KB"]);
  });

  it("says why a capsule that is not successful has no results, with whatever the records say of its end", () => {
    const stalled = capsule({ status: "stalled", exitCode: null, wallClockSeconds: null, severities: null });
    view.show(context({ kind: "none" }, { capsule: stalled }));
    expect(els.dandisetNote.textContent).toBe(
      "The capsule was submitted, but nothing has been logged since. This capsule is stalled, so it has no results.",
    );
    expect(els.dandisetIssuesCard.hidden).toBe(true);
    expect(texts(els.dandisetMeta, "li")).toContain("Capsule formed Jan 2, 2000");
    expect([...els.dandisetLinks.querySelectorAll("a")].length).toBe(3);
  });

  it("links the results as GitHub holds them, gzipped where they are too large to hold plain", () => {
    const resultsLink = (): HTMLAnchorElement | undefined => [...els.dandisetLinks.querySelectorAll("a")][3];
    view.show(context(loaded(...TWO), { capsule: capsule({ resultsGzipped: true }) }));
    expect(resultsLink()?.getAttribute("aria-label")).toBe("validation.jsonl");
    expect(resultsLink()?.href).toBe(
      `https://github.com/dandi-validations/${ID}/blob/${TAG}/derivatives/validation.jsonl`,
    );
    view.show(context(loaded(...TWO), { capsule: capsule({ resultsGzipped: true, resultsPlain: false }) }));
    expect(resultsLink()?.getAttribute("aria-label")).toBe("validation.jsonl.gz");
    expect(resultsLink()?.href).toBe(
      `https://github.com/dandi-validations/${ID}/blob/${TAG}/derivatives/validation.jsonl.gz`,
    );
  });
});
