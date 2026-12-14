// The Status tab: every job of the Validate workflow of every Dandiset repository, as DANDI Compute's
// Status page shows its queue, each a square of a grid. The jobs are read from the records'
// jobs.json, which their Watch jobs workflow replaces every 6 hours, and read again every 5 minutes
// while the tab is open. The gear beside the states sets the size of the grid's cells, which Ctrl or ⌘ and
// the wheel over the grid zoom as well; the size is kept in the browser between visits.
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
  type GridLayout,
} from "../lib/jobGrid";
import { JOBS_KEY } from "../lib/settings";
import { JOBS_URL, runUrl } from "../lib/sources";
import { clear, el, externalLink } from "./dom";
import { statTile, swatch } from "./marks";
import { createSettingsMenu } from "./settingsMenu";
import type { Tooltip, TooltipContent, TooltipRow } from "./tooltip";

/** How often the open tab reads the jobs again, which GitHub keeps a copy of for five minutes. */
export const POLL_MS = 5 * 60_000;
const TICK_MS = 1_000;
const RESIZE_DELAY_MS = 150;
/** How far apart the blocks of the grid's columns of time are. */
const BLOCK_GUTTER = 4;
/** How far the wheel turns, in pixels, for each pixel the grid's cells grow or shrink, and how many
 * pixels a line of a wheel that turns by lines is taken as. */
const WHEEL_STEP = 40;
const WHEEL_LINE = 16;
/** How long after a turn that zoomed the grid the next is taken as the same zoom, wherever the pointer
 * is by then: the grid shrinks, narrows or moves under a still pointer as it zooms. */
const ZOOM_GESTURE_MS = 800;
/** How many of the latest hours, days or weeks the grid shows, and how many more each ask for earlier ones adds. */
const TIME_STEP = 30;
/** How far apart the times over the grid are named: the room either side of it is half that. */
const TIME_LABEL_SPACING = 48;
/** A column of the distribution of this many jobs or fewer names each with its run time on hover; past
 * that, it names this many of their Dandisets. */
const RUNTIME_TIP_JOBS = 6;
const RUNTIME_TIP_DANDISETS = 12;
/** The tallest bar of a distribution, in pixels: every other bar of its row is drawn to its scale. */
const BAR_HEIGHT = 72;

export type JobsRange = "day" | "week" | "all";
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
}

export function jobStateClass(state: JobState): string {
  return `job-${state}`;
}

