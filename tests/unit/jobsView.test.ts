// @vitest-environment jsdom
// The Status tab's view against hand-built elements and a clock under the test's control: what it
// draws from the jobs, how it counts up by the second and reads the jobs again every minute, and
// what it says when they cannot be read.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SourceError, type FetchText } from "../../src/lib/fetchText";
import { MOCK_CLOCK, mockFiles } from "../../src/lib/mockData";
import { JOBS_URL } from "../../src/lib/sources";
import type { DandisetLinks } from "../../src/ui/commonIssues";
import { el } from "../../src/ui/dom";
import { POLL_MS, createJobsView, jobStateTag, type JobsElements } from "../../src/ui/jobs";
import { createTooltip } from "../../src/ui/tooltip";
import { parseJobs } from "../../src/lib/jobs";

const MOCK_JOBS = mockFiles().get(JOBS_URL) ?? "";
const NOW = MOCK_CLOCK.now().getTime();
const clock = { now: () => new Date(Date.now()), locale: "en-US", timeZone: "UTC" };
const links: DandisetLinks = { href: (id) => `?dandiset=${id}`, open: vi.fn() };

function elements(): JobsElements {
  const els: JobsElements = {
    live: el("span"),
    status: el("span"),
    refreshBtn: el("button"),
    refreshLabel: el("span"),
    loading: el("section"),
    error: el("div"),
    errorMessage: el("p"),
    retryBtn: el("button"),
    content: el("div"),
    range: { day: el("button"), week: el("button") },
    search: el("input"),
    kpis: el("div"),
    note: el("p"),
    runtimes: el("div"),
    runtimesEmpty: el("p"),
    count: el("span"),
    stateFilter: el("div"),
    table: el("table"),
    empty: el("p"),
    moreBtn: el("button"),
  };
  document.body.append(...Object.values(els).filter((node): node is HTMLElement => node instanceof HTMLElement));
  return els;
}

