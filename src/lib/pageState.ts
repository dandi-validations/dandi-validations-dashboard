// Each page's own state in its query string, after where the page is (see route.ts): how its controls
// are set, which of its rows are open and how much of a long list it shows, so that a link to the page
// shows it as it was left. A parameter is written only where it differs from its default, so that a
// link holds no more than it has to, and one that cannot be read is left at its default, or for the
// settings a browser keeps (the Dandisets' layout and grid, the jobs' cell size), at the one it keeps.
// Pages share parameter names, as a URL only ever holds those of the page it is of.
import {
  COLORINGS,
  DEFAULT_GRID_SETTINGS,
  DEFAULT_SORT,
  LAYOUTS,
  SORT_KEYS,
  clampTileSize,
  type GridSettings,
  type Sort,
} from "./dandisetGrid";
import { defaultFilter, type IssueFilter } from "./filters";
import { ISSUE_ORDERS, type IssueOrder } from "./issues";
import { CELL_SIZE, JOBS_RANGES, TIME_STEP, clampCellSize, type JobsRange } from "./jobGrid";
import { JOB_STATES, type JobState } from "./jobs";
import { MATRIX_ORDERS, type MatrixOrder } from "./matrix";
import { GROUPINGS, RESULTS_PAGE, type Grouping } from "./results";
import { ISSUE_SEVERITIES, type IssueSeverity } from "./severity";

/** Every parameter a page keeps its state in. */
export const PAGE_PARAMS = [
  "q",
  "severity",
  "validator",
  "sort",
  "shown",
  "open",
  "group",
  "layout",
  "tile",
  "color",
  "find",
  "range",
  "state",
  "cell",
] as const;
type PageParam = (typeof PAGE_PARAMS)[number];

/** What a list of choices holds when none is chosen. */
const NONE = "none";
/** What `shown` holds for a list shown in full. */
const ALL = "all";
/** What comes before a sort's key when the greatest come first. */
const DESCENDING = "-";

// ---------------------------------------------------------------------------------------------
// Reading and writing a parameter
// ---------------------------------------------------------------------------------------------

function choice<T extends string>(params: URLSearchParams, name: PageParam, values: readonly T[]): T | undefined {
  const value = params.get(name);
  return values.find((each) => each === value);
}

/** A search, as its parameter holds it without spaces at its ends, or "" for none. */
function text(params: URLSearchParams, name: PageParam): string {
  return params.get(name)?.trim() ?? "";
}

function writeText(params: URLSearchParams, name: PageParam, value: string): void {
  const trimmed = value.trim();
  if (trimmed !== "") params.set(name, trimmed);
}

/**
 * The values a comma-separated list names, as `spell` spells them, `none` naming none of them: or
 * undefined where the parameter is absent or names nothing it could be.
 */
function subset<T extends string>(
  params: URLSearchParams,
  name: PageParam,
  values: readonly T[],
  spell: (value: T) => string = (value) => value,
): Set<T> | undefined {
  const value = params.get(name);
  if (value === null) return undefined;
  const named = new Set(value.split(",").map((each) => each.trim().toLowerCase()));
  if (named.size === 1 && named.has(NONE)) return new Set();
  const chosen = values.filter((each) => named.has(spell(each)));
  return chosen.length > 0 ? new Set(chosen) : undefined;
}

/** The values chosen, in the order `values` lists them, unless they are every one. */
function writeSubset<T extends string>(
  params: URLSearchParams,
  name: PageParam,
  chosen: ReadonlySet<T>,
  values: readonly T[],
  spell: (value: T) => string = (value) => value,
): void {
  if (values.every((each) => chosen.has(each))) return;
  const named = values.filter((each) => chosen.has(each)).map(spell);
  params.set(name, named.length > 0 ? named.join(",") : NONE);
}

/**
 * Names of things not known ahead, such as validators, as a comma-separated list, `none` naming none
 * of them: or null where the parameter is absent or blank.
 */
function names(params: URLSearchParams, name: PageParam): Set<string> | null {
  const named = (params.get(name) ?? "")
    .split(",")
    .map((each) => each.trim())
    .filter(Boolean);
  if (named.length === 0) return null;
  return named.length === 1 && named[0].toLowerCase() === NONE ? new Set() : new Set(named);
}

/** Names, unless that is null for every one. */
function writeNames(params: URLSearchParams, name: PageParam, chosen: ReadonlySet<string> | null): void {
  if (chosen !== null) params.set(name, chosen.size > 0 ? [...chosen].join(",") : NONE);
}

