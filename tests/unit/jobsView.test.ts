// @vitest-environment jsdom
// The Status tab's view against hand-built elements and a clock under the test's control: what it
// draws from the jobs, how it keeps its age by the second and reads the jobs again every minute,
// and what it says when they cannot be read.
import { throwingStorage } from "@brain-bbqs/test-utils/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SourceError, type FetchText } from "../../src/lib/fetchText";
import { MOCK_CLOCK, mockFiles } from "../../src/lib/mockData";
import { writeJobGridSettings } from "../../src/lib/jobGrid";
import { JOBS_KEY } from "../../src/lib/settings";
import { JOBS_URL } from "../../src/lib/sources";
import { el } from "../../src/ui/dom";
import { POLL_MS, createJobsView, describeJob, jobName, type JobsElements } from "../../src/ui/jobs";
import { createTooltip } from "../../src/ui/tooltip";
import { parseJobs } from "../../src/lib/jobs";
import type { StatusTabState } from "../../src/lib/pageState";

const MOCK_JOBS = mockFiles().get(JOBS_URL) ?? "";
const NOW = MOCK_CLOCK.now().getTime();
const clock = { now: () => new Date(Date.now()), locale: "en-US", timeZone: "UTC" };
/** The mock's succeeded jobs in each bin that has some, from 30 s to 1 min up to 3 to 4 h. */
const SUCCEEDED_COUNTS = ["2", "3", "2", "4", "2", "1", "1", "2", "2", "1", "1"];

function elements(): JobsElements {
  const els: JobsElements = {
    status: el("span"),
    loading: el("section"),
    error: el("div"),
    errorMessage: el("p"),
    retryBtn: el("button"),
    content: el("div"),
    range: { day: el("button"), week: el("button"), all: el("button") },
    search: el("input"),
    kpis: el("div"),
    note: el("p"),
    runtimes: el("div"),
    runtimesEmpty: el("p"),
    stateFilter: el("div"),
    settingsBtn: el("button"),
    settingsPanel: el("div"),
    cellSize: el("input"),
    cellSizeValue: el("output"),
    grid: el("div"),
    empty: el("p"),
    moreBtn: el("button"),
  };
  els.cellSize.type = "range";
  document.body.append(...Object.values(els).filter((node): node is HTMLElement => node instanceof HTMLElement));
  els.settingsPanel.append(els.cellSize, els.cellSizeValue);
  return els;
}

const cells = (els: JobsElements): HTMLAnchorElement[] => [
  ...els.grid.querySelectorAll<HTMLAnchorElement>(".job-cell"),
];
/** The square of a Dandiset's jobs of a day, found by what it says. */
const square = (els: JobsElements, dandisetId: string, day: string): HTMLAnchorElement | undefined =>
  cells(els).find((cell) => {
    const label = cell.getAttribute("aria-label") ?? "";
    return label.startsWith(`Dandiset ${dandisetId},`) && label.includes(`, ${day}:`);
  });
const tiles = (els: JobsElements): string[] =>
  [...els.kpis.querySelectorAll(".stat-tile")].map((tile) =>
    [...tile.children].map((part) => part.textContent?.trim()).join(" | "),
  );
const flush = (): Promise<void> => vi.advanceTimersByTimeAsync(0);

