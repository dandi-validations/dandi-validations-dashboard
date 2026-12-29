// The Status tab: every job of the Validate workflow of every Dandiset repository, as DANDI Compute's
// Status page shows its queue, each a square of a grid. The jobs are read from the records'
// jobs.json, which their Watch jobs workflow replaces every 6 hours, and read again every 5 minutes
// while the tab is open. The gear beside the states sets the size of the grid's cells, which is kept in the
// browser between visits. How the tab is set up is its state, which its URL holds.
import { errorMessage, readStorageItem, writeStorageItem } from "@brain-bbqs/utils";
import { SourceError, type FetchText } from "../lib/fetchText";
import { formatAge, formatCount, formatDuration, formatMoment, formatPercent, plural, type Clock } from "../lib/format";
import {
  JOB_STATES,
  JOB_STATE_DESCRIPTIONS,
  JOB_STATE_LABELS,
  RUNTIME_BINS,
  countStates,
  runtimePosition,
  elapsed,
  inWindow,
  matchesJob,
  endedRunTimes,
  parseJobs,
  quantile,
  runTime,
  runtimeDistributions,
  waitTime,
  type Job,
  type JobState,
  type JobStateCounts,
  type JobsSnapshot,
  type RuntimeDistribution,
} from "../lib/jobs";
import {
  CELL_SIZE,
  JOBS_RANGES,
  TIME_STEP,
  buildJobGrid,
  clampCellSize,
  gridSince,
  gridUnit,
  layoutGrid,
  placeInBlock,
  readJobGridSettings,
  timeLabel,
  timeTicks,
  writeJobGridSettings,
  type GridCell,
  type JobsRange,
} from "../lib/jobGrid";
import type { StatusTabState } from "../lib/pageState";
import { JOBS_KEY } from "../lib/settings";
import { JOBS_URL, runUrl } from "../lib/sources";
import { dandisetLink, type DandisetLinks } from "./dandisetLinks";
import { clear, el, externalLink, press } from "./dom";
import { statTile, swatch } from "./marks";
import { createSettingsMenu } from "./settingsMenu";
import { plainText, type Tooltip, type TooltipContent, type TooltipRow, type TooltipText } from "./tooltip";

/** How often the open tab reads the jobs again, which GitHub keeps a copy of for five minutes. */
export const POLL_MS = 5 * 60_000;
const TICK_MS = 1_000;
const RESIZE_DELAY_MS = 150;
/** How far apart the blocks of the grid's columns of time are. */
const BLOCK_GUTTER = 4;
/** How far apart the times over the grid are named: the room either side of it is half that. */
const TIME_LABEL_SPACING = 48;
/** A column of the distribution of this many jobs or fewer names each with its run time on hover; past
 * that, it names this many of their Dandisets. */
const RUNTIME_TIP_JOBS = 6;
const RUNTIME_TIP_DANDISETS = 12;
/** The tallest bar of a distribution, in pixels: every other bar of its row is drawn to its scale. */
const BAR_HEIGHT = 72;

const RANGE_HOURS: Record<JobsRange, number> = { day: 24, week: 24 * 7, all: Infinity };

export interface JobsElements {
  status: HTMLSpanElement;
  loading: HTMLElement;
  error: HTMLDivElement;
  errorMessage: HTMLParagraphElement;
  retryBtn: HTMLButtonElement;
  content: HTMLDivElement;
  range: Record<JobsRange, HTMLButtonElement>;
  search: HTMLInputElement;
  kpis: HTMLDivElement;
  note: HTMLParagraphElement;
  runtimes: HTMLDivElement;
  runtimesEmpty: HTMLParagraphElement;
  stateFilter: HTMLDivElement;
  settingsBtn: HTMLButtonElement;
  settingsPanel: HTMLDivElement;
  cellSize: HTMLInputElement;
  cellSizeValue: HTMLOutputElement;
  grid: HTMLDivElement;
  empty: HTMLParagraphElement;
  moreBtn: HTMLButtonElement;
}