/** A size in pixels, as `clamp` takes it onto a slider's steps, or undefined where there is none. */
function size(params: URLSearchParams, name: PageParam, clamp: (size: number) => number): number | undefined {
  const value = params.get(name)?.trim();
  if (!value) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number) : undefined;
}

/** How many of a list are shown, a whole number of `step`s and at least one. */
function steps(params: URLSearchParams, name: PageParam, step: number): number {
  const value = Number(params.get(name));
  return Number.isFinite(value) && value > step ? Math.ceil(value / step) * step : step;
}

function writeSteps(params: URLSearchParams, name: PageParam, value: number, step: number): void {
  if (value > step) params.set(name, String(value));
}

/** The rows a page has open, each by its name in a parameter of its own (as a name may hold a comma). */
function opened(params: URLSearchParams): Set<string> {
  return new Set(params.getAll("open").filter((each) => each !== ""));
}

function writeOpened(params: URLSearchParams, open: ReadonlySet<string>): void {
  for (const key of open) params.append("open", key);
}

/**
 * A sort, as its key with `-` before it for the greatest first. A list of several (`-assets,status`)
 * is read as far as its first key that can be one, for a page that sorts by one alone.
 */
function readSort<T extends string>(
  params: URLSearchParams,
  values: readonly T[],
): { key: T; descending: boolean } | undefined {
  for (const part of (params.get("sort") ?? "").split(",")) {
    const term = part.trim();
    const descending = term.startsWith(DESCENDING);
    const key = values.find((each) => each === (descending ? term.slice(DESCENDING.length) : term));
    if (key !== undefined) return { key, descending };
  }
  return undefined;
}

function writeSort(params: URLSearchParams, key: string, descending: boolean): void {
  params.set("sort", `${descending ? DESCENDING : ""}${key}`);
}

// ---------------------------------------------------------------------------------------------
// The issue filters: of the Common Issues and Issue Grid tabs, which share them, and of a Dandiset
// ---------------------------------------------------------------------------------------------

/** A severity as the search's `severity:` qualifier spells it. */
const spellSeverity = (severity: IssueSeverity): string => severity.toLowerCase();

export function readIssueFilter(params: URLSearchParams): IssueFilter {
  return {
    query: text(params, "q"),
    severities: subset(params, "severity", ISSUE_SEVERITIES, spellSeverity) ?? defaultFilter().severities,
    validators: names(params, "validator"),
  };
}

export function writeIssueFilter(params: URLSearchParams, filter: IssueFilter): void {
  writeText(params, "q", filter.query);
  writeSubset(params, "severity", filter.severities, ISSUE_SEVERITIES, spellSeverity);
  writeNames(params, "validator", filter.validators);
}

// ---------------------------------------------------------------------------------------------
// The Common Issues tab
// ---------------------------------------------------------------------------------------------

export interface IssuesTabState {
  order: IssueOrder;
  ascending: boolean;
  /** Whether every issue is shown, rather than the first few. */
  all: boolean;
  /** The issues open, by name. */
  open: ReadonlySet<string>;
}

export const DEFAULT_ISSUES_TAB: Readonly<IssuesTabState> = {
  order: "dandisets",
  ascending: false,
  all: false,
  open: new Set(),
};

export function readIssuesTab(params: URLSearchParams): IssuesTabState {
  const sort = readSort(params, ISSUE_ORDERS);
  return {
    order: sort?.key ?? DEFAULT_ISSUES_TAB.order,
    ascending: sort === undefined ? DEFAULT_ISSUES_TAB.ascending : !sort.descending,
    all: params.get("shown") === ALL,
    open: opened(params),
  };
}

export function writeIssuesTab(params: URLSearchParams, state: IssuesTabState): void {
  if (state.order !== DEFAULT_ISSUES_TAB.order || state.ascending !== DEFAULT_ISSUES_TAB.ascending) {
    writeSort(params, state.order, !state.ascending);
  }
  if (state.all) params.set("shown", ALL);
  writeOpened(params, state.open);
}

// ---------------------------------------------------------------------------------------------
// The Issue Grid tab
// ---------------------------------------------------------------------------------------------

export interface GridTabState {
  order: MatrixOrder;
}

export const DEFAULT_GRID_TAB: Readonly<GridTabState> = { order: "id" };

export function readGridTab(params: URLSearchParams): GridTabState {
  return { order: choice(params, "sort", MATRIX_ORDERS) ?? DEFAULT_GRID_TAB.order };
}