/** GitHub answering each read in turn, and every read after the last with the last answer. */
function serve(...answers: (string | Error)[]) {
  const fetch = vi.fn<FetchText>(() => {
    // The read being answered is already among the calls.
    const answer = answers[Math.min(fetch.mock.calls.length, answers.length) - 1];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  return fetch;
}

function jobsJson(jobs: object[], extra: object = {}): string {
  return JSON.stringify({ checked_at: "2000-01-02T04:03:00Z", repositories: 2, jobs, ...extra });
}

function rawJob(index: number, overrides: object = {}): object {
  return {
    dandiset_id: String(999001 + (index % 6)),
    run_id: index,
    run_number: index,
    status: "completed",
    conclusion: "success",
    created_at: new Date(NOW - (index + 1) * 60_000).toISOString(),
    started_at: new Date(NOW - (index + 1) * 60_000).toISOString(),
    completed_at: new Date(NOW - index * 60_000).toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Status tab", () => {
  it("reads the jobs when shown, then draws the totals, the run times and the grid", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    expect(els.loading.hidden).toBe(false);
    expect(els.content.hidden).toBe(true);
    await flush();

    expect(fetch).toHaveBeenCalledWith(JOBS_URL, { fresh: true });
    expect(els.loading.hidden).toBe(true);
    expect(els.content.hidden).toBe(false);
    expect(els.status.textContent).toBe("6 repositories checked 2 min ago");
    expect(els.status.title.replace(/\s/gu, " ")).toBe("Checked Jan 2, 2000, 4:03:00 AM UTC");
    expect(tiles(els)).toEqual([
      "Total jobs | 30",
      "Running | 2",
      "Queued | 2",
      "Succeeded | 21",
      "Failed | 4",
      "Cancelled | 1",
      "Median run time | 6 min 50 s",
      "Total run time | 18 h 21 min",
    ]);

    const runtimeRows = [...els.runtimes.querySelectorAll(".runtime-row")];
    expect(runtimeRows.map((row) => row.querySelector(".runtime-name")?.textContent)).toEqual([
      "Succeeded",
      "Failed",
      "Cancelled",
    ]);
    // Each row's figures, in the panel beside it, the median and the 90th percentile keyed by their lines.
    const figures = (row: Element): string[][] =>
      [...row.querySelectorAll(".runtime-stats dt")].map((term) => [
        term.textContent ?? "",
        term.nextElementSibling?.textContent ?? "",
      ]);
    expect(figures(runtimeRows[1])).toEqual([
      ["Jobs", "4"],
      ["Median", "33 min"],
      ["90th pct.", "4 h 1 min"],
      ["Longest", "5 h 30 min"],
    ]);
    expect([...runtimeRows[1].querySelectorAll(".runtime-stats .runtime-key")].map((key) => key.className)).toEqual([
      "runtime-key median",
      "runtime-key p90",
    ]);
    const markers = [...runtimeRows[1].querySelectorAll<HTMLElement>(".runtime-marker")];
    expect(markers.map((marker) => marker.className)).toEqual(["runtime-marker median", "runtime-marker p90"]);
    // 33 min falls in the 30 min to 1 h bin, the tenth of fifteen; 4 h 1 min just inside 4 to 5 h, the fourteenth.
    expect(Number.parseFloat(markers[0].style.left)).toBeCloseTo((100 * (9 + Math.log(33 / 30) / Math.log(2))) / 15, 1);
    expect(Number.parseFloat(markers[1].style.left)).toBeGreaterThan((100 * 13) / 15);
    expect([...runtimeRows[0].querySelectorAll(".runtime-count")].map((count) => count.textContent)).toEqual(
      SUCCEEDED_COUNTS,
    );
    expect(runtimeRows[0].querySelector(".runtime-plot")?.getAttribute("aria-label")).toMatch(
      /^Succeeded jobs by run time: 30 s to 1 min: 2, 1 to 2 min: 3, /,
    );
    // Every row has an axis of its own, naming each bin's end but the open-ended last's.
    expect(els.runtimes.querySelectorAll(".runtime-axis")).toHaveLength(3);
    expect(runtimeRows[0].querySelectorAll(".runtime-axis span")).toHaveLength(14);
    expect(els.runtimesEmpty.hidden).toBe(true);

    // A column per Dandiset, a row per day, the oldest at the bottom: the mock's 30 jobs fill 12 cells.
    expect(cells(els)).toHaveLength(12);
    const running = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    expect(running.className).toBe("job-cell job-running");
    expect(running.getAttribute("aria-label")).toBe(
      "Dandiset 999001, run 5, Jan 2: Running, 25 min ago queued, 1 min 8 s waited for a runner, 23 min 56 s running so far, and 1 earlier job",
    );
    expect(running.target).toBe("_blank");
    expect(running.href).toBe("https://github.com/dandi-validations/999001/actions/runs/9000026");
    // A block per day, the oldest on the left, 4 pixels apart, and every Dandiset a 6-pixel square in each,
    // by identifier (999001 the first), one across where the page is not laid out.
    expect([running.style.left, running.style.top, running.style.width, running.style.height]).toEqual([
      "11px",
      "1px",
      "5px",
      "5px",
    ]);
    const older = square(els, "999001", "Jan 1") as HTMLAnchorElement;
    expect([older.style.left, older.style.top]).toEqual(["1px", "1px"]);
    expect(square(els, "999006", "Jan 1")?.style.top).toBe("31px");
    expect(square(els, "999003", "Jan 2")?.getAttribute("aria-label")).toBe(
      "Dandiset 999003, run 5, Jan 2: Queued, 2 min ago queued, 2 min 26 s waiting for a runner",
    );
    expect(square(els, "999005", "Jan 2")?.getAttribute("aria-label")).toMatch(
      /: Failed at Validate Dandiset 999005, .* ran$/,
    );
    // The Dandisets are not named beside the grid: each square names its own. Blocks 10 pixels apart are
    // too near for a label each: only the first day is named.
    expect(els.grid.querySelector(".jobs-dandisets")).toBe(null);
    expect([...els.grid.querySelectorAll(".jobs-times span")].map((label) => label.textContent)).toEqual(["Jan 1"]);
    const plot = els.grid.querySelector<HTMLElement>(".jobs-plot");
    expect([plot?.style.width, plot?.style.height]).toEqual(["16px", "36px"]);
    expect(els.moreBtn.hidden).toBe(true);
    expect([...els.stateFilter.querySelectorAll(".chip")].map((chip) => [chip.textContent, chip.className])).toEqual([
      ["Running2", "chip"],
      ["Queued2", "chip"],
      ["Succeeded21", "chip"],
      ["Failed4", "chip"],
      ["Cancelled1", "chip"],
    ]);
    view.hide();
  });

  it("keeps the age of the jobs by the second, and reads them again every 5 minutes", async () => {
    const els = elements();
    const later = JSON.parse(MOCK_JOBS) as { checked_at: string };
    later.checked_at = "2000-01-02T04:05:30Z";
    const fetch = serve(MOCK_JOBS, JSON.stringify(later));
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(els.status.textContent).toBe("6 repositories checked 2 min ago");
    expect(fetch.mock.calls.length).toBe(1);

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetch.mock.calls.length).toBe(2);
    // Read 5 minutes and 5 seconds after the jobs that were listed at 4:05:30.
    expect(els.status.textContent).toBe("6 repositories checked 4 min ago");
    view.hide();
  });

  it("keeps the jobs it read when a later read fails, says so, and how old they are", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS, new SourceError("GitHub could not be reached."), MOCK_JOBS);
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetch.mock.calls.length).toBe(2);
    expect(els.content.hidden).toBe(false);
    expect(cells(els)).toHaveLength(12);
    expect(els.status.textContent).toBe("6 repositories checked 7 min ago · refresh failed");
    expect(els.status.classList.contains("err")).toBe(true);
    expect(els.status.title).toMatch(/\. GitHub could not be reached\.$/);

    // Hours later, the bar says how old the jobs are, as it does every second.
    vi.setSystemTime(NOW + 3 * 3600_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(els.status.textContent).toBe("6 repositories checked 3 h ago · refresh failed");

    els.retryBtn.click();
    await flush();
    expect(els.status.classList.contains("err")).toBe(false);
    view.hide();
  });

  it("stops reading and ticking once hidden, reads again when shown, and is shown only once", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    view.show();
    await flush();
    expect(fetch.mock.calls.length).toBe(1);
    view.hide();
    view.hide();
    await vi.advanceTimersByTimeAsync(3 * POLL_MS);
    expect(fetch.mock.calls.length).toBe(1);
    view.show();
    expect(cells(els)).toHaveLength(12);
    await flush();
    expect(fetch.mock.calls.length).toBe(2);
    view.hide();
  });

  it("reads nothing while the browser's tab is in the back, and at once when it comes to the front", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetch.mock.calls.length).toBe(1);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(fetch.mock.calls.length).toBe(2);
    view.hide();
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(fetch.mock.calls.length).toBe(2);
    hidden.mockRestore();
  });

  it("narrows the jobs to the last day, to a Dandiset and to the states picked", async () => {
    const els = elements();
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock);
    view.show();
    await flush();

    els.range.day.click();
    expect(els.range.day.getAttribute("aria-pressed")).toBe("true");
    expect(els.range.week.getAttribute("aria-pressed")).toBe("false");
    expect(tiles(els)[0]).toBe("Total jobs | 26");
    els.range.all.click();
    expect(els.range.all.getAttribute("aria-pressed")).toBe("true");
    expect(tiles(els)[0]).toBe("Total jobs | 30");
    els.range.week.click();
    expect(tiles(els)[0]).toBe("Total jobs | 30");

    els.search.value = "999005";
    els.search.dispatchEvent(new Event("input"));
    expect(tiles(els).slice(0, 2)).toEqual(["Total jobs | 4", "Running | 0"]);
    const running = els.stateFilter.querySelector<HTMLButtonElement>(".chip");
    expect(running?.classList.contains("none")).toBe(true);
    els.search.value = "";
    els.search.dispatchEvent(new Event("input"));

    const [, , succeeded, failed] = [...els.stateFilter.querySelectorAll<HTMLButtonElement>(".chip")];
    succeeded.click();
    expect(succeeded.getAttribute("aria-pressed")).toBe("false");
    // The 9 jobs left fill 7 squares.
    expect(cells(els)).toHaveLength(7);
    // The totals and the run times are of every job, whichever the grid shows.
    expect(tiles(els).slice(0, 4)).toEqual(["Total jobs | 30", "Running | 2", "Queued | 2", "Succeeded | 21"]);
    for (const chip of els.stateFilter.querySelectorAll<HTMLButtonElement>(".chip")) {
      if (chip !== succeeded) chip.click();
    }
    expect(els.empty.hidden).toBe(false);
    expect(els.empty.textContent).toBe("No job matches.");
    expect(cells(els)).toHaveLength(0);
    failed.click();
    // 999005's 4 failed jobs, on its 2 days.
    expect(cells(els)).toHaveLength(2);
    view.hide();
  });

  it("says when no job was queued or has ended in the time picked, and which repositories went unchecked", async () => {
    const els = elements();
    const queued = rawJob(0, { status: "queued", conclusion: null, started_at: null, completed_at: null });
    const old = rawJob(1, { created_at: "1999-12-20T00:00:00Z" });
    const view = createJobsView(
      els,
      serve(jobsJson([queued, old], { unchecked: ["999003", "999004"] })),
      createTooltip(el("div")),
      window,
      clock,
    );
    view.show();
    await flush();
    expect(els.note.hidden).toBe(false);
    expect(els.note.textContent).toBe(
      "The runs of 2 repositories could not be listed at the last check, so they show what was found before: 999003, 999004.",
    );
    // The tab opens on all time, which a job queued before the week is in.
    expect(els.range.all.getAttribute("aria-pressed")).toBe("true");
    expect(cells(els)).toHaveLength(2);
    expect(els.runtimesEmpty.hidden).toBe(true);
    els.range.week.click();
    expect(cells(els)).toHaveLength(1);
    expect(els.runtimesEmpty.hidden).toBe(false);
    expect(els.runtimesEmpty.textContent).toBe("No job has ended in this time.");
    expect(els.runtimes.children).toHaveLength(0);
    expect(tiles(els).slice(-2)).toEqual(["Median run time | –", "Total run time | 0 s"]);
    els.stateFilter.querySelector<HTMLButtonElement>(".chip:nth-child(2)")?.click();
    expect(els.empty.textContent).toBe("No job matches.");

    view.hide();
    const empty = elements();
    const none = createJobsView(empty, serve(jobsJson([])), createTooltip(el("div")), window, clock);
    none.show();
    await flush();
    expect(empty.empty.hidden).toBe(false);
    expect(empty.empty.textContent).toBe("No job was queued in this time.");
    expect(empty.note.hidden).toBe(true);
    expect(empty.status.textContent).toBe("2 repositories checked 2 min ago");
    none.hide();
  });

  it.each([
    [
      "not yet published",
      new SourceError("x answered 404.", 404),
      "The jobs could not be read. No jobs have been listed yet: the records' Watch jobs workflow publishes them.",
    ],
    [
      "unreachable",
      new SourceError("GitHub could not be reached."),
      "The jobs could not be read. GitHub could not be reached.",
    ],
    ["not JSON", "<html>", "The jobs could not be read. The list of jobs is not JSON."],
  ])("says when the jobs cannot be read (%s), and reads them again on asking", async (_, answer, message) => {
    const els = elements();
    const fetch = serve(answer, MOCK_JOBS);
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    expect(els.error.hidden).toBe(false);
    expect(els.content.hidden).toBe(true);
    expect(els.errorMessage.textContent).toBe(message);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(els.status.textContent).toBe("");
    els.retryBtn.click();
    await flush();
    expect(els.error.hidden).toBe(true);
    expect(els.content.hidden).toBe(false);
    view.hide();
  });

  it("reads once at a time, however often it is asked", async () => {
    const els = elements();
    let resolve: (text: string) => void = () => {};
    const fetch = vi.fn<FetchText>(() => new Promise<string>((done) => (resolve = done)));
    const view = createJobsView(els, fetch, createTooltip(el("div")), window, clock);
    view.show();
    els.retryBtn.click();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetch).toHaveBeenCalledTimes(1);
    resolve(MOCK_JOBS);
    await flush();
    els.retryBtn.click();
    expect(fetch).toHaveBeenCalledTimes(2);
    view.hide();
  });

  it("sizes the grid's squares to its width, and draws them again when the window is resized", async () => {
    const els = elements();
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    const plotSize = (): string[] => {
      const plot = els.grid.querySelector<HTMLElement>(".jobs-plot");
      return [plot?.style.width ?? "", plot?.style.height ?? ""];
    };
    expect(plotSize()).toEqual(["16px", "36px"]);
    // 2 days in 112 pixels, 24 kept for the labels either side: a block of 4 Dandisets across in each, 2
    // bands of them. In 58, the narrowest, a Dandiset 3 pixels wide in each. In much more, all 6 across.
    Object.defineProperty(els.grid, "clientWidth", { value: 112, configurable: true });
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(150);
    expect(plotSize()).toEqual(["52px", "12px"]);
    Object.defineProperty(els.grid, "clientWidth", { value: 58, configurable: true });
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(150);
    expect(plotSize()).toEqual(["10px", "36px"]);
    Object.defineProperty(els.grid, "clientWidth", { value: 2000, configurable: true });
    view.hide();
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(150);
    expect(plotSize()).toEqual(["10px", "36px"]);
    view.show();
    expect(plotSize()).toEqual(["76px", "6px"]);
    // Blocks 40 pixels apart: every other day is named, over the middle of its block.
    expect(
      [...els.grid.querySelectorAll<HTMLElement>(".jobs-times span")].map((label) => [
        label.textContent,
        label.style.left,
      ]),
    ).toEqual([["Jan 1", "18.5px"]]);
    view.hide();
  });

  it("shows every Dandiset over the latest 30 days, and 30 earlier days on each asking, until the range is picked again", async () => {
    const els = elements();
    // A job a day for 40 days, each of its own Dandiset, the latest queued now.
    const jobs = Array.from({ length: 40 }, (_, index) => ({
      ...rawJob(index),
      dandiset_id: String(999100 + index),
      created_at: new Date(NOW - index * 86_400_000).toISOString(),
    }));
    const view = createJobsView(els, serve(jobsJson(jobs)), createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    const plotSize = (): string | undefined => els.grid.querySelector<HTMLElement>(".jobs-plot")?.style.width;
    // Every Dandiset has its square in every block, but only the jobs of the latest 30 days are drawn.
    expect(els.grid.querySelector<HTMLElement>(".jobs-plot")?.style.height).toBe(`${40 * 6}px`);
    expect(cells(els)).toHaveLength(30);
    expect(plotSize()).toBe(`${30 * 10 - 4}px`);
    expect(els.moreBtn.hidden).toBe(false);
    expect(els.moreBtn.textContent).toBe("Show 10 earlier days");
    els.moreBtn.click();
    expect(cells(els)).toHaveLength(40);
    expect(plotSize()).toBe(`${40 * 10 - 4}px`);
    expect(els.moreBtn.hidden).toBe(true);
    els.range.all.click();
    expect(cells(els)).toHaveLength(30);
    view.hide();
  });

  it("pins a column of run times' tooltip open on a click or Enter, so that it can be copied, until let go", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const [first, second] = [...els.runtimes.querySelectorAll<HTMLElement>(".runtime-column[tabindex]")];
    const titleOf = (): string | null | undefined => tip.querySelector(".tooltip-title")?.textContent;
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(tip.hidden).toBe(false);
    expect(tip.classList.contains("pinned")).toBe(true);
    const pinned = titleOf();
    // Hovering, leaving or focusing another column, or scrolling, leaves the pinned tooltip be.
    first.dispatchEvent(new MouseEvent("pointerleave"));
    second.dispatchEvent(new MouseEvent("pointerenter"));
    second.dispatchEvent(new MouseEvent("pointermove"));
    second.dispatchEvent(new Event("focus"));
    second.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("scroll"));
    expect(tip.hidden).toBe(false);
    expect(titleOf()).toBe(pinned);
    // A click inside it, to select its text, keeps it; one on another column pins that one instead.
    tip.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(tip.hidden).toBe(false);
    second.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(titleOf()).not.toBe(pinned);
    // The same column clicked again, a click elsewhere, or Escape lets it go.
    second.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(tip.hidden).toBe(true);
    expect(tip.classList.contains("pinned")).toBe(false);
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(tip.classList.contains("pinned")).toBe(true);
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(tip.classList.contains("pinned")).toBe(true);
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(tip.hidden).toBe(true);
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(tip.hidden).toBe(true);
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(tip.hidden).toBe(true);
    // A pinned tooltip leaves the grid's squares be, and the tab's hiding lets it go.
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const square = cells(els)[0];
    square.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    square.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    square.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(titleOf()).toBe(pinned);
    view.hide();
    expect(tip.hidden).toBe(true);
  });

  it("names the Dandisets of a column of run times on hover: each with its run time, or as many as fit", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    // 20 jobs of 2 to 3 minutes, each a minute apart in when they were queued and a second in how long they ran.
    const jobs = Array.from({ length: 20 }, (_, index) => ({
      ...rawJob(index),
      dandiset_id: String(999200 + index),
      started_at: new Date(NOW - 3_600_000).toISOString(),
      completed_at: new Date(NOW - 3_600_000 + (130 + index) * 1000).toISOString(),
    }));
    const few = jobs.slice(0, 2);
    const view = createJobsView(els, serve(jobsJson(jobs), jobsJson(few)), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const column = (): HTMLElement =>
      [...els.runtimes.querySelectorAll<HTMLElement>(".runtime-column")].find(
        (each) => each.tabIndex === 0,
      ) as HTMLElement;
    column().dispatchEvent(new Event("focus"));
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Succeeded in 2 to 3 min");
    expect(tip.querySelectorAll(".tooltip-row")).toHaveLength(1);
    // The longest run first: 999219 ran 2 min 29 s.
    expect(tip.querySelector(".tooltip-note")?.textContent).toBe(
      "Dandisets 999219, 999218, 999217, 999216, 999215, 999214, 999213, 999212, 999211, 999210, 999209, 999208, and 8 more",
    );
    els.retryBtn.click();
    await flush();
    column().dispatchEvent(new Event("focus"));
    expect([...tip.querySelectorAll(".tooltip-row")].map((row) => row.textContent)).toEqual([
      "2of 2 · 100.0%",
      "2 min 11 sDandiset 999201",
      "2 min 10 sDandiset 999200",
    ]);
    expect(tip.querySelector(".tooltip-note")).toBeNull();
    view.hide();
  });

  it("links each Dandiset a column of run times names to its results, followed in place from the pinned tooltip", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const jobs = Array.from({ length: 20 }, (_, index) => ({
      ...rawJob(index),
      dandiset_id: String(999200 + index),
      started_at: new Date(NOW - 3_600_000).toISOString(),
      completed_at: new Date(NOW - 3_600_000 + (130 + index) * 1000).toISOString(),
    }));
    const open = vi.fn<(dandisetId: string) => void>();
    const links = { href: (id: string) => `?dandiset=${id}`, open };
    const view = createJobsView(
      els,
      serve(jobsJson(jobs), jobsJson(jobs.slice(0, 2))),
      createTooltip(tip),
      window,
      clock,
      () => {},
      links,
    );
    view.show();
    await flush();
    const column = (): HTMLElement =>
      [...els.runtimes.querySelectorAll<HTMLElement>(".runtime-column")].find(
        (each) => each.tabIndex === 0,
      ) as HTMLElement;
    column().click();
    const noteLinks = [...tip.querySelectorAll<HTMLAnchorElement>(".tooltip-note a.dandiset-link")];
    expect(noteLinks.map((link) => link.getAttribute("href"))).toEqual(
      Array.from({ length: 12 }, (_, index) => `?dandiset=${999219 - index}`),
    );
    expect(tip.querySelector(".tooltip-note")?.textContent).toBe(
      "Dandisets 999219, 999218, 999217, 999216, 999215, 999214, 999213, 999212, 999211, 999210, 999209, 999208, and 8 more",
    );
    noteLinks[1].click();
    expect(open).toHaveBeenCalledWith("999218", undefined);
    column().click();
    els.retryBtn.click();
    await flush();
    column().dispatchEvent(new Event("focus"));
    const rowLinks = [...tip.querySelectorAll<HTMLAnchorElement>(".tooltip-row a.dandiset-link")];
    expect(rowLinks.map((link) => link.textContent)).toEqual(["999201", "999200"]);
    view.hide();
  });

  it("names each run time's bin and count in the tooltip, on hover and on focus", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const columns = [...els.runtimes.querySelectorAll<HTMLElement>(".runtime-column")];
    // Only a column with jobs in it can be hovered or focused.
    const focusable = columns.filter((column) => column.tabIndex === 0);
    expect(focusable).toHaveLength(els.runtimes.querySelectorAll(".runtime-count").length);
    focusable[1].dispatchEvent(new Event("focus"));
    expect(tip.hidden).toBe(false);
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Succeeded in 1 to 2 min");
    expect(tip.querySelector(".tooltip-value")?.textContent).toBe("3");
    expect(tip.querySelector(".tooltip-label")?.textContent).toBe("of 21 · 14.3%");
    view.hide();
    expect(tip.hidden).toBe(true);
  });

  it("names a job, its state and its times in the tooltip, as they are when it is shown", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    vi.setSystemTime(NOW + 60_000);
    const first = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    const second = square(els, "999002", "Jan 2") as HTMLAnchorElement;
    first.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Dandiset 999001, run 5 · Jan 2");
    expect([...tip.querySelectorAll(".tooltip-row")].map((row) => row.textContent)).toEqual([
      "Running",
      "26 min agoqueued",
      "1 min 8 swaited for a runner",
      "24 min 56 srunning so far",
      "Succeededearlier, Dandiset 999001, run 5",
    ]);
    expect(tip.querySelector(".tooltip-note")?.textContent).toBe("Open the run on GitHub");
    expect(tip.querySelector(".tooltip-hint")?.textContent).toBe("Click the square to keep this open");
    first.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(tip.hidden).toBe(true);

    // One tooltip for every square: it follows the pointer from square to square, and hides off them.
    const pointer = (type: string, target: Element, related: Element | null): void => {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: related, clientX: 10, clientY: 10 }));
    };
    pointer("pointerover", first, null);
    expect(tip.hidden).toBe(false);
    pointer("pointermove", first, null);
    pointer("pointerout", first, second);
    pointer("pointerover", second, first);
    expect(tip.hidden).toBe(false);
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Dandiset 999002, run 5 · Jan 2");
    pointer("pointerout", second, els.grid);
    expect(tip.hidden).toBe(true);
    pointer("pointerover", els.grid, second);
    pointer("pointermove", els.grid, null);
    els.grid.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(tip.hidden).toBe(true);
    view.hide();
  });
});

