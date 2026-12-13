// The Status tab: every job of the Validate workflow of every Dandiset repository, as DANDI Compute's
// Status page shows its queue, each a square of a grid. The jobs are read from the records'
// jobs.json, which their Watch jobs workflow replaces every hour, and read again every 5 minutes
// while the tab is open.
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
  isStale,
  matchesJob,
  endedRunTimes,
  orderJobs,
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
import { JOBS_URL, runUrl } from "../lib/sources";
import { clear, el, externalLink } from "./dom";
import { statTile, swatch } from "./marks";
import type { Tooltip, TooltipContent, TooltipRow } from "./tooltip";

/** How often the open tab reads the jobs again, which GitHub keeps a copy of for five minutes. */
export const POLL_MS = 5 * 60_000;
const TICK_MS = 1_000;
/** The tallest bar of a distribution, in pixels: every other bar of its row is drawn to its scale. */
const BAR_HEIGHT = 72;

export type JobsRange = "day" | "week" | "all";
const RANGE_HOURS: Record<JobsRange, number> = { day: 24, week: 24 * 7, all: Infinity };

export interface JobsElements {
  live: HTMLSpanElement;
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
  count: HTMLSpanElement;
  stateFilter: HTMLDivElement;
  grid: HTMLDivElement;
  empty: HTMLParagraphElement;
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
  const shownStates = new Set<JobState>(JOB_STATES);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tickTimer: ReturnType<typeof setInterval> | undefined;

  const now = (): Date => clock.now?.() ?? new Date();

  // -------------------------------------------------------------------------------------------
  // The bar over the tab: whether the jobs are live, and when they were listed
  // -------------------------------------------------------------------------------------------

  function renderBar(at: Date): void {
    if (snapshot === null) {
      els.live.hidden = true;
      els.status.textContent = "";
      return;
    }
    const stale = isStale(snapshot, at);
    els.live.hidden = false;
    els.live.className = `live-badge ${stale ? "stale" : "live"}`;
    els.live.textContent = stale ? "Stale" : "Live";
    els.live.title = stale
      ? "The jobs were last listed more than 2 hours ago: the Watch jobs workflow may have fallen behind."
      : "The Watch jobs workflow lists the jobs every hour, and this page reads them every 5 minutes.";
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
    const p90 = quantile(times, 0.9);
    els.kpis.append(
      stateTile("running", counts.running),
      stateTile("queued", counts.queued),
      stateTile("succeeded", counts.succeeded),
      stateTile("failed", counts.failed),
      stateTile("cancelled", counts.cancelled),
      statTile(
        "Median run time",
        median === null ? "–" : formatDuration(median),
        p90 === null ? undefined : `90th percentile ${formatDuration(p90)}`,
      ),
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
    RUNTIME_BINS.forEach((bin, index) => {
      const value = distribution.counts[index];
      const column = el("div", "runtime-column");
      if (value > 0) {
        const bar = el("span", `runtime-bar ${cls}`);
        bar.style.height = `${Math.max(2, Math.round((BAR_HEIGHT * value) / peak))}px`;
        column.append(el("span", "runtime-count", formatCount(value)), bar);
        column.tabIndex = 0;
        tooltip.bind(column, () => ({
          title: `${label} in ${bin.label.toLowerCase()}`,
          rows: [
            {
              key: cls,
              value: formatCount(value),
              label: `of ${formatCount(distribution.jobs)} · ${formatPercent(value, distribution.jobs)}`,
            },
          ],
        }));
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

  /** The job of each square, for the one tooltip the grid's squares share. */
  let cellJobs = new WeakMap<Element, Job>();
  tooltip.delegate(
    els.grid,
    (target) => target.closest<HTMLElement>(".job-cell"),
    (cell): TooltipContent => {
      const job = cellJobs.get(cell) as Job;
      return { title: jobName(job), rows: describeJob(job, now()), note: "Opens the run on GitHub" };
    },
  );

  /** A job as a square in its state's color and mark, opening its run on GitHub. */
  function cellOf(job: Job): HTMLAnchorElement {
    const cell = externalLink(
      runUrl(job.dandisetId, job.runId, job.attempt),
      "",
      `job-cell ${jobStateClass(job.state)}`,
    );
    const said = describeJob(job, now())
      .map((row) => `${row.value} ${row.label}`.trim())
      .join(", ");
    cell.setAttribute("aria-label", `${jobName(job)}: ${said}`);
    cell.setAttribute("role", "listitem");
    cellJobs.set(cell, job);
    return cell;
  }

  function renderGrid(jobs: readonly Job[], counts: JobStateCounts): void {
    for (const [state, toggle] of stateToggles) {
      toggle.count.textContent = formatCount(counts[state]);
      toggle.button.classList.toggle("none", counts[state] === 0);
    }
    const shown = orderJobs(jobs.filter((job) => shownStates.has(job.state)));
    els.count.textContent = plural(shown.length, "job");
    cellJobs = new WeakMap();
    els.grid.replaceChildren(...shown.map(cellOf));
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

  function draw(): void {
    if (snapshot === null) return;
    const at = now();
    const jobs = snapshot.jobs.filter((job) => inWindow(job, at, RANGE_HOURS[range]) && matchesJob(job, query));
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
      draw();
    });
  }
  els.search.addEventListener("input", () => {
    query = els.search.value;
    draw();
  });
  els.retryBtn.addEventListener("click", () => void read());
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
