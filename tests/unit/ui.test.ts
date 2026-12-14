// @vitest-environment jsdom
// The dashboard's DOM pieces against hand-built elements, for the states the boot tests do not
// reach: empty and tiny marks, a tag that is not in the summary, and a tag whose issues were
// counted before the records kept each Dandiset's.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCapsules } from "../../src/lib/capsules";
import { readCommonIssues } from "../../src/lib/issues";
import { MOCK_TAG, mockFiles } from "../../src/lib/mockData";
import { recordsFileUrl } from "../../src/lib/sources";
import { readSummary } from "../../src/lib/summary";
import { buildMatrix } from "../../src/lib/matrix";
import { renderCommonIssues } from "../../src/ui/commonIssues";
import {
  SORT_COLUMNS,
  dandisetRows,
  headerSorts,
  reverseSort,
  sortRows,
  toggleSort,
  type Sort,
  type SortKey,
} from "../../src/ui/dandisets";
import { el, followInPlace } from "../../src/ui/dom";
import { fitTallBarLabels, meter, segmentedBar, tallBar } from "../../src/ui/marks";
import { renderMatrix } from "../../src/ui/matrix";
import { severityLegend, statusLegend } from "../../src/ui/palette";
import { breakableTag, renderKpis, renderTagDetails, renderTagsTable } from "../../src/ui/overview";
import { createTooltip } from "../../src/ui/tooltip";
import { REAL_TAG, fixture } from "./helpers/fixtures";

const parts = [
  { cls: "sev-error", label: "Error", value: 3 },
  { cls: "sev-warning", label: "Warning", value: 1 },
  { cls: "sev-hint", label: "Hint", value: 0 },
];

beforeEach(() => {
  document.body.replaceChildren();
});

describe("marks", () => {
  it("draws a segmented bar's parts but those at zero, and names them all", () => {
    const bar = segmentedBar(parts, null, "Issues of 000008");
    expect(bar.querySelectorAll(".segment").length).toBe(2);
    expect(bar.getAttribute("aria-label")).toBe("Issues of 000008: 3 error (75.0%), 1 warning (25.0%)");
    const none = segmentedBar([{ ...parts[0], value: 0 }], null, "Nothing");
    expect(none.classList.contains("empty")).toBe(true);
    expect(none.getAttribute("aria-label")).toBe("Nothing: none");
  });

  it("keeps a sliver of a meter visible, and caps it at its whole", () => {
    expect(meter(1, 1000, "0.1%", "x").querySelector(".meter-fill")?.classList.contains("sliver")).toBe(true);
    expect(meter(5, 2, "x", "x").querySelector<HTMLElement>(".meter-fill")?.style.width).toBe("100%");
    expect(meter(1, 0, "x", "x").querySelector<HTMLElement>(".meter-fill")?.style.width).toBe("0%");
  });

  it("prints a tall bar's amounts, hiding those that do not fit their block", () => {
    const tooltip = createTooltip(el("div"));
    const bar = tallBar(parts, tooltip, "Issue results");
    expect([...bar.querySelectorAll(".tallbar-label")].map((label) => label.textContent)).toEqual(["3", "1"]);
    const [wide, narrow] = [...bar.querySelectorAll<HTMLElement>(".tallbar-block")];
    Object.defineProperty(wide, "clientWidth", { value: 200 });
    Object.defineProperty(narrow, "clientWidth", { value: 4 });
    fitTallBarLabels(bar);
    expect(wide.querySelector<HTMLElement>(".tallbar-label")?.hidden).toBe(false);
    expect(narrow.querySelector<HTMLElement>(".tallbar-label")?.hidden).toBe(true);
    expect(tallBar([], null, "None").getAttribute("aria-label")).toBe("None: none");
  });

  it("shows a tall bar's figures in the tooltip, kept inside the window", () => {
    const tip = el("div");
    document.body.append(tip);
    const bar = tallBar(parts, createTooltip(tip as HTMLDivElement), "Issue results");
    const block = bar.querySelector<HTMLElement>(".tallbar-block")!;
    block.dispatchEvent(new MouseEvent("pointerenter", { clientX: 10, clientY: window.innerHeight - 1 }));
    expect(tip.textContent).toContain("Error · 75.0%");
    window.dispatchEvent(new Event("scroll"));
    expect(tip.hidden).toBe(true);
  });
});