describe("a square of the grid", () => {
  const RUN = "https://github.com/dandi-validations/999001/actions/runs/9000026";
  const click = (target: Element, init: MouseEventInit = {}): boolean =>
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, ...init }));

  it.each([
    ["a click", { detail: 1, clientX: 30, clientY: 40 }],
    ["Enter", { detail: 0 }],
  ])("keeps its tooltip open on %s, with links to its runs, until let go", async (_, init) => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const running = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    // A prevented click: the square's own link is not followed.
    expect(click(running, init)).toBe(false);
    expect(tip.classList.contains("pinned")).toBe(true);
    const runs = [...tip.querySelectorAll("a")].map((link) => link.href);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatch(/^https:\/\/github\.com\/dandi-validations\/999001\/actions\/runs\/\d+$/);
    expect(runs[1]).toBe(RUN);
    // Another square's hover leaves it be, and that square's click takes it over.
    const other = square(els, "999002", "Jan 2") as HTMLAnchorElement;
    other.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Dandiset 999001, run 5 · Jan 2");
    click(other);
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Dandiset 999002, run 5 · Jan 2");
    click(other);
    expect(tip.hidden).toBe(true);
    view.hide();
  });

  it("leaves a click meant for a new tab to the square's link, and one beside the squares alone", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const running = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    expect(running.href).toBe(RUN);
    expect(click(running, { ctrlKey: true })).toBe(true);
    expect(click(els.grid)).toBe(true);
    expect(tip.classList.contains("pinned")).toBe(false);
    view.hide();
  });

  it("lets go of its tooltip on a second click after the grid was drawn again under it", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    click(square(els, "999001", "Jan 2") as HTMLAnchorElement);
    const before = square(els, "999001", "Jan 2");
    await vi.advanceTimersByTimeAsync(POLL_MS);
    const after = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    expect(after).not.toBe(before);
    expect(tip.classList.contains("pinned")).toBe(true);
    click(after);
    expect(tip.hidden).toBe(true);
    view.hide();
  });

  it("takes the keyboard to the links of the tooltip it pins, and back once let go", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock);
    view.show();
    await flush();
    const running = square(els, "999001", "Jan 2") as HTMLAnchorElement;
    running.focus();
    click(running, { detail: 0 });
    expect(document.activeElement).toBe(tip.querySelector("a"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(tip.hidden).toBe(true);
    expect(document.activeElement).toBe(running);
    view.hide();
  });

  /** A view whose runs' tags are read when `answers` are settled, one for each time they are asked for. */
  async function tagged(...answers: ((runs: Map<string, string>) => Promise<void>)[]) {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const loadTags = vi.fn((runs: Map<string, string>) => (answers.shift() as (typeof answers)[number])(runs));
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(tip), window, clock, undefined, null, loadTags);
    view.show();
    await flush();
    const running = (): HTMLAnchorElement => square(els, "999001", "Jan 2") as HTMLAnchorElement;
    const point = (): boolean => running().dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    return { els, tip, loadTags, view, running, point };
  }

  it.each(["hovered", "pinned", "pinned by Enter"])(
    "names its run's capsule tag in the tooltip already %s when the tags come, and in its own name",
    async (how) => {
      let come = (): void => {};
      const { els, tip, loadTags, view, running, point } = await tagged(
        (runs) =>
          new Promise((resolve) => {
            come = () => {
              runs.set(RUN, "d1.0.0");
              resolve();
            };
          }),
      );
      expect(loadTags).not.toHaveBeenCalled();
      point();
      if (how !== "hovered") click(running(), { detail: how === "pinned" ? 1 : 0 });
      expect(tip.textContent).not.toContain("d1.0.0");
      come();
      await flush();
      expect(tip.textContent).toContain("d1.0.0tag");
      expect(tip.classList.contains("pinned")).toBe(how !== "hovered");
      expect(tip.contains(document.activeElement)).toBe(how === "pinned by Enter");
      expect(running().getAttribute("aria-label")).toContain("d1.0.0 tag");
      // A run the records do not name goes without.
      expect(square(els, "999002", "Jan 2")?.getAttribute("aria-label")).not.toContain(" tag");
      view.hide();
    },
  );

  it("reads the tags once for a listing of the jobs, and again at the next read of the jobs if some failed", async () => {
    const { loadTags, view, running, point } = await tagged(
      (runs) => {
        runs.set(RUN, "d1.0.0");
        return Promise.reject(new SourceError("down"));
      },
      () => Promise.resolve(),
    );
    point();
    point();
    await flush();
    point();
    expect(loadTags).toHaveBeenCalledTimes(1);
    expect(running().getAttribute("aria-label")).toContain("d1.0.0 tag");
    for (let polls = 0; polls < 2; polls += 1) {
      await vi.advanceTimersByTimeAsync(POLL_MS);
      point();
      await flush();
      expect(loadTags).toHaveBeenCalledTimes(2);
    }
    expect(running().getAttribute("aria-label")).toContain("d1.0.0 tag");
    view.hide();
  });

  it("leaves a tooltip pinned to a square drawn anew since as it was when the tags come", async () => {
    let come = (): void => {};
    const { tip, view, running, point } = await tagged(
      (runs) =>
        new Promise((resolve) => {
          come = () => {
            runs.set(RUN, "d1.0.0");
            resolve();
          };
        }),
    );
    point();
    click(running());
    await vi.advanceTimersByTimeAsync(POLL_MS);
    come();
    await flush();
    expect(tip.classList.contains("pinned")).toBe(true);
    expect(tip.textContent).not.toContain("d1.0.0");
    view.hide();
  });
});