export interface JobsView {
  /** Draws the tab, reading the jobs if they have not been, and keeps it live until hidden. */
  show(): void;
  /** Stops reading and ticking: the tab is not on screen. */
  hide(): void;
  /** How the tab is set up, as its URL holds it. */
  readonly state: StatusTabState;
  /** The size of the grid's cells the browser keeps, which a URL that leaves it out takes. */
  readonly keptCellSize: number;
  /** Sets the tab up as a URL says, redrawing it if it is shown, without calling back. */
  set(state: StatusTabState): void;
}

function jobStateClass(state: JobState): string {
  return `job-${state}`;
}

/** A job's run as a person names it: "Dandiset 000008, run 12", with its attempt past the first. */
export function jobName(job: Job): string {
  const run = job.runNumber === null ? "" : `, run ${job.runNumber}`;
  return `Dandiset ${job.dandisetId}${run}${job.attempt > 1 ? `, attempt ${job.attempt}` : ""}`;
}

/** The page of a job's run on GitHub. */
function runOf(job: Job): string {
  return runUrl(job.dandisetId, job.runId, job.attempt);
}

/** What a job did, as far as it has: its state, where it failed, its wait for a runner and its run. */
export function describeJob(job: Job, now: Date): TooltipRow[] {
  const rows: TooltipRow[] = [
    {
      key: jobStateClass(job.state),
      value: JOB_STATE_LABELS[job.state],
      label: job.failedStep === null ? "" : `at ${job.failedStep}`,
    },
    { value: formatAge((now.getTime() - job.createdAt.getTime()) / 1000), label: "queued" },
  ];
  const wait = job.state === "queued" ? elapsed(job, now) : waitTime(job);
  if (wait !== null) {
    rows.push({
      value: formatDuration(wait),
      label: job.state === "queued" ? "waiting for a runner" : "waited for a runner",
    });
  }
  const ran = job.state === "running" ? elapsed(job, now) : runTime(job);
  if (ran !== null)
    rows.push({ value: formatDuration(ran), label: job.state === "running" ? "running so far" : "ran" });
  return rows;
}

function describeFailure(error: unknown): string {
  if (error instanceof SourceError && error.notFound) {
    return "No jobs have been listed yet: the records' Watch jobs workflow publishes them.";
  }
  return errorMessage(error);
}

/** A tile of the totals, keyed by its state's color. */
function stateTile(state: JobState, value: number): HTMLElement {
  const tile = statTile(JOB_STATE_LABELS[state], formatCount(value));
  tile.querySelector(".stat-label")?.prepend(swatch(jobStateClass(state)));
  tile.title = JOB_STATE_DESCRIPTIONS[state];
  return tile;
}