describe("links followed in place", () => {
  it("open the view on a plain click only", () => {
    const open = vi.fn();
    const link = followInPlace(el("a"), open);
    link.dispatchEvent(new MouseEvent("click", { cancelable: true, button: 1 }));
    expect(open).not.toHaveBeenCalled();
    link.dispatchEvent(new MouseEvent("click", { cancelable: true, button: 0 }));
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("the tag bar and tiles", () => {
  it("spells out a tag's versions over the tag, and only the tag for one that spells none", () => {
    const versions = el("ul");
    const link = el("a");
    renderTagDetails(versions, link, REAL_TAG);
    expect(versions.children.length).toBe(7);
    expect(versions.hidden).toBe(false);
    expect(link.href).toContain(`/tree/${REAL_TAG}`);
    expect(link.textContent).toBe(REAL_TAG);
    expect(link.querySelector("svg.link-icon")).not.toBe(null);
    // Each version's own text links its tool's repository, but for a tool the dashboard does not know.
    renderTagDetails(versions, link, "d0.82.0x1.0");
    const [known, unknown] = [...versions.children];
    expect(known.querySelector<HTMLAnchorElement>("a.version-link")?.href).toBe("https://github.com/dandi/dandi-cli");
    expect(known.querySelector("a")?.textContent).toBe("dandi0.82.0");
    expect(unknown.querySelector("a")).toBe(null);
    expect(unknown.textContent).toBe("x1.0");
    renderTagDetails(versions, link, "legacy");
    expect(versions.children.length).toBe(0);
    expect(versions.hidden).toBe(true);
    expect(link.textContent).toBe("legacy");
  });

  it("counts only the capsules for a tag that is not in the summary", () => {
    const tiles = el("div");
    renderKpis(tiles, null, {
      tag: "legacy",
      capsules: readCapsules(fixture("capsules.tsv")),
      commonIssues: null,
      state: null,
    });
    expect(tiles.textContent).toBe("Dandisets scanned3");
  });

  it("gives each tag's newest capsule in the clock's zone, or what the records say when it cannot be read", () => {
    const [row] = readSummary(fixture("summary.tsv"));
    const summary = [row, { ...row, tag: "soon", lastCapsule: "soon" }, { ...row, tag: "never", lastCapsule: null }];
    const table = el("table");
    const links = { href: (tag: string) => `?tag=${tag}`, select: () => {} };
    renderTagsTable(table, summary, row.tag, links, createTooltip(el("div")), { locale: "en-US", timeZone: "UTC" });
    const cells = [...table.querySelectorAll("tbody .time-cell")];
    expect(cells[0].querySelector(".cell-sub")?.textContent).toMatch(/^\d{1,2}:\d\d\s(AM|PM)\sUTC$/);
    expect(cells.slice(1).map((cell) => [cell.textContent, cell.classList.contains("none")])).toEqual([
      ["soon", true],
      ["–", true],
    ]);
  });

  it("gives each severity dandi validate reports a column of its own, CRITICAL never being one", () => {
    const [row] = readSummary(fixture("summary.tsv"));
    const table = el("table");
    const links = { href: (tag: string) => `?tag=${tag}`, select: () => {} };
    renderTagsTable(table, [row], row.tag, links, createTooltip(el("div")));
    const headers = [...table.querySelectorAll("thead th")].map((cell) => cell.textContent);
    expect(headers).toEqual([
      "Capsule tag",
      "Dandisets",
      "Status",
      "With errors",
      "Error",
      "Warning",
      "Hint",
      "Info",
      "Assets with issues",
      "Newest",
    ]);
    expect(table.querySelector("tbody tr")?.children.length).toBe(headers.length);
  });

  it("lets a tag wrap before each tool it names", () => {
    const pieces = breakableTag(REAL_TAG);
    expect(pieces.filter((piece) => typeof piece === "string").join("")).toBe(REAL_TAG);
    expect(pieces.filter((piece) => typeof piece !== "string").length).toBe(6);
  });
});

describe("issues counted before the records kept each Dandiset's", () => {
  it("name the Dandisets with the most results, out of those the share implies", () => {
    const els = { list: el("ol"), empty: el("p"), more: el("button"), count: el("span") };
    const issues = readCommonIssues(fixture("common_issues.tsv"));
    const links = { href: (id: string) => `?dandiset=${id}`, open: vi.fn() };
    const tags = { has: () => false, toggle: vi.fn() };
    renderCommonIssues(els, issues, issues.length, null, 2, links, tags);
    expect(els.list.children.length).toBe(2);
    expect(els.more.hidden).toBe(false);
    expect(els.more.textContent).toBe("Show all 5 issues");
    expect(els.list.querySelector(".meter-figure")?.textContent).toBe("11 of 14");
    const row = els.list.querySelector("li")!;
    const details = row.querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect([...row.querySelectorAll(".dandiset-link")].map((link) => link.textContent)).toEqual(issue0Examples(issues));
    renderCommonIssues(els, [], 0, null, 2, links, tags);
    expect(els.empty.textContent).toBe("No issues were found in the results of this capsule tag.");
    renderCommonIssues(els, [{ ...issues[0], shareOfDandisets: 0 }], 1, null, 2, links, tags);
    expect(els.list.querySelector(".meter-figure")?.textContent).toBe("11 of 11");
  });

  it("carry tags under each header, pressed while their terms are in the search", () => {
    const els = { list: el("ol"), empty: el("p"), more: el("button"), count: el("span") };
    const issues = readCommonIssues(fixture("common_issues.tsv"));
    const links = { href: (id: string) => `?dandiset=${id}`, open: vi.fn() };
    const tags = { has: (key: string, value: string) => key === "validator" && value === "pynwb", toggle: vi.fn() };
    renderCommonIssues(els, issues, issues.length, null, 5, links, tags);
    const rows = [...els.list.querySelectorAll("li")];
    const read = (row: Element): string[] =>
      [...row.querySelectorAll(".issue-tag")].map(
        (tag) => `${tag.textContent}${tag.getAttribute("aria-pressed") === "true" ? "*" : ""}`,
      );
    expect(read(rows[0])).toEqual(["severityerror", "validatornwbinspector"]);
    expect(read(rows[1])).toEqual(["severityerror", "validatorpynwb*", "standardNWB"]);
    expect(rows[1].querySelector(".issue-tags-counts")?.textContent).toBe("1,540 results in 600 assets");
    const pressed = rows[1].querySelector<HTMLButtonElement>(".issue-tag[aria-pressed='true']")!;
    expect(pressed.title).toBe("Take validator:pynwb out of the search");
    expect(rows[0].querySelector<HTMLButtonElement>(".issue-tag")?.title).toBe("Search for severity:error");
    pressed.click();
    expect(tags.toggle).toHaveBeenCalledWith("validator", "pynwb");
    // The tags stay out of the header that opens the issue, and the body opens under them.
    const summary = rows[1].querySelector("summary")!;
    expect(summary.querySelector("button")).toBe(null);
    const body = rows[1].querySelector<HTMLElement>(".issue-body")!;
    expect(summary.getAttribute("aria-controls")).toBe(body.id);
    expect(body.hidden).toBe(true);
    const details = rows[1].querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(body.hidden).toBe(false);
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    expect(body.hidden).toBe(true);
  });

  it("leave the grid empty, saying why", () => {
    const table = el("table");
    const empty = el("p");
    const count = el("span");
    const links = { href: (id: string) => `?dandiset=${id}`, open: vi.fn() };
    renderMatrix(table, empty, count, buildMatrix([], [], []), 0, links, createTooltip(el("div")));
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("No Dandiset's results have been read for this capsule tag.");
    expect(count.textContent).toBe("");
  });
});

function issue0Examples(issues: ReturnType<typeof readCommonIssues>): string[] {
  return issues[0].exampleDandisets;
}

describe("sorting the Dandisets", () => {
  it("puts what a column lacks last, whichever the direction", () => {
    const rows = dandisetRows(readCapsules(fixture("capsules.tsv")), null);
    const ascending = sortRows(rows, [{ key: "files", descending: false }]).map((row) => row.capsule.dandisetId);
    const descending = sortRows(rows, [{ key: "files", descending: true }]).map((row) => row.capsule.dandisetId);
    expect(ascending.at(-1)).toBe("000016");
    expect(descending.at(-1)).toBe("000016");
    expect(sortRows(rows, [{ key: "distinct", descending: true }]).map((row) => row.capsule.dandisetId)).toEqual([
      "000004",
      "000008",
      "000016",
    ]);
  });
});

describe("sorting the Dandisets by several columns", () => {
  const column = (key: SortKey) => SORT_COLUMNS.find((each) => each.key === key)!;
  const ID: Sort = { key: "dandiset", descending: false };

  it("breaks the ties of each column by the next, and by ID after the last", () => {
    const files = mockFiles();
    const rows = dandisetRows(readCapsules(files.get(recordsFileUrl(MOCK_TAG, "capsules.tsv")) ?? ""), null);
    const ids = (sorts: Sort[]) => sortRows(rows, sorts).map((row) => row.capsule.dandisetId);
    expect(ids([{ key: "status", descending: false }])).toEqual([
      "999001",
      "999002",
      "999003",
      "999004",
      "999006",
      "999005",
    ]);
    expect(
      ids([
        { key: "status", descending: false },
        { key: "assets", descending: true },
      ]),
    ).toEqual(["999004", "999001", "999002", "999003", "999006", "999005"]);
    expect(
      ids([
        { key: "status", descending: true },
        { key: "assets", descending: false },
      ]),
    ).toEqual(["999005", "999006", "999003", "999002", "999001", "999004"]);
    expect(ids([])).toEqual(ids([ID]));
  });

  const ISSUES: Sort = { key: "issues", descending: true };
  const STATUS: Sort = { key: "status", descending: false };

  it.each<[string, Sort[], SortKey, Sort[]]>([
    ["orders by a new column alone", [ID, ISSUES], "assets", [{ key: "assets", descending: true }]],
    ["turns a column it has around", [ID], "dandiset", [{ key: "dandiset", descending: true }]],
    ["turns a later column around in its place", [ID, ISSUES], "issues", [ID, { key: "issues", descending: false }]],
    ["orders by a column with nothing sorted", [], "memory", [{ key: "memory", descending: true }]],
  ])("a header's click %s", (_, sorts, key, expected) => {
    expect(headerSorts(sorts, column(key))).toEqual(expected);
  });

  it.each<[string, Sort[], SortKey, Sort[]]>([
    ["adds a column after the others, in its first direction", [ID], "issues", [ID, ISSUES]],
    ["adds a column to nothing sorted", [], "status", [STATUS]],
    ["drops a sorted column, the rest keeping their places", [ID, ISSUES, STATUS], "issues", [ID, STATUS]],
    ["drops the last sorted column", [ISSUES], "issues", []],
  ])("the sort menu's click %s", (_, sorts, key, expected) => {
    expect(toggleSort(sorts, column(key))).toEqual(expected);
  });

  it("turns one column around in its place, and nothing else", () => {
    expect(reverseSort([ID, ISSUES, STATUS], "issues")).toEqual([ID, { key: "issues", descending: false }, STATUS]);
    expect(reverseSort([ID], "status")).toEqual([ID]);
  });
});

describe("legends", () => {
  it("name only the severities and statuses that occur", () => {
    const none = { error: 0, warning: 0, hint: 0, info: 0 };
    expect(
      severityLegend([
        { ...none, error: 3, info: 9 },
        { ...none, warning: 1 },
      ]).map((item) => item.label),
    ).toEqual(["Error", "Warning"]);
    expect(severityLegend([]).length).toBe(0);
    const statuses = { successful: 14, pending: 0, stalled: 0, failed: 1, unknown: 0 };
    expect(statusLegend([statuses]).map((item) => item.label)).toEqual(["Successful", "Failed"]);
  });
});