describe("the gear", () => {
  const size = (els: JobsElements): string | undefined => square(els, "999001", "Jan 2")?.style.height;
  const slide = (els: JobsElements, value: number, settle = true): void => {
    els.cellSize.value = String(value);
    els.cellSize.dispatchEvent(new Event("input"));
    if (settle) els.cellSize.dispatchEvent(new Event("change"));
  };

  it("drops the settings down, and folds them away on a click elsewhere or on Escape", async () => {
    const els = elements();
    createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock).show();
    await flush();
    expect(els.settingsPanel.hidden).toBe(true);
    els.settingsBtn.click();
    expect(els.settingsPanel.hidden).toBe(false);
    expect(els.settingsBtn.getAttribute("aria-expanded")).toBe("true");
    els.cellSize.click();
    expect(els.settingsPanel.hidden).toBe(false);
    els.grid.click();
    expect(els.settingsPanel.hidden).toBe(true);
    els.settingsBtn.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(els.settingsPanel.hidden).toBe(true);
    expect(document.activeElement).toBe(els.settingsBtn);
  });

  it("sizes the grid's squares with its slider, from 3 to 16 pixels, keeping the size once let go", async () => {
    const els = elements();
    createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock).show();
    await flush();
    expect([els.cellSize.min, els.cellSize.max, els.cellSize.step]).toEqual(["3", "16", "1"]);
    expect(els.cellSize.value).toBe("6");
    expect(els.cellSizeValue.textContent).toBe("6 px");
    expect(size(els)).toBe("5px");
    // The squares follow the slider as it moves; the size is kept only once it is let go.
    slide(els, 12, false);
    expect(size(els)).toBe("11px");
    expect(els.cellSizeValue.textContent).toBe("12 px");
    expect(localStorage.getItem(JOBS_KEY)).toBe(null);
    els.cellSize.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(JOBS_KEY)).toBe(writeJobGridSettings({ cellSize: 12 }));
    // The same size again draws nothing anew.
    const before = els.grid.querySelector(".jobs-plot");
    slide(els, 12);
    expect(els.grid.querySelector(".jobs-plot")).toBe(before);
  });

  it("opens at the size kept from the last visit", async () => {
    localStorage.setItem(JOBS_KEY, writeJobGridSettings({ cellSize: 10 }));
    const els = elements();
    createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock).show();
    await flush();
    expect(els.cellSize.value).toBe("10");
    expect(els.cellSizeValue.textContent).toBe("10 px");
    expect(size(els)).toBe("9px");
  });

  describe("where the browser refuses its storage", () => {
    let restore: () => void;
    beforeEach(() => {
      restore = throwingStorage();
    });
    afterEach(() => restore());

    it("opens at the first size, and keeps the size for the visit alone", async () => {
      const els = elements();
      createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock).show();
      await flush();
      expect(els.cellSize.value).toBe("6");
      slide(els, 9);
      expect(size(els)).toBe("8px");
    });
  });
});