export function writeGridTab(params: URLSearchParams, state: GridTabState): void {
  if (state.order !== DEFAULT_GRID_TAB.order) params.set("sort", state.order);
}

// ---------------------------------------------------------------------------------------------
// The Dandisets tab
// ---------------------------------------------------------------------------------------------

export interface DandisetsTabState extends GridSettings {
  sort: Sort;
  /** The search for a Dandiset. */
  query: string;
}

/** The tab as a URL sets it up, each of the browser's settings it leaves out as the browser `kept` it. */
export function readDandisetsTab(params: URLSearchParams, kept: GridSettings): DandisetsTabState {
  return {
    layout: choice(params, "layout", LAYOUTS) ?? kept.layout,
    tileSize: size(params, "tile", clampTileSize) ?? kept.tileSize,
    coloring: choice(params, "color", COLORINGS) ?? kept.coloring,
    sort: readSort(params, SORT_KEYS) ?? DEFAULT_SORT,
    query: text(params, "find"),
  };
}

export function writeDandisetsTab(params: URLSearchParams, state: DandisetsTabState): void {
  // No layout is the one the tag's count picks, until the switch picks one.
  if (state.layout !== null) params.set("layout", state.layout);
  if (state.tileSize !== DEFAULT_GRID_SETTINGS.tileSize) params.set("tile", String(state.tileSize));
  if (state.coloring !== DEFAULT_GRID_SETTINGS.coloring) params.set("color", state.coloring);
  if (state.sort.key !== DEFAULT_SORT.key || state.sort.descending !== DEFAULT_SORT.descending) {
    writeSort(params, state.sort.key, state.sort.descending);
  }
  writeText(params, "find", state.query);
}

// ---------------------------------------------------------------------------------------------
// One Dandiset (its issue pinned, if any, is where the page is: see route.ts)
// ---------------------------------------------------------------------------------------------

export interface DandisetPageState {
  grouping: Grouping;
  filter: IssueFilter;
  /** How many rows are shown, a whole number of pages. */
  shown: number;
  /** The item picked, in the pane: an issue by name, or an asset by path (a set, as a link may name several). */
  open: ReadonlySet<string>;
  /** What the assets of the issue picked are filtered to. */
  assets: string;
}

export const DEFAULT_DANDISET_PAGE: Readonly<DandisetPageState> = {
  grouping: "issue",
  filter: defaultFilter(),
  shown: RESULTS_PAGE,
  open: new Set(),
  assets: "",
};

export function readDandisetPage(params: URLSearchParams): DandisetPageState {
  return {
    grouping: choice(params, "group", GROUPINGS) ?? DEFAULT_DANDISET_PAGE.grouping,
    filter: readIssueFilter(params),
    shown: steps(params, "shown", RESULTS_PAGE),
    open: opened(params),
    assets: text(params, "find"),
  };
}

export function writeDandisetPage(params: URLSearchParams, state: DandisetPageState): void {
  if (state.grouping !== DEFAULT_DANDISET_PAGE.grouping) params.set("group", state.grouping);
  writeIssueFilter(params, state.filter);
  writeSteps(params, "shown", state.shown, RESULTS_PAGE);
  writeOpened(params, state.open);
  writeText(params, "find", state.assets);
}

// ---------------------------------------------------------------------------------------------
// The Status tab
// ---------------------------------------------------------------------------------------------

export interface StatusTabState {
  range: JobsRange;
  /** The search for a Dandiset. */
  query: string;
  states: ReadonlySet<JobState>;
  cellSize: number;
  /** How many of the latest hours, days or weeks the grid shows. */
  shown: number;
}

/** The tab as a URL sets it up, its cells as large as the browser `kept` them unless it says. */
export function readStatusTab(params: URLSearchParams, keptCellSize: number): StatusTabState {
  return {
    range: choice(params, "range", JOBS_RANGES) ?? "all",
    query: text(params, "find"),
    states: subset(params, "state", JOB_STATES) ?? new Set(JOB_STATES),
    cellSize: size(params, "cell", clampCellSize) ?? keptCellSize,
    shown: steps(params, "shown", TIME_STEP),
  };
}

export function writeStatusTab(params: URLSearchParams, state: StatusTabState): void {
  if (state.range !== "all") params.set("range", state.range);
  writeText(params, "find", state.query);
  writeSubset(params, "state", state.states, JOB_STATES);
  if (state.cellSize !== CELL_SIZE.initial) params.set("cell", String(state.cellSize));
  writeSteps(params, "shown", state.shown, TIME_STEP);
}