/** A job's run as a person names it: "Dandiset 000008, run 12", with its attempt past the first. */
export function jobName(job: Job): string {
  const run = job.runNumber === null ? "" : `, run ${job.runNumber}`;
  return `Dandiset ${job.dandisetId}${run}${job.attempt > 1 ? `, attempt ${job.attempt}` : ""}`;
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
  return error instanceof Error ? error.message : String(error);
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
): JobsView {
  let snapshot: JobsSnapshot | null = null;
  /** The message of the last read that failed, while the jobs read before it are still shown. */
  let failure: string | null = null;
  let reading = false;
  let visible = false;
  let range: JobsRange = "all";
  let query = "";
  /** How many of the latest hours, days or weeks the grid shows. */
  let timesShown = TIME_STEP;
  let cellSize = loadCellSize();
  /** The grid as last drawn, for the wheel to zoom it about the Dandiset under the pointer. */
  let drawn: { layout: GridLayout; count: number } | null = null;
  const shownStates = new Set<JobState>(JOB_STATES);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tickTimer: ReturnType<typeof setInterval> | undefined;

  const now = (): Date => clock.now?.() ?? new Date();

  function loadCellSize(): number {
    try {
      return readJobGridSettings(win.localStorage.getItem(JOBS_KEY)).cellSize;
    } catch {
      return readJobGridSettings(null).cellSize;
    }
  }

  function saveCellSize(): void {
    try {
      win.localStorage.setItem(JOBS_KEY, writeJobGridSettings({ cellSize }));
    } catch {
      // A browser that refuses storage keeps the size for this visit alone.
    }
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
      stateTile("running", counts.running),
      stateTile("queued", counts.queued),
      stateTile("succeeded", counts.succeeded),
      stateTile("failed", counts.failed),
      stateTile("cancelled", counts.cancelled),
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
    let note: string | undefined;
    if (members.length <= RUNTIME_TIP_JOBS) {
      for (const job of members)
        rows.push({ value: formatDuration(runTime(job) as number), label: `Dandiset ${job.dandisetId}` });
    } else {
      const named = members.slice(0, RUNTIME_TIP_DANDISETS).map((job) => job.dandisetId);
      const rest = members.length - named.length;
      note = `Dandisets ${named.join(", ")}${rest > 0 ? `, and ${formatCount(rest)} more` : ""}`;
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
      button.setAttribute("aria-pressed", String(shownStates.has(state)));
      draw();
    });
    stateToggles.set(state, { button, count });
    els.stateFilter.append(button);
  }

  /** The cell of each square, for the one tooltip the grid's squares share. */
  let squareCells = new WeakMap<Element, { cell: GridCell; when: string }>();
  tooltip.delegate(
    els.grid,
    (target) => target.closest<HTMLElement>(".job-cell"),
    (square): TooltipContent => {
      const { cell, when } = squareCells.get(square) as { cell: GridCell; when: string };
      const [latest, ...earlier] = cell.jobs;
      const rows = describeJob(latest, now());
      for (const job of earlier.slice(0, 3)) {
        rows.push({
          key: jobStateClass(job.state),
          value: JOB_STATE_LABELS[job.state],
          label: `earlier, ${jobName(job)}`,
        });
      }
      return { title: `${jobName(latest)} · ${when}`, rows, note: "Opens the run on GitHub" };
    },
  );

  /** A cell as a square in its state's color, opening its latest job's run on GitHub. */
  function squareOf(cell: GridCell, when: string, place: { left: number; top: number; width: number; height: number }) {
    const [latest] = cell.jobs;
    const square = externalLink(
      runUrl(latest.dandisetId, latest.runId, latest.attempt),
      "",
      `job-cell ${jobStateClass(cell.state)}`,
    );
    square.style.left = `${place.left}px`;
    square.style.top = `${place.top}px`;
    square.style.width = `${place.width}px`;
    square.style.height = `${place.height}px`;
    const said = describeJob(latest, now())
      .map((row) => `${row.value} ${row.label}`.trim())
      .join(", ");
    const more = cell.jobs.length > 1 ? `, and ${plural(cell.jobs.length - 1, "earlier job")}` : "";
    square.setAttribute("aria-label", `${jobName(latest)}, ${when}: ${said}${more}`);
    squareCells.set(square, { cell, when });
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
    drawn = { layout, count };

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
    const matrix = el("div", "jobs-matrix", times, plot, el("p", "jobs-hint", "Ctrl + scroll to zoom"));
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
    anchor = null;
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

  async function read(): Promise<void> {
    if (reading) return;
    reading = true;
    if (snapshot === null) showState("loading");
    try {
      // GitHub's servers keep a copy for five minutes; the browser's own is asked to revalidate.
      snapshot = parseJobs(await fetchText(JOBS_URL, { fresh: true }));
      failure = null;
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

  function pressRange(): void {
    for (const [name, button] of Object.entries(els.range)) button.setAttribute("aria-pressed", String(name === range));
  }
  pressRange();
  for (const [name, button] of Object.entries(els.range) as [JobsRange, HTMLButtonElement][]) {
    button.addEventListener("click", () => {
      range = name;
      pressRange();
      timesShown = TIME_STEP;
      draw();
    });
  }
  els.search.addEventListener("input", () => {
    query = els.search.value;
    draw();
  });
  els.moreBtn.addEventListener("click", () => {
    timesShown += TIME_STEP;
    draw();
  });
  // Ctrl or ⌘ and the wheel over the grid (or a pinch, which browsers send as one) zoom its cells in
  // (turned away) or out, about the Dandiset under the pointer, the page never zooming in their place,
  // not even once the grid has moved from under the pointer mid-zoom; the wheel alone scrolls the page.
  let wheeled = 0;
  let zoomingUntil = -Infinity;
  win.addEventListener(
    "wheel",
    (event) => {
      if (!visible || (!event.ctrlKey && !event.metaKey)) return;
      const over = event.target instanceof Node && els.grid.contains(event.target);
      if (!over && event.timeStamp > zoomingUntil) return;
      event.preventDefault();
      zoomingUntil = event.timeStamp + ZOOM_GESTURE_MS;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const scale = event.deltaMode === 1 ? WHEEL_LINE : event.deltaMode === 2 ? win.innerHeight : 1;
      const pixels = event.deltaY * scale;
      if (pixels < 0 ? cellSize >= CELL_SIZE.max : cellSize <= CELL_SIZE.min) {
        wheeled = 0;
        return;
      }
      wheeled = Math.sign(wheeled) === -Math.sign(pixels) ? pixels : wheeled + pixels;
      const steps = Math.trunc(wheeled / WHEEL_STEP);
      wheeled -= steps * WHEEL_STEP;
      if (steps !== 0) zoomTo(cellSize - steps, event.clientX, event.clientY);
    },
    { passive: false },
  );
  /** The Dandiset the wheel zooms about, and where on its square: the same one until the pointer moves. */
  let anchor: { x: number; y: number; dandiset: number; into: number } | null = null;
  function zoomTo(size: number, pointerX: number, pointerY: number): void {
    const next = clampCellSize(size);
    const box = els.grid.querySelector(".jobs-plot")?.getBoundingClientRect();
    if (next === cellSize || box === undefined || drawn === null) return;
    const y = Math.max(0, pointerY - box.top);
    if (anchor?.x !== pointerX || anchor.y !== pointerY) {
      const { layout, count } = drawn;
      const band = Math.min(Math.floor(y / layout.cellHeight), layout.bands - 1);
      const along = Math.min(
        Math.floor((Math.max(0, pointerX - box.left) % layout.pitch) / layout.cellWidth),
        layout.across - 1,
      );
      const into = Math.min(1, (y - band * layout.cellHeight) / layout.cellHeight);
      anchor = { x: pointerX, y: pointerY, dandiset: Math.min(band * layout.across + along, count - 1), into };
    }
    cellSize = next;
    renderCellSize();
    saveCellSize();
    drawGrid();
    // The Dandiset moves to another band as the blocks hold more or fewer across: the page scrolls by as
    // much as it moved, to keep it under the pointer.
    const { layout } = drawn;
    win.scrollBy(0, (placeInBlock(anchor.dandiset, layout).band + anchor.into) * layout.cellHeight - y);
  }
  // The slider redraws the grid as it moves, and the size is kept once let go.
  createSettingsMenu(els.settingsBtn, els.settingsPanel, win.document);
  renderCellSize();
  els.cellSize.addEventListener("input", () => {
    const next = clampCellSize(Number(els.cellSize.value));
    if (next === cellSize) return;
    cellSize = next;
    renderCellSize();
    anchor = null;
    drawGrid();
  });
  els.cellSize.addEventListener("change", saveCellSize);
  els.retryBtn.addEventListener("click", () => void read());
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
  };
}
