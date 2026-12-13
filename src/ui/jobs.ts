// The Status tab: every job of the Validate workflow of every Dandiset repository, as DANDI Compute's
// Status page shows its queue. The jobs are read from the records' jobs.json, which their Watch
// jobs workflow replaces every few minutes, and read again every minute while the tab is open; what
// runs or waits now counts up by the second in between.
import { SourceError, type FetchText } from "../lib/fetchText";
import { formatAge, formatCount, formatDuration, formatMoment, formatPercent, plural, type Clock } from "../lib/format";
import {
  JOB_STATES,
  JOB_STATE_DESCRIPTIONS,
  JOB_STATE_LABELS,
  RUNTIME_BINS,
  countStates,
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
import { dandisetLink, type DandisetLinks } from "./commonIssues";
import { clear, el, externalLink, labelColumns } from "./dom";
import { statTile, swatch } from "./marks";
import type { Tooltip } from "./tooltip";

/** How often the open tab reads the jobs again. GitHub's own copy is at most five minutes old. */
export const POLL_MS = 60_000;
const TICK_MS = 1_000;
const ROWS_SHOWN = 50;
/** The tallest bar of a distribution, in pixels: every other bar of its row is drawn to its scale. */
const BAR_HEIGHT = 64;

export type JobsRange = "day" | "week";
const RANGE_HOURS: Record<JobsRange, number> = { day: 24, week: 24 * 7 };

export interface JobsElements {
  live: HTMLSpanElement;
  status: HTMLSpanElement;
  refreshBtn: HTMLButtonElement;
  refreshLabel: HTMLSpanElement;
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
  table: HTMLTableElement;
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

/** A job's state as a colored key and its name, with what GitHub said of the run on hover. */
export function jobStateTag(job: Job): HTMLSpanElement {
  const tag = el("span", `status-tag ${jobStateClass(job.state)}`, swatch(jobStateClass(job.state)));
  tag.append(JOB_STATE_LABELS[job.state]);
  const github = job.conclusion === null ? job.status : `${job.status}, ${job.conclusion}`;
  tag.title = `${JOB_STATE_DESCRIPTIONS[job.state]} GitHub: ${github.replace(/_/g, " ")}.`;
  return tag;
}

function describeFailure(error: unknown): string {
  if (error instanceof SourceError && error.notFound) {
    return "No jobs have been listed yet: the records' Watch jobs workflow publishes them.";
  }
  return error instanceof Error ? error.message : String(error);
}

/** A tile of the totals, keyed by its state's color. */
function stateTile(state: JobState, value: number, sub?: string): HTMLElement {
  const tile = statTile(JOB_STATE_LABELS[state], formatCount(value), sub);
  tile.querySelector(".stat-label")?.prepend(swatch(jobStateClass(state)));
  tile.title = JOB_STATE_DESCRIPTIONS[state];
  return tile;
}

export function createJobsView(
  els: JobsElements,
  fetchText: FetchText,
  links: DandisetLinks,
  tooltip: Tooltip,
  win: Window = window,
  clock: Clock = {},
): JobsView {
  let snapshot: JobsSnapshot | null = null;
  /** The message of the last read that failed, while the jobs read before it are still shown. */
  let failure: string | null = null;
  let reading = false;
  let visible = false;
  let range: JobsRange = "week";
  let query = "";
  let rowsShown = ROWS_SHOWN;
  const shownStates = new Set<JobState>(JOB_STATES);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tickTimer: ReturnType<typeof setInterval> | undefined;
  /** What counts up by the second: each cell, and how to say its value now. */
  let ticking: { node: HTMLElement; text: (now: Date) => string }[] = [];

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
      ? "The jobs were last listed more than 20 minutes ago: the Watch jobs workflow may have fallen behind."
      : "The Watch jobs workflow lists the jobs every 5 minutes, and this page reads them every minute.";
    const age = formatAge((at.getTime() - snapshot.checkedAt.getTime()) / 1000);
    const repositories = plural(snapshot.repositories, "repository", "repositories");
    els.status.textContent = `${repositories} checked ${age}${failure === null ? "" : " · refresh failed"}`;
    els.status.title = `Checked ${formatMoment(snapshot.checkedAt, clock)}${failure === null ? "" : `. ${failure}`}`;
    els.status.classList.toggle("err", failure !== null);
  }

  function tick(): void {
    const at = now();
    renderBar(at);
    for (const cell of ticking) cell.node.textContent = cell.text(at);
  }

  // -------------------------------------------------------------------------------------------
  // The totals and the distribution of run times
  // -------------------------------------------------------------------------------------------

  function renderKpis(jobs: readonly Job[], counts: JobStateCounts): void {
    clear(els.kpis);
    const ended = counts.succeeded + counts.failed + counts.cancelled;
    const share = (value: number): string | undefined =>
      ended > 0 ? `${formatPercent(value, ended)} of ended` : undefined;
    const times = endedRunTimes(jobs);
    const median = quantile(times, 0.5);
    const p90 = quantile(times, 0.9);
    els.kpis.append(
      stateTile("running", counts.running),
      stateTile("queued", counts.queued),
      stateTile("succeeded", counts.succeeded, share(counts.succeeded)),
      stateTile("failed", counts.failed, share(counts.failed)),
      stateTile("cancelled", counts.cancelled),
      statTile(
        "Median run time",
        median === null ? "–" : formatDuration(median),
        p90 === null ? undefined : `90th percentile ${formatDuration(p90)}`,
      ),
    );
  }

  function runtimeRow(distribution: RuntimeDistribution): HTMLElement {
    const label = JOB_STATE_LABELS[distribution.state];
    const cls = jobStateClass(distribution.state);
    const peak = Math.max(...distribution.counts);
    const peakBin = distribution.counts.indexOf(peak);
    const plot = el("div", "runtime-plot");
    plot.setAttribute("role", "img");
    const described = RUNTIME_BINS.flatMap((bin, index) =>
      distribution.counts[index] > 0 ? [`${bin.label.toLowerCase()}: ${formatCount(distribution.counts[index])}`] : [],
    );
    plot.setAttribute("aria-label", `${label} jobs by run time: ${described.join(", ")}`);
    RUNTIME_BINS.forEach((bin, index) => {
      const value = distribution.counts[index];
      const column = el("div", "runtime-column");
      if (index === peakBin) column.append(el("span", "runtime-peak", formatCount(value)));
      if (value > 0) {
        const bar = el("span", `runtime-bar ${cls}`);
        bar.style.height = `${Math.max(2, Math.round((BAR_HEIGHT * value) / peak))}px`;
        column.append(bar);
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
    const stats = `${plural(distribution.jobs, "job")} · median ${formatDuration(distribution.median)} · 90th percentile ${formatDuration(distribution.p90)} · longest ${formatDuration(distribution.longest)}`;
    return el(
      "div",
      "runtime-row",
      el("div", "runtime-head", el("span", "runtime-name", swatch(cls), label), el("span", "runtime-stats", stats)),
      plot,
    );
  }

  function renderRuntimes(jobs: readonly Job[]): void {
    clear(els.runtimes);
    const distributions = runtimeDistributions(jobs);
    els.runtimesEmpty.hidden = distributions.length > 0;
    els.runtimesEmpty.textContent = "No job has ended in this time.";
    if (distributions.length === 0) return;
    els.runtimes.append(...distributions.map(runtimeRow));
    // The last bin is open-ended, so the edges are one fewer than the bins.
    const edges = RUNTIME_BINS.filter((bin) => bin.edge !== "").map((bin) => el("span", null, bin.edge));
    const axis = el("div", "runtime-axis", ...edges);
    axis.setAttribute("aria-hidden", "true");
    els.runtimes.append(axis);
  }

  // -------------------------------------------------------------------------------------------
  // The table of jobs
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
      rowsShown = ROWS_SHOWN;
      draw();
    });
    stateToggles.set(state, { button, count });
    els.stateFilter.append(button);
  }

  /** A cell that counts up by the second, as long as the job runs or waits. */
  function liveCell(cls: string, text: (now: Date) => string, sub?: string): HTMLTableCellElement {
    const value = el("span", "live-value", text(now()));
    ticking.push({ node: value, text });
    return el("td", cls, value, sub ? el("span", "cell-sub", sub) : null);
  }

  function queuedCell(job: Job): HTMLTableCellElement {
    const cell = liveCell("num", (at) => formatAge((at.getTime() - job.createdAt.getTime()) / 1000));
    cell.title = formatMoment(job.createdAt, clock);
    return cell;
  }

  function waitCell(job: Job): HTMLTableCellElement {
    if (job.state === "queued") return liveCell("num", (at) => formatDuration(elapsed(job, at) ?? 0), "waiting");
    const wait = waitTime(job);
    return el("td", wait === null ? "num none" : "num", wait === null ? "–" : formatDuration(wait));
  }

  function runTimeCell(job: Job): HTMLTableCellElement {
    if (job.state === "running") return liveCell("num", (at) => formatDuration(elapsed(job, at) ?? 0), "so far");
    const time = runTime(job);
    return el("td", time === null ? "num none" : "num", time === null ? "–" : formatDuration(time));
  }

  function statusCell(job: Job): HTMLTableCellElement {
    return el(
      "td",
      "state-cell",
      jobStateTag(job),
      job.failedStep === null ? null : el("span", "cell-sub", `at ${job.failedStep}`),
    );
  }

  function runCell(job: Job): HTMLTableCellElement {
    const name = job.runNumber === null ? "Run" : `Run ${job.runNumber}`;
    const link = externalLink(runUrl(job.dandisetId, job.runId, job.attempt), `${name} ↗`, "run-link");
    link.title = "This run on GitHub Actions, with its logs";
    return el("td", null, link, job.attempt > 1 ? el("span", "cell-sub", `attempt ${job.attempt}`) : null);
  }

  function rowOf(job: Job): HTMLTableRowElement {
    return el(
      "tr",
      null,
      el("td", "dandiset-cell", dandisetLink(links, job.dandisetId)),
      statusCell(job),
      queuedCell(job),
      waitCell(job),
      runTimeCell(job),
      runCell(job),
    );
  }

  const COLUMNS = ["Dandiset", "Status", "Queued", "Wait", "Run time", "Run"];

  function renderTable(jobs: readonly Job[], counts: JobStateCounts): void {
    for (const [state, toggle] of stateToggles) {
      toggle.count.textContent = formatCount(counts[state]);
      toggle.button.classList.toggle("none", counts[state] === 0);
    }
    const shown = orderJobs(jobs.filter((job) => shownStates.has(job.state)));
    els.count.textContent = plural(shown.length, "job");
    clear(els.table);
    ticking = [];
    els.empty.hidden = shown.length > 0;
    els.empty.textContent = jobs.length === 0 ? "No job was queued in this time." : "No job matches.";
    els.moreBtn.hidden = shown.length <= rowsShown;
    els.moreBtn.textContent = `Show all ${plural(shown.length, "job")}`;
    if (shown.length === 0) return;
    const head = el("tr", null, ...COLUMNS.map((label) => el("th", null, label)));
    for (const th of head.children) (th as HTMLTableCellElement).scope = "col";
    els.table.append(el("thead", null, head), el("tbody", null, ...shown.slice(0, rowsShown).map(rowOf)));
    labelColumns(els.table);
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
    renderTable(jobs, counts);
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
    els.refreshBtn.disabled = true;
    els.refreshLabel.textContent = "Refreshing…";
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
      els.refreshBtn.disabled = false;
      els.refreshLabel.textContent = "Refresh";
    }
  }

  function poll(): void {
    if (!win.document.hidden) void read();
  }

  // -------------------------------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------------------------------

  for (const [name, button] of Object.entries(els.range) as [JobsRange, HTMLButtonElement][]) {
    button.addEventListener("click", () => {
      range = name;
      for (const [other, otherButton] of Object.entries(els.range)) {
        otherButton.setAttribute("aria-pressed", String(other === name));
      }
      rowsShown = ROWS_SHOWN;
      draw();
    });
  }
  els.search.addEventListener("input", () => {
    query = els.search.value;
    rowsShown = ROWS_SHOWN;
    draw();
  });
  els.moreBtn.addEventListener("click", () => {
    rowsShown = Infinity;
    draw();
  });
  els.refreshBtn.addEventListener("click", () => void read());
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