describe("the tab's state, as its URL holds it", () => {
  const chips = (els: JobsElements): string[] =>
    [...els.stateFilter.querySelectorAll(".chip")].map((chip) => chip.getAttribute("aria-pressed") ?? "");

  it("starts on all time, every state, the cell size kept and the latest 30 blocks", () => {
    localStorage.setItem(JOBS_KEY, writeJobGridSettings({ cellSize: 9 }));
    const view = createJobsView(elements(), serve(MOCK_JOBS), createTooltip(el("div")), window, clock);
    expect(view.keptCellSize).toBe(9);
    expect(view.state).toEqual({
      range: "all",
      query: "",
      states: new Set(["running", "queued", "succeeded", "failed", "cancelled"]),
      cellSize: 9,
      shown: 30,
    });
  });

  it("sets up as a URL says, keeping none of it and telling of nothing, and redraws once shown", async () => {
    const els = elements();
    const onChange = vi.fn();
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock, onChange);
    const state: StatusTabState = {
      range: "day",
      query: "999005",
      states: new Set(["failed"]),
      cellSize: 12,
      shown: 60,
    };
    view.set(state);
    expect(els.range.day.getAttribute("aria-pressed")).toBe("true");
    expect(els.search.value).toBe("999005");
    expect(chips(els)).toEqual(["false", "false", "false", "true", "false"]);
    expect(els.cellSize.value).toBe("12");
    expect(els.cellSizeValue.textContent).toBe("12 px");
    view.show();
    await flush();
    expect(tiles(els)[0]).toBe("Total jobs | 4");
    expect(els.grid.querySelector<HTMLElement>(".jobs-plot")?.style.getPropertyValue("--row")).toBe("12px");
    expect(view.state).toEqual(state);
    // Set again while shown, it redraws at once.
    view.set({ ...state, range: "all", query: "" });
    expect(tiles(els)[0]).toBe("Total jobs | 30");
    expect(onChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(JOBS_KEY)).toBe(null);
    expect(view.keptCellSize).toBe(6);
    view.hide();
  });

  it("leaves a search as typed where the URL has it without spaces at its ends", () => {
    const els = elements();
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock);
    els.search.value = "999005 ";
    els.search.dispatchEvent(new Event("input"));
    view.set({ ...view.state, query: "999005" });
    expect(els.search.value).toBe("999005 ");
  });

  it("tells of each change a person makes, typing or not", async () => {
    const els = elements();
    const onChange = vi.fn();
    const view = createJobsView(els, serve(MOCK_JOBS), createTooltip(el("div")), window, clock, onChange);
    view.show();
    await flush();
    els.range.week.click();
    els.search.value = "9";
    els.search.dispatchEvent(new Event("input"));
    els.stateFilter.querySelector<HTMLButtonElement>(".chip")?.click();
    els.moreBtn.click();
    els.cellSize.value = "10";
    els.cellSize.dispatchEvent(new Event("input"));
    els.cellSize.dispatchEvent(new Event("change"));
    expect(onChange.mock.calls).toEqual([[false], [true], [false], [false], [false]]);
    expect(view.state).toMatchObject({ range: "week", query: "9", cellSize: 10, shown: 60 });
    expect(view.state.states.has("running")).toBe(false);
    expect(view.keptCellSize).toBe(10);
    view.hide();
  });
});

