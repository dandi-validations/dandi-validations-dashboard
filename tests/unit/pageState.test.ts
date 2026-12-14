import { describe, expect, it } from "vitest";
import { DEFAULT_GRID_SETTINGS, DEFAULT_SORT, TILE_SIZE, type GridSettings } from "../../src/lib/dandisetGrid";
import { defaultFilter } from "../../src/lib/filters";
import { CELL_SIZE, TIME_STEP } from "../../src/lib/jobGrid";
import {
  DEFAULT_DANDISET_PAGE,
  DEFAULT_GRID_TAB,
  DEFAULT_ISSUES_TAB,
  PAGE_PARAMS,
  readDandisetPage,
  readDandisetsTab,
  readGridTab,
  readIssueFilter,
  readIssuesTab,
  readStatusTab,
  writeDandisetPage,
  writeDandisetsTab,
  writeGridTab,
  writeIssueFilter,
  writeIssuesTab,
  writeStatusTab,
  type DandisetPageState,
  type DandisetsTabState,
  type IssuesTabState,
  type StatusTabState,
} from "../../src/lib/pageState";
import { RESULTS_PAGE } from "../../src/lib/results";

const params = (search = ""): URLSearchParams => new URLSearchParams(search);

/** What a writer puts in a query string, as `?a=b&...` with the values unencoded, for reading at a glance. */
function written(write: (params: URLSearchParams) => void): string {
  const out = params();
  write(out);
  return [...out].map(([name, value]) => `${name}=${value}`).join("&");
}

const KEPT: GridSettings = { layout: "table", tileSize: 40, coloring: "share" };

describe("the issue filters", () => {
  it("leaves the defaults out, and reads them back", () => {
    expect(written((out) => writeIssueFilter(out, defaultFilter()))).toBe("");
    expect(readIssueFilter(params())).toEqual(defaultFilter());
  });

  it("round-trips a search, the severities shown and the validators shown", () => {
    const filter = {
      query: "validator:pynwb dandisets:>10",
      severities: new Set(["ERROR", "HINT"] as const),
      validators: new Set(["nwbinspector", "pynwb"]),
    };
    expect(written((out) => writeIssueFilter(out, filter))).toBe(
      "q=validator:pynwb dandisets:>10&severity=error,hint&validator=nwbinspector,pynwb",
    );
    const out = params();
    writeIssueFilter(out, filter);
    expect(readIssueFilter(out)).toEqual(filter);
  });

  it("writes no severity as none, and reads a list it cannot use as every severity", () => {
    const none = { ...defaultFilter(), severities: new Set<never>() };
    expect(written((out) => writeIssueFilter(out, none))).toBe("severity=none");
    expect(readIssueFilter(params("severity=none")).severities).toEqual(new Set());
    expect(readIssueFilter(params("severity=critical,info")).severities).toEqual(defaultFilter().severities);
    expect(readIssueFilter(params("severity=WARNING,+bogus")).severities).toEqual(new Set(["WARNING"]));
  });

  it("writes no validator as none, and reads one alone as a link before the toggles named it", () => {
    expect(written((out) => writeIssueFilter(out, { ...defaultFilter(), validators: new Set() }))).toBe(
      "validator=none",
    );
    expect(readIssueFilter(params("validator=None")).validators).toEqual(new Set());
    expect(readIssueFilter(params("validator=pynwb")).validators).toEqual(new Set(["pynwb"]));
  });

  it("trims a search and the validators, and leaves a blank one out", () => {
    expect(readIssueFilter(params("q=+allen+&validator=%20,+"))).toEqual({ ...defaultFilter(), query: "allen" });
    expect(readIssueFilter(params("validator=+pynwb+,,dandi")).validators).toEqual(new Set(["pynwb", "dandi"]));
    expect(written((out) => writeIssueFilter(out, { ...defaultFilter(), query: "  " }))).toBe("");
  });
});