export function createJobsView(
  els: JobsElements,
  fetchText: FetchText,
  tooltip: Tooltip,
  win: Window = window,
  clock: Clock = {},
  onChange: (typing: boolean) => void = () => {},
  links: DandisetLinks | null = null,
  loadTags: ((runs: Map<string, string>) => Promise<void>) | null = null,
): JobsView {
  let snapshot: JobsSnapshot | null = null;
  /** The capsule tag of each run that formed a capsule, by the run's page, once they are read. */
  const runTags = new Map<string, string>();
  /** The listing of jobs the tags were last read for. */
  let tagsReadFor: number | null = null;
  let tagsFailed = false;
  /** The message of the last read that failed, while the jobs read before it are still shown. */
  let failure: string | null = null;
  let reading = false;
  let visible = false;
  let range: JobsRange = "all";
  let query = "";
  /** How many of the latest hours, days or weeks the grid shows. */
  let timesShown = TIME_STEP;
  let keptCellSize = loadCellSize();
  let cellSize = keptCellSize;
  const shownStates = new Set<JobState>(JOB_STATES);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tickTimer: ReturnType<typeof setInterval> | undefined;

  const now = (): Date => clock.now?.() ?? new Date();

  function loadCellSize(): number {
    return readJobGridSettings(readStorageItem(JOBS_KEY)).cellSize;
  }

  function saveCellSize(): void {
    keptCellSize = cellSize;
    // A browser that refuses storage keeps the size for this visit alone.
    writeStorageItem(JOBS_KEY, writeJobGridSettings({ cellSize }), () => {});
  }

  /** The slider and its reading, at the size the cells are drawn. */
  function renderCellSize(): void {
    els.cellSize.min = String(CELL_SIZE.min);
    els.cellSize.max = String(CELL_SIZE.max);
    els.cellSize.step = String(CELL_SIZE.step);
    els.cellSize.value = String(cellSize);
    els.cellSizeValue.textContent = `${cellSize} px`;
  }

  // -------------------------------------------------------------------------------------------
  // The bar over the tab: when the jobs were listed
  // -------------------------------------------------------------------------------------------

  function renderBar(at: Date): void {
    if (snapshot === null) {
      els.status.textContent = "";
      return;
    }
    const age = formatAge((at.getTime() - snapshot.checkedAt.getTime()) / 1000);
    const repositories = plural(snapshot.repositories, "repository", "repositories");
    els.status.textContent = `${repositories} checked ${age}${failure === null ? "" : " · refresh failed"}`;
    els.status.title = `Checked ${formatMoment(snapshot.checkedAt, clock)}${failure === null ? "" : `. ${failure}`}`;
    els.status.classList.toggle("err", failure !== null);
  }

  function tick(): void {
    renderBar(now());
  }

  // -------------------------------------------------------------------------------------------
  // The totals and the distribution of run times
  // -------------------------------------------------------------------------------------------

  function renderKpis(jobs: readonly Job[], counts: JobStateCounts): void {
    clear(els.kpis);
    const times = endedRunTimes(jobs);
    const median = quantile(times, 0.5);
    els.kpis.append(
      statTile("Total jobs", formatCount(jobs.length)),
      ...JOB_STATES.map((state) => stateTile(state, counts[state])),
      statTile("Median run time", median === null ? "–" : formatDuration(median)),
      statTile("Total run time", formatDuration(times.reduce((sum, time) => sum + time, 0))),
    );
  }

  /** The bins' edges under a row of columns, each label where its bin ends. */
  function runtimeAxis(): HTMLElement {
    // The last bin is open-ended, so the edges are one fewer than the bins.
    const edges = RUNTIME_BINS.filter((bin) => bin.edge !== "").map((bin) => el("span", null, bin.edge));
    const axis = el("div", "runtime-axis", ...edges);
    axis.setAttribute("aria-hidden", "true");
    return axis;
  }

  /** A Dandiset's identifier, as a link to its results where the page has them. */
  function dandiset(id: string): string | Node {
    return links === null ? id : dandisetLink(links, id);
  }

  /**
   * What a column of the distribution holds: how many jobs, and whose, the longest run first. A few
   * are each named with their run time; past that, only their Dandisets are, as many as fit.
   */
  function runtimeTip(distribution: RuntimeDistribution, index: number): TooltipContent {
    const label = JOB_STATE_LABELS[distribution.state];
    const members = distribution.members[index];
    const rows: TooltipRow[] = [
      {
        key: jobStateClass(distribution.state),
        value: formatCount(members.length),
        label: `of ${formatCount(distribution.jobs)} · ${formatPercent(members.length, distribution.jobs)}`,
      },
    ];
    let note: TooltipText | undefined;
    if (members.length <= RUNTIME_TIP_JOBS) {
      for (const job of members)
        rows.push({ value: formatDuration(runTime(job) as number), label: ["Dandiset ", dandiset(job.dandisetId)] });
    } else {
      const named = members.slice(0, RUNTIME_TIP_DANDISETS).map((job) => job.dandisetId);
      const rest = members.length - named.length;
      note = [
        "Dandisets ",
        ...named.flatMap((id, index) => (index === 0 ? [dandiset(id)] : [", ", dandiset(id)])),
        rest > 0 ? `, and ${formatCount(rest)} more` : "",
      ];
    }
    return { title: `${label} in ${RUNTIME_BINS[index].label.toLowerCase()}`, rows, note };
  }

  function runtimeRow(distribution: RuntimeDistribution): HTMLElement {
    const label = JOB_STATE_LABELS[distribution.state];
    const cls = jobStateClass(distribution.state);
    const peak = Math.max(...distribution.counts);
    const plot = el("div", "runtime-plot");
    plot.setAttribute("role", "img");
    const described = RUNTIME_BINS.flatMap((bin, index) =>
      distribution.counts[index] > 0 ? [`${bin.label.toLowerCase()}: ${formatCount(distribution.counts[index])}`] : [],
    );
    plot.setAttribute("aria-label", `${label} jobs by run time: ${described.join(", ")}`);
    RUNTIME_BINS.forEach((_, index) => {
      const value = distribution.counts[index];
      const column = el("div", "runtime-column");
      if (value > 0) {
        const bar = el("span", `runtime-bar ${cls}`);
        bar.style.height = `${Math.max(2, Math.round((BAR_HEIGHT * value) / peak))}px`;
        column.append(el("span", "runtime-count", formatCount(value)), bar);
        column.tabIndex = 0;
        tooltip.bind(column, () => runtimeTip(distribution, index), { pinnable: true });
      }
      plot.append(column);
    });
    // The median and the 90th percentile drawn where they fall, each keyed by its line in the panel.
    for (const [mark, value] of [
      ["median", distribution.median],
      ["p90", distribution.p90],
    ] as const) {
      const line = el("span", `runtime-marker ${mark}`);
      line.style.left = `${(100 * runtimePosition(value)).toFixed(2)}%`;
      line.setAttribute("aria-hidden", "true");
      plot.append(line);
    }
    const stat = (term: string, value: string, mark?: string): HTMLElement[] => [
      el("dt", null, mark ? el("span", `runtime-key ${mark}`) : null, term),
      el("dd", null, value),
    ];
    const panel = el(
      "div",
      "runtime-panel",
      el("div", "runtime-name", swatch(cls), label),
      el(
        "dl",
        "runtime-stats",
        ...stat("Jobs", formatCount(distribution.jobs)),
        ...stat("Median", formatDuration(distribution.median), "median"),
        ...stat("90th pct.", formatDuration(distribution.p90), "p90"),
        ...stat("Longest", formatDuration(distribution.longest)),
      ),
    );
    return el("div", "runtime-row", panel, el("div", "runtime-chart", plot, runtimeAxis()));
  }

  function renderRuntimes(jobs: readonly Job[]): void {
    clear(els.runtimes);
    const distributions = runtimeDistributions(jobs);
    els.runtimesEmpty.hidden = distributions.length > 0;
    els.runtimesEmpty.textContent = "No job has ended in this time.";
    if (distributions.length === 0) return;
    els.runtimes.append(...distributions.map(runtimeRow));
  }

  // -------------------------------------------------------------------------------------------
  // The grid of jobs
  // -------------------------------------------------------------------------------------------

  const stateToggles = new Map<JobState, { button: HTMLButtonElement; count: HTMLSpanElement }>();
  clear(els.stateFilter);
  for (const state of JOB_STATES) {
    const count = el("span", "chip-count");
    const button = el("button", "chip", swatch(jobStateClass(state)), JOB_STATE_LABELS[state], count);
    button.type = "button";
    button.title = JOB_STATE_DESCRIPTIONS[state];
    button.setAttribute("aria-pressed", "true");
    button.addEventListener("click", () => {
      if (shownStates.has(state)) shownStates.delete(state);
      else shownStates.add(state);
      pressStates();
      draw();
      onChange(false);
    });
    stateToggles.set(state, { button, count });
    els.stateFilter.append(button);
  }

  function pressStates(): void {
    for (const [state, toggle] of stateToggles) {
      toggle.button.setAttribute("aria-pressed", String(shownStates.has(state)));
    }
  }

  /** The capsule tag of a job's run, once read, where the run formed a capsule. */
  function tagRows(job: Job): TooltipRow[] {
    const tag = runTags.get(runOf(job));
    return tag === undefined ? [] : [{ value: tag, label: "tag" }];
  }

  /** The cell of each square, for the one tooltip the grid's squares share. */
  let squareCells = new WeakMap<Element, { cell: GridCell; when: string }>();
  tooltip.delegate(
    els.grid,
    (target) => target.closest<HTMLElement>(".job-cell"),
    (square): TooltipContent => {
      const { cell, when } = squareCells.get(square) as { cell: GridCell; when: string };
      const [latest, ...earlier] = cell.jobs;
      const rows = [...describeJob(latest, now()), ...tagRows(latest)];
      for (const job of earlier.slice(0, 3)) {
        rows.push({
          key: jobStateClass(job.state),
          value: JOB_STATE_LABELS[job.state],
          label: ["earlier, ", externalLink(runOf(job), jobName(job))],
        });
      }
      const note = [externalLink(runOf(latest), "Open the run on GitHub")];
      return { title: `${jobName(latest)} · ${when}`, rows, note, hint: "Click the square to keep this open" };
    },
    { pinnable: true },
  );

  /** Says what a square's tooltip does, for a screen reader. */
  function nameSquare(square: HTMLElement): void {
    const { cell, when } = squareCells.get(square) as { cell: GridCell; when: string };
    const [latest] = cell.jobs;
    const said = [...describeJob(latest, now()), ...tagRows(latest)]
      .map((row) => `${row.value} ${plainText(row.label)}`.trim())
      .join(", ");
    const more = cell.jobs.length > 1 ? `, and ${plural(cell.jobs.length - 1, "earlier job")}` : "";
    square.setAttribute("aria-label", `${jobName(latest)}, ${when}: ${said}${more}`);
  }

  /** A cell as a square in its state's color, whose tooltip a click pins open; its link is its latest job's run. */
  function squareOf(cell: GridCell, when: string, place: { left: number; top: number; width: number; height: number }) {
    const [latest] = cell.jobs;
    const square = externalLink(runOf(latest), "", `job-cell ${jobStateClass(cell.state)}`);
    square.style.left = `${place.left}px`;
    square.style.top = `${place.top}px`;
    square.style.width = `${place.width}px`;
    square.style.height = `${place.height}px`;
    squareCells.set(square, { cell, when });
    nameSquare(square);
    return square;
  }

  /**
   * The jobs as a grid of every Dandiset by time: a block for each hour, day or week, the oldest on the
   * left, and every Dandiset a square in every block, at the same place in each, by identifier,
   * as many across as the block has room for. Only the latest blocks are shown until earlier ones are
   * asked for.
   */
  function renderMatrix(jobs: readonly Job[]): void {
    const at = now();
    const unit = gridUnit(range, jobs, at);
    const grid = buildJobGrid(jobs, {
      unit,
      now: at,
      since: range === "all" ? null : gridSince(range, at),
    });
    const first = Math.max(0, grid.times - timesShown);
    const columns = grid.times - first;
    const count = grid.dandisets.length;
    const layout = layoutGrid({
      count,
      columns,
      width: els.grid.clientWidth - TIME_LABEL_SPACING,
      cell: cellSize,
      gutter: BLOCK_GUTTER,
    });
    const gap = 1;
    const plotWidth = columns * layout.pitch - BLOCK_GUTTER;

    squareCells = new WeakMap();
    const plot = el("div", "jobs-plot");
    plot.style.width = `${plotWidth}px`;
    plot.style.height = `${layout.bands * layout.cellHeight}px`;
    plot.style.setProperty("--column", `${layout.cellWidth}px`);
    plot.style.setProperty("--row", `${layout.cellHeight}px`);
    plot.style.setProperty("--gap", `${gap}px`);
    // Every block's empty squares, the last band only as far as it has Dandisets.
    const full = Math.floor(count / layout.across);
    const rest = count % layout.across;
    for (let time = first; time < grid.times; time += 1) {
      const x = (time - first) * layout.pitch;
      if (full > 0) plot.append(blockOf(x, 0, layout.blockWidth, full * layout.cellHeight));
      if (rest > 0) plot.append(blockOf(x, full * layout.cellHeight, rest * layout.cellWidth, layout.cellHeight));
    }
    for (const cell of grid.cells) {
      if (cell.time < first) continue;
      const { band, along } = placeInBlock(cell.dandiset, layout);
      plot.append(
        squareOf(cell, timeLabel(grid, cell.time, clock.locale), {
          left: (cell.time - first) * layout.pitch + along * layout.cellWidth + gap,
          top: band * layout.cellHeight + gap,
          width: layout.cellWidth - gap,
          height: layout.cellHeight - gap,
        }),
      );
    }

    // The times over the blocks, ticked as a plot ticks its axis, at round steps of time.
    const times = el("div", "jobs-times");
    times.style.width = `${plotWidth}px`;
    for (const tick of timeTicks(grid, {
      first,
      pitch: layout.pitch,
      spacing: TIME_LABEL_SPACING,
      locale: clock.locale,
    })) {
      const label = el("span", null, tick.label);
      label.style.left = `${(tick.time - first) * layout.pitch + Math.floor(layout.blockWidth / 2) + 0.5}px`;
      times.append(label);
    }
    const matrix = el("div", "jobs-matrix", times, plot);
    matrix.setAttribute("aria-label", `The jobs of ${plural(count, "Dandiset")}, by ${unit}`);
    els.grid.replaceChildren(count > 0 ? matrix : "");
    els.moreBtn.hidden = first === 0;
    els.moreBtn.textContent = `Show ${plural(Math.min(TIME_STEP, first), `earlier ${unit}`)}`;
  }

  /** A block's empty squares, or some of them. */
  function blockOf(left: number, top: number, width: number, height: number): HTMLElement {
    const block = el("span", "jobs-block");
    block.style.left = `${left}px`;
    block.style.top = `${top}px`;
    block.style.width = `${width}px`;
    block.style.height = `${height}px`;
    block.setAttribute("aria-hidden", "true");
    return block;
  }

  function renderGrid(jobs: readonly Job[], counts: JobStateCounts): void {
    for (const [state, toggle] of stateToggles) {
      toggle.count.textContent = formatCount(counts[state]);
      toggle.button.classList.toggle("none", counts[state] === 0);
    }
    const shown = jobs.filter((job) => shownStates.has(job.state));
    renderMatrix(shown);
    els.empty.hidden = shown.length > 0;
    els.empty.textContent = jobs.length === 0 ? "No job was queued in this time." : "No job matches.";
  }

  // -------------------------------------------------------------------------------------------
  // Drawing and reading
  // -------------------------------------------------------------------------------------------

  function renderNote(): void {
    const unchecked = snapshot?.unchecked ?? [];
    els.note.hidden = unchecked.length === 0;
    els.note.textContent =
      unchecked.length === 0
        ? ""
        : `The runs of ${plural(unchecked.length, "repository", "repositories")} could not be listed at the last check, so they show what was found before: ${unchecked.join(", ")}.`;
  }

  function jobsShown(all: readonly Job[], at: Date): Job[] {
    return all.filter((job) => inWindow(job, at, RANGE_HOURS[range]) && matchesJob(job, query));
  }

  function drawGrid(): void {
    if (snapshot === null) return;
    const jobs = jobsShown(snapshot.jobs, now());
    renderGrid(jobs, countStates(jobs));
  }

  function draw(): void {
    if (snapshot === null) return;
    const at = now();
    const jobs = jobsShown(snapshot.jobs, at);
    const counts = countStates(jobs);
    renderKpis(jobs, counts);
    renderRuntimes(jobs);
    renderGrid(jobs, counts);
    renderNote();
    renderBar(at);
  }

  function showState(state: "loading" | "error" | "ready"): void {
    els.loading.hidden = state !== "loading";
    els.error.hidden = state !== "error";
    els.content.hidden = state !== "ready";
  }

  /**
   * Reads the runs' tags once for each listing of the jobs, and only once the pointer or focus is on the
   * grid, since only its squares name them. After a read that failed, the next read of the jobs allows another.
   */
  async function readTags(): Promise<void> {
    if (loadTags === null || snapshot === null || snapshot.checkedAt.getTime() === tagsReadFor) return;
    tagsReadFor = snapshot.checkedAt.getTime();
    try {
      await loadTags(runTags);
      tagsFailed = false;
    } catch {
      // The tags that were read are named all the same.
      tagsFailed = true;
    }
    for (const square of els.grid.querySelectorAll<HTMLElement>(".job-cell")) nameSquare(square);
    tooltip.refresh();
  }

  async function read(): Promise<void> {
    if (reading) return;
    reading = true;
    if (snapshot === null) showState("loading");
    try {
      // GitHub's servers keep a copy for five minutes; the browser's own is asked to revalidate.
      snapshot = parseJobs(await fetchText(JOBS_URL, { fresh: true }));
      failure = null;
      if (tagsFailed) tagsReadFor = null;
      showState("ready");
      draw();
    } catch (error) {
      failure = describeFailure(error);
      if (snapshot === null) {
        els.errorMessage.textContent = `The jobs could not be read. ${failure}`;
        showState("error");
      }
      renderBar(now());
    } finally {
      reading = false;
    }
  }

  function poll(): void {
    if (!win.document.hidden) void read();
  }

  // -------------------------------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------------------------------

  press(els.range, range);
  for (const name of JOBS_RANGES) {
    els.range[name].addEventListener("click", () => {
      range = name;
      press(els.range, range);
      timesShown = TIME_STEP;
      draw();
      onChange(false);
    });
  }
  els.search.addEventListener("input", () => {
    query = els.search.value;
    draw();
    onChange(true);
  });
  els.moreBtn.addEventListener("click", () => {
    timesShown += TIME_STEP;
    draw();
    onChange(false);
  });
  // The slider redraws the grid as it moves, and the size is kept once let go.
  createSettingsMenu(els.settingsBtn, els.settingsPanel, win.document);
  renderCellSize();
  els.cellSize.addEventListener("input", () => {
    const next = clampCellSize(Number(els.cellSize.value));
    if (next === cellSize) return;
    cellSize = next;
    renderCellSize();
    drawGrid();
  });
  els.cellSize.addEventListener("change", () => {
    saveCellSize();
    onChange(false);
  });
  els.retryBtn.addEventListener("click", () => void read());
  els.grid.addEventListener("pointerover", () => void readTags());
  els.grid.addEventListener("focusin", () => void readTags());
  // The grid's squares are sized to its width, so a window resized redraws it once the resizing pauses.
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  win.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (visible) draw();
    }, RESIZE_DELAY_MS);
  });
  // A tab brought back to the front reads the jobs at once, rather than at its next minute.
  win.document.addEventListener("visibilitychange", () => {
    if (visible && !win.document.hidden) void read();
  });

  return {
    show() {
      if (visible) return;
      visible = true;
      if (snapshot === null) void read();
      else {
        draw();
        // Coming back to the tab reads the jobs again, as a minute may well have passed.
        void read();
      }
      pollTimer = setInterval(poll, POLL_MS);
      tickTimer = setInterval(tick, TICK_MS);
    },
    hide() {
      if (!visible) return;
      visible = false;
      clearInterval(pollTimer);
      clearInterval(tickTimer);
      tooltip.hide();
    },
    get state() {
      return { range, query, states: new Set(shownStates), cellSize, shown: timesShown };
    },
    get keptCellSize() {
      return keptCellSize;
    },
    set(next) {
      range = next.range;
      press(els.range, range);
      // A search as typed stays as it is where the URL has it without spaces at its ends.
      if (query.trim() !== next.query.trim()) query = next.query;
      els.search.value = query;
      shownStates.clear();
      for (const state of next.states) shownStates.add(state);
      pressStates();
      cellSize = next.cellSize;
      renderCellSize();
      timesShown = next.shown;
      if (visible) draw();
    },
  };
}