describe("naming and describing a job", () => {
  it("names its Dandiset, its run and an attempt past the first", () => {
    const [first, second] = parseJobs(jobsJson([rawJob(3), rawJob(4, { run_number: null, run_attempt: 2 })])).jobs;
    expect(jobName(first)).toBe("Dandiset 999004, run 3");
    expect(jobName(second)).toBe("Dandiset 999005, attempt 2");
  });

  it("says where a job failed and how long it ran, and leaves out what a job has yet to do", () => {
    const now = new Date(NOW);
    const [timedOut, queued, cancelled] = parseJobs(
      jobsJson([
        rawJob(0, { conclusion: "timed_out", failed_step: "Validate Dandiset 999001" }),
        rawJob(1, { status: "queued", conclusion: null, started_at: null, completed_at: null }),
        rawJob(2, { conclusion: "cancelled", started_at: null }),
      ]),
    ).jobs;
    expect(describeJob(timedOut, now)).toEqual([
      { key: "job-failed", value: "Failed", label: "at Validate Dandiset 999001" },
      { value: "1 min ago", label: "queued" },
      { value: "0 s", label: "waited for a runner" },
      { value: "1 min", label: "ran" },
    ]);
    expect(describeJob(queued, now).map((row) => row.label)).toEqual(["", "queued", "waiting for a runner"]);
    expect(describeJob(cancelled, now).map((row) => row.label)).toEqual(["", "queued"]);
  });
});