describe("the Common Issues tab", () => {
  it("leaves the default out", () => {
    expect(written((out) => writeIssuesTab(out, DEFAULT_ISSUES_TAB))).toBe("");
    expect(readIssuesTab(params())).toEqual(DEFAULT_ISSUES_TAB);
  });

  it.each<[Partial<IssuesTabState>, string]>([
    [{ order: "results" }, "sort=-results"],
    [{ order: "severity", ascending: true }, "sort=severity"],
    [{ ascending: true }, "sort=dandisets"],
    [{ all: true }, "shown=all"],
    [{ open: new Set(["NWBI.check_subject_age", "a, b"]) }, "open=NWBI.check_subject_age&open=a, b"],
  ])("round-trips %o as %s", (change, query) => {
    const state = { ...DEFAULT_ISSUES_TAB, ...change };
    expect(written((out) => writeIssuesTab(out, state))).toBe(query);
    const out = params();
    writeIssuesTab(out, state);
    expect(readIssuesTab(out)).toEqual(state);
  });

  it("reads what it cannot use as the default", () => {
    expect(readIssuesTab(params("sort=-bogus&shown=12&open="))).toEqual(DEFAULT_ISSUES_TAB);
  });
});

describe("the Issue Grid tab", () => {
  it("writes an order but the default one, and reads one it cannot use as the default", () => {
    expect(written((out) => writeGridTab(out, DEFAULT_GRID_TAB))).toBe("");
    expect(written((out) => writeGridTab(out, { order: "results" }))).toBe("sort=results");
    expect(readGridTab(params("sort=results"))).toEqual({ order: "results" });
    expect(readGridTab(params("sort=-issues"))).toEqual(DEFAULT_GRID_TAB);
  });
});

describe("the Dandisets tab", () => {
  const DEFAULT: DandisetsTabState = { ...DEFAULT_GRID_SETTINGS, sort: DEFAULT_SORT, query: "" };

  it("leaves the defaults out, and takes what the browser kept for those a URL leaves out", () => {
    expect(written((out) => writeDandisetsTab(out, DEFAULT))).toBe("");
    expect(readDandisetsTab(params(), DEFAULT_GRID_SETTINGS)).toEqual(DEFAULT);
    expect(readDandisetsTab(params(), KEPT)).toEqual({ ...DEFAULT, ...KEPT });
  });

  it("round-trips every setting, over what the browser kept", () => {
    const state: DandisetsTabState = {
      layout: "grid",
      tileSize: 48,
      coloring: "status",
      sort: { key: "assets", descending: true },
      query: "0000",
    };
    expect(written((out) => writeDandisetsTab(out, state))).toBe(
      "layout=grid&tile=48&color=status&sort=-assets&find=0000",
    );
    const out = params();
    writeDandisetsTab(out, state);
    expect(readDandisetsTab(out, KEPT)).toEqual(state);
  });

  it("writes what the browser kept as any other setting, so that a link shows it", () => {
    expect(written((out) => writeDandisetsTab(out, { ...DEFAULT, ...KEPT }))).toBe("layout=table&tile=40&color=share");
  });

  it("takes a tile size onto the slider's steps, and what it cannot read from what the browser kept", () => {
    expect(readDandisetsTab(params("tile=49"), KEPT).tileSize).toBe(48);
    expect(readDandisetsTab(params("tile=1000"), KEPT).tileSize).toBe(TILE_SIZE.max);
    expect(readDandisetsTab(params("tile=big&layout=tiles&color=red"), KEPT)).toEqual({ ...DEFAULT, ...KEPT });
    expect(readDandisetsTab(params("tile="), KEPT).tileSize).toBe(KEPT.tileSize);
  });

  it("reads the first key of a sort it can use, ascending without a minus", () => {
    expect(readDandisetsTab(params("sort=status"), KEPT).sort).toEqual({ key: "status", descending: false });
    expect(readDandisetsTab(params("sort=-bogus,-memory,status"), KEPT).sort).toEqual({
      key: "memory",
      descending: true,
    });
    expect(readDandisetsTab(params("sort=-"), KEPT).sort).toEqual(DEFAULT_SORT);
    expect(written((out) => writeDandisetsTab(out, { ...DEFAULT, sort: { key: "dandiset", descending: true } }))).toBe(
      "sort=-dandiset",
    );
  });
});