const rows = (els: JobsElements): HTMLTableRowElement[] => [
  ...els.table.querySelectorAll<HTMLTableRowElement>("tbody tr"),
];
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
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Status tab", () => {
  it("reads the jobs when shown, then draws the totals, the run times and the table", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    expect(els.loading.hidden).toBe(false);
    expect(els.content.hidden).toBe(true);
    expect(els.refreshLabel.textContent).toBe("Refreshing…");
    await flush();

    expect(fetch).toHaveBeenCalledWith(JOBS_URL, { fresh: true });
    expect(els.loading.hidden).toBe(true);
    expect(els.content.hidden).toBe(false);
    expect(els.refreshLabel.textContent).toBe("Refresh");
    expect(els.live.textContent).toBe("Live");
    expect(els.live.className).toBe("live-badge live");
    expect(els.status.textContent).toBe("6 repositories checked 2 min ago");
    expect(els.status.title.replace(/\s/gu, " ")).toBe("Checked Jan 2, 2000, 4:03:00 AM UTC");
    expect(tiles(els)).toEqual([
      "Running | 2",
      "Queued | 2",
      "Succeeded | 21 | 80.8% of ended",
      "Failed | 4 | 15.4% of ended",
      "Cancelled | 1",
      "Median run time | 6 min 50 s | 90th percentile 2 h 9 min",
    ]);

    const runtimeRows = [...els.runtimes.querySelectorAll(".runtime-row")];
    expect(runtimeRows.map((row) => row.querySelector(".runtime-name")?.textContent)).toEqual([
      "Succeeded",
      "Failed",
      "Cancelled",
    ]);
    expect(runtimeRows[1].querySelector(".runtime-stats")?.textContent).toBe(
      "4 jobs · median 33 min · 90th percentile 4 h 1 min · longest 5 h 30 min",
    );
    expect(runtimeRows[0].querySelector(".runtime-peak")?.textContent).toBe("6");
    expect(runtimeRows[0].querySelector(".runtime-plot")?.getAttribute("aria-label")).toMatch(
      /^Succeeded jobs by run time: under 1 min: 2, 1 to 2 min: 3, 2 to 5 min: 6,/,
    );
    expect(els.runtimes.querySelectorAll(".runtime-axis span")).toHaveLength(11);
    expect(els.runtimesEmpty.hidden).toBe(true);

    expect(els.count.textContent).toBe("30 jobs");
    const [first, second, third] = rows(els);
    expect(first.querySelector(".dandiset-link")?.textContent).toBe("999001");
    expect(first.querySelector(".status-tag")?.textContent).toBe("Running");
    expect([...first.cells].map((cell) => cell.dataset.label)).toEqual([
      "Dandiset",
      "Status",
      "Queued",
      "Wait",
      "Run time",
      "Run",
    ]);
    expect(first.cells[4].textContent).toBe("23 min 56 sso far");
    expect(third.cells[3].textContent).toBe("2 min 26 swaiting");
    expect(third.cells[4].textContent).toBe("–");
    expect(second.querySelector<HTMLAnchorElement>(".run-link")?.href).toBe(
      "https://github.com/dandi-validations/999002/actions/runs/9000027",
    );
    const failed = rows(els).find((row) => row.querySelector(".status-tag")?.textContent === "Failed");
    expect(failed?.querySelector(".state-cell .cell-sub")?.textContent).toBe("at Validate Dandiset 999005");
    const retried = rows(els).find((row) => row.textContent?.includes("attempt 2"));
    expect(retried?.querySelector<HTMLAnchorElement>(".run-link")?.href).toMatch(/\/attempts\/2$/);
    expect([...els.stateFilter.querySelectorAll(".chip")].map((chip) => [chip.textContent, chip.className])).toEqual([
      ["Running2", "chip"],
      ["Queued2", "chip"],
      ["Succeeded21", "chip"],
      ["Failed4", "chip"],
      ["Cancelled1", "chip"],
    ]);
    view.hide();
  });

  it("counts up what runs and waits by the second, and reads the jobs again every minute", async () => {
    const els = elements();
    const later = JSON.parse(MOCK_JOBS) as { checked_at: string };
    later.checked_at = "2000-01-02T04:05:30Z";
    const fetch = serve(MOCK_JOBS, JSON.stringify(later));
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    const running = rows(els)[0];
    await vi.advanceTimersByTimeAsync(5_000);
    expect(running.cells[4].querySelector(".live-value")?.textContent).toBe("24 min 1 s");
    expect(running.cells[2].querySelector(".live-value")?.textContent).toBe("25 min ago");
    expect(els.status.textContent).toBe("6 repositories checked 2 min ago");
    expect(fetch.mock.calls.length).toBe(1);

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetch.mock.calls.length).toBe(2);
    expect(els.status.textContent).toBe("6 repositories checked 41 s ago");
    view.hide();
  });

  it("keeps the jobs it read when a later read fails, says so, and turns stale once they are old", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS, new SourceError("GitHub could not be reached."), MOCK_JOBS);
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    els.refreshBtn.click();
    await flush();
    expect(fetch.mock.calls.length).toBe(2);
    expect(els.content.hidden).toBe(false);
    expect(rows(els)).toHaveLength(30);
    expect(els.status.textContent).toBe("6 repositories checked 2 min ago · refresh failed");
    expect(els.status.classList.contains("err")).toBe(true);
    expect(els.status.title).toMatch(/\. GitHub could not be reached\.$/);

    // Past the time the Watch jobs workflow should have listed the jobs again.
    vi.setSystemTime(NOW + 25 * 60_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(els.live.textContent).toBe("Stale");
    expect(els.live.className).toBe("live-badge stale");

    els.retryBtn.click();
    await flush();
    expect(els.status.classList.contains("err")).toBe(false);
    view.hide();
  });

  it("stops reading and ticking once hidden, reads again when shown, and is shown only once", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    view.show();
    await flush();
    expect(fetch.mock.calls.length).toBe(1);
    view.hide();
    view.hide();
    await vi.advanceTimersByTimeAsync(3 * POLL_MS);
    expect(fetch.mock.calls.length).toBe(1);
    view.show();
    expect(rows(els)).toHaveLength(30);
    await flush();
    expect(fetch.mock.calls.length).toBe(2);
    view.hide();
  });

  it("reads nothing while the browser's tab is in the back, and at once when it comes to the front", async () => {
    const els = elements();
    const fetch = serve(MOCK_JOBS);
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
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
    const view = createJobsView(els, serve(MOCK_JOBS), links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();

    els.range.day.click();
    expect(els.range.day.getAttribute("aria-pressed")).toBe("true");
    expect(els.range.week.getAttribute("aria-pressed")).toBe("false");
    expect(els.count.textContent).toBe("26 jobs");
    els.range.week.click();
    expect(els.count.textContent).toBe("30 jobs");

    els.search.value = "999005";
    els.search.dispatchEvent(new Event("input"));
    expect(els.count.textContent).toBe("4 jobs");
    expect(tiles(els)[0]).toBe("Running | 0");
    const running = els.stateFilter.querySelector<HTMLButtonElement>(".chip");
    expect(running?.classList.contains("none")).toBe(true);
    els.search.value = "";
    els.search.dispatchEvent(new Event("input"));

    const [, , succeeded, failed] = [...els.stateFilter.querySelectorAll<HTMLButtonElement>(".chip")];
    succeeded.click();
    expect(succeeded.getAttribute("aria-pressed")).toBe("false");
    expect(els.count.textContent).toBe("9 jobs");
    // The totals and the run times are of every job, whichever the table shows.
    expect(tiles(els)[2]).toBe("Succeeded | 21 | 80.8% of ended");
    for (const chip of els.stateFilter.querySelectorAll<HTMLButtonElement>(".chip")) {
      if (chip !== succeeded) chip.click();
    }
    expect(els.empty.hidden).toBe(false);
    expect(els.empty.textContent).toBe("No job matches.");
    expect(els.table.rows).toHaveLength(0);
    failed.click();
    expect(els.count.textContent).toBe("4 jobs");
    view.hide();
  });

  it("shows the first 50 jobs, and every one on asking", async () => {
    const els = elements();
    const jobs = Array.from({ length: 60 }, (_, index) => rawJob(index));
    const view = createJobsView(els, serve(jobsJson(jobs)), links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    expect(rows(els)).toHaveLength(50);
    expect(els.moreBtn.hidden).toBe(false);
    expect(els.moreBtn.textContent).toBe("Show all 60 jobs");
    els.moreBtn.click();
    expect(rows(els)).toHaveLength(60);
    expect(els.moreBtn.hidden).toBe(true);
    view.hide();
  });

  it("says when no job was queued or has ended in the time picked, and which repositories went unchecked", async () => {
    const els = elements();
    const queued = rawJob(0, { status: "queued", conclusion: null, started_at: null, completed_at: null });
    const old = rawJob(1, { created_at: "1999-12-20T00:00:00Z" });
    const view = createJobsView(
      els,
      serve(jobsJson([queued, old], { unchecked: ["999003", "999004"] })),
      links,
      createTooltip(el("div")),
      window,
      clock,
    );
    view.show();
    await flush();
    expect(els.runtimesEmpty.hidden).toBe(false);
    expect(els.runtimesEmpty.textContent).toBe("No job has ended in this time.");
    expect(els.runtimes.children).toHaveLength(0);
    expect(tiles(els).at(-1)).toBe("Median run time | –");
    expect(els.note.hidden).toBe(false);
    expect(els.note.textContent).toBe(
      "The runs of 2 repositories could not be listed at the last check, so they show what was found before: 999003, 999004.",
    );
    els.stateFilter.querySelector<HTMLButtonElement>(".chip:nth-child(2)")?.click();
    expect(els.empty.textContent).toBe("No job matches.");

    view.hide();
    const empty = elements();
    const none = createJobsView(empty, serve(jobsJson([])), links, createTooltip(el("div")), window, clock);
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
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    expect(els.error.hidden).toBe(false);
    expect(els.content.hidden).toBe(true);
    expect(els.errorMessage.textContent).toBe(message);
    expect(els.live.hidden).toBe(true);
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
    const view = createJobsView(els, fetch, links, createTooltip(el("div")), window, clock);
    view.show();
    els.refreshBtn.click();
    els.retryBtn.click();
    expect(fetch).toHaveBeenCalledTimes(1);
    resolve(MOCK_JOBS);
    await flush();
    expect(els.refreshBtn.disabled).toBe(false);
    view.hide();
  });

  it("names each run time's bin and count in the tooltip, on hover and on focus", async () => {
    const els = elements();
    const tip = el("div");
    document.body.append(tip);
    const view = createJobsView(els, serve(MOCK_JOBS), links, createTooltip(tip), window, clock);
    view.show();
    await flush();
    const columns = [...els.runtimes.querySelectorAll<HTMLElement>(".runtime-column")];
    // Only a column with jobs in it can be hovered or focused.
    expect(columns.filter((column) => column.tabIndex === 0)).toHaveLength(14);
    const peak = els.runtimes.querySelector(".runtime-peak")?.parentElement as HTMLElement;
    peak.dispatchEvent(new Event("focus"));
    expect(tip.hidden).toBe(false);
    expect(tip.querySelector(".tooltip-title")?.textContent).toBe("Succeeded in 2 to 5 min");
    expect(tip.querySelector(".tooltip-value")?.textContent).toBe("6");
    expect(tip.querySelector(".tooltip-label")?.textContent).toBe("of 21 · 28.6%");
    view.hide();
    expect(tip.hidden).toBe(true);
  });

  it("follows a Dandiset's link in place", async () => {
    const els = elements();
    const view = createJobsView(els, serve(MOCK_JOBS), links, createTooltip(el("div")), window, clock);
    view.show();
    await flush();
    const link = rows(els)[0].querySelector<HTMLAnchorElement>(".dandiset-link");
    expect(link?.getAttribute("href")).toBe("?dandiset=999001");
    link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(links.open).toHaveBeenCalledWith("999001", undefined);
    view.hide();
  });
});

describe("jobStateTag", () => {
  it("names the state, and what GitHub said of the run on hover", () => {
    const [timedOut] = parseJobs(
      jobsJson([rawJob(0, { conclusion: "timed_out" }), rawJob(1, { status: "queued", conclusion: null })]),
    ).jobs;
    const tag = jobStateTag(timedOut);
    expect(tag.textContent).toBe("Failed");
    expect(tag.classList.contains("job-failed")).toBe(true);
    expect(tag.title).toBe("Failed, or ran out of time. GitHub: completed, timed out.");
    const queued = parseJobs(jobsJson([rawJob(1, { status: "queued", conclusion: null })])).jobs[0];
    expect(jobStateTag(queued).title).toBe("Waiting for a runner. GitHub: queued.");
  });
});