describe("a Dandiset", () => {
  it("leaves the defaults out", () => {
    expect(written((out) => writeDandisetPage(out, DEFAULT_DANDISET_PAGE))).toBe("");
    expect(readDandisetPage(params())).toEqual(DEFAULT_DANDISET_PAGE);
  });

  it("round-trips its grouping, filters, rows shown, item picked and what its assets are filtered to", () => {
    const state: DandisetPageState = {
      grouping: "file",
      filter: {
        query: "electrodes",
        severities: new Set(["WARNING"] as const),
        validators: new Set(["nwbinspector"]),
      },
      shown: RESULTS_PAGE * 3,
      open: new Set(["sub-01/sub-01_ses-01_ecephys.nwb", "."]),
      assets: "ses-02",
    };
    expect(written((out) => writeDandisetPage(out, state))).toBe(
      "group=file&q=electrodes&severity=warning&validator=nwbinspector&shown=150&open=sub-01/sub-01_ses-01_ecephys.nwb&open=.&find=ses-02",
    );
    const out = params();
    writeDandisetPage(out, state);
    expect(readDandisetPage(out)).toEqual(state);
  });

  it.each([
    ["shown=120", 150],
    ["shown=50", RESULTS_PAGE],
    ["shown=0", RESULTS_PAGE],
    ["shown=-100", RESULTS_PAGE],
    ["shown=many", RESULTS_PAGE],
    ["shown=1e400", RESULTS_PAGE],
  ])("shows whole pages of rows, at least one, for %s", (query, shown) => {
    expect(readDandisetPage(params(query)).shown).toBe(shown);
  });

  it("reads a grouping it cannot use as by issue", () => {
    expect(readDandisetPage(params("group=asset")).grouping).toBe("issue");
  });
});

describe("the Status tab", () => {
  const DEFAULT: StatusTabState = {
    range: "all",
    query: "",
    states: new Set(["running", "queued", "succeeded", "failed", "cancelled"]),
    cellSize: CELL_SIZE.initial,
    shown: TIME_STEP,
  };

  it("leaves the defaults out, and takes the cell size the browser kept for a URL that leaves it out", () => {
    expect(written((out) => writeStatusTab(out, DEFAULT))).toBe("");
    expect(readStatusTab(params(), CELL_SIZE.initial)).toEqual(DEFAULT);
    expect(readStatusTab(params(), 10).cellSize).toBe(10);
  });

  it("round-trips every setting", () => {
    const state: StatusTabState = {
      range: "week",
      query: "000008",
      states: new Set(["failed", "running"]),
      cellSize: 12,
      shown: TIME_STEP * 2,
    };
    expect(written((out) => writeStatusTab(out, state))).toBe(
      "range=week&find=000008&state=running,failed&cell=12&shown=60",
    );
    const out = params();
    writeStatusTab(out, state);
    expect(readStatusTab(out, 10)).toEqual(state);
  });

  it("reads what it cannot use as the default, and a cell size onto the slider's range", () => {
    expect(readStatusTab(params("range=month&state=lost&cell=x&shown=no"), 10)).toEqual({ ...DEFAULT, cellSize: 10 });
    expect(readStatusTab(params("cell=99"), 10).cellSize).toBe(CELL_SIZE.max);
    expect(readStatusTab(params("state=none"), 10).states).toEqual(new Set());
  });
});

describe("the parameters", () => {
  it("are only ever those the pages own", () => {
    const names = new Set<string>();
    const collect = (write: (out: URLSearchParams) => void): void => {
      const out = params();
      write(out);
      for (const name of out.keys()) names.add(name);
    };
    const filter = { query: "x", severities: new Set<never>(), validators: new Set(["pynwb"]) };
    collect((out) => writeIssueFilter(out, filter));
    collect((out) => writeIssuesTab(out, { order: "files", ascending: true, all: true, open: new Set(["x"]) }));
    collect((out) => writeGridTab(out, { order: "issues" }));
    collect((out) =>
      writeDandisetsTab(out, { ...KEPT, tileSize: 8, sort: { key: "memory", descending: true }, query: "x" }),
    );
    collect((out) =>
      writeDandisetPage(out, { grouping: "file", filter, shown: 100, open: new Set(["x"]), assets: "x" }),
    );
    collect((out) => writeStatusTab(out, { range: "day", query: "x", states: new Set(), cellSize: 3, shown: 90 }));
    expect([...names].sort()).toEqual([...PAGE_PARAMS].sort());
  });
});
