import { describe, expect, it } from "vitest";
import {
  JOB_STATES,
  RUNTIME_BINS,
  binOf,
  countStates,
  elapsed,
  endedRunTimes,
  inWindow,
  isStale,
  jobState,
  JobsError,
  matchesJob,
  orderJobs,
  parseJobs,
  quantile,
  runTime,
  runtimeDistributions,
  waitTime,
  type Job,
} from "../../src/lib/jobs";
import { MOCK_CLOCK, mockFiles } from "../../src/lib/mockData";
import { JOBS_URL } from "../../src/lib/sources";

const NOW = new Date("2026-12-13T20:00:00Z");
const at = (iso: string): Date => new Date(iso);

function job(overrides: Partial<Job> = {}): Job {
  return {
    dandisetId: "000008",
    runId: 1,
    runNumber: 1,
    attempt: 1,
    state: "succeeded",
    status: "completed",
    conclusion: "success",
    createdAt: at("2026-12-13T19:00:00Z"),
    startedAt: at("2026-12-13T19:00:30Z"),
    completedAt: at("2026-12-13T19:05:30Z"),
    failedStep: null,
    ...overrides,
  };
}

const RAW_JOB = {
  dandiset_id: "000008",
  run_id: 42,
  run_number: 3,
  run_attempt: 2,
  event: "workflow_dispatch",
  status: "completed",
  conclusion: "timed_out",
  created_at: "2026-12-13T10:00:00Z",
  started_at: "2026-12-13T10:01:00Z",
  completed_at: "2026-12-13T15:31:00Z",
  updated_at: "2026-12-13T15:31:02Z",
  failed_step: "Validate Dandiset 000008",
  job_status: "completed",
};

describe("jobState", () => {
  it.each([
    ["in_progress", null, "running"],
    ["queued", null, "queued"],
    ["waiting", null, "queued"],
    ["requested", null, "queued"],
    ["pending", null, "queued"],
    ["some_new_status", null, "queued"],
    ["completed", "success", "succeeded"],
    ["completed", "failure", "failed"],
    ["completed", "timed_out", "failed"],
    ["completed", "startup_failure", "failed"],
    ["completed", "cancelled", "cancelled"],
    ["completed", "skipped", "cancelled"],
    ["completed", null, "cancelled"],
  ])("a run %s, %s, is %s", (status, conclusion, state) => {
    expect(jobState(status, conclusion)).toBe(state);
  });
});

describe("parseJobs", () => {
  it("reads when the jobs were checked and every job, with its state", () => {
    const snapshot = parseJobs(
      JSON.stringify({
        checked_at: "2026-12-13T19:58:00Z",
        window_days: 7,
        repositories: 713,
        unchecked: ["000123", 5],
        jobs: [RAW_JOB],
      }),
    );
    expect(snapshot.checkedAt).toEqual(at("2026-12-13T19:58:00Z"));
    expect(snapshot.windowDays).toBe(7);
    expect(snapshot.repositories).toBe(713);
    expect(snapshot.unchecked).toEqual(["000123"]);
    expect(snapshot.jobs).toEqual([
      {
        dandisetId: "000008",
        runId: 42,
        runNumber: 3,
        attempt: 2,
        state: "failed",
        status: "completed",
        conclusion: "timed_out",
        createdAt: at("2026-12-13T10:00:00Z"),
        startedAt: at("2026-12-13T10:01:00Z"),
        completedAt: at("2026-12-13T15:31:00Z"),
        failedStep: "Validate Dandiset 000008",
      },
    ]);
  });

  it("skips the jobs it cannot make sense of, and fills in what a job may lack", () => {
    const snapshot = parseJobs(
      JSON.stringify({
        checked_at: "2026-12-13T19:58:00Z",
        jobs: [
          null,
          [],
          { ...RAW_JOB, dandiset_id: "8" },
          { ...RAW_JOB, run_id: -1 },
          { ...RAW_JOB, status: "" },
          { ...RAW_JOB, created_at: "yesterday" },
          { ...RAW_JOB, run_number: null, run_attempt: undefined, started_at: null, completed_at: 5, failed_step: "" },
        ],
      }),
    );
    expect(snapshot.windowDays).toBe(7);
    expect(snapshot.repositories).toBe(0);
    expect(snapshot.unchecked).toEqual([]);
    expect(snapshot.jobs).toHaveLength(1);
    expect(snapshot.jobs[0]).toMatchObject({ runNumber: null, attempt: 1, startedAt: null, completedAt: null });
    expect(snapshot.jobs[0].failedStep).toBeNull();
  });

  it.each([
    ["not JSON", "<html>", "The list of jobs is not JSON."],
    ["no jobs", JSON.stringify({ checked_at: "2026-12-13T19:58:00Z" }), "The list of jobs has no jobs."],
    ["a list", "[]", "The list of jobs has no jobs."],
    ["no time", JSON.stringify({ jobs: [] }), "The list of jobs does not say when it was made."],
  ])("fails on %s", (_, text, message) => {
    expect(() => parseJobs(text)).toThrow(JobsError);
    expect(() => parseJobs(text)).toThrow(message);
  });

  it("reads the mock jobs, two running and two queued", () => {
    const snapshot = parseJobs(mockFiles().get(JOBS_URL) ?? "");
    expect(countStates(snapshot.jobs)).toEqual({ running: 2, queued: 2, succeeded: 21, failed: 4, cancelled: 1 });
    expect(isStale(snapshot, MOCK_CLOCK.now())).toBe(false);
  });
});

describe("the times of a job", () => {
  it("runs from its start on its runner to its end, after waiting from when it was queued", () => {
    expect(runTime(job())).toBe(300);
    expect(waitTime(job())).toBe(30);
    expect(elapsed(job(), NOW)).toBeNull();
  });

  it("has no run time until it ends, and counts up while it runs or waits", () => {
    const running = job({ state: "running", status: "in_progress", conclusion: null, completedAt: null });
    expect(runTime(running)).toBeNull();
    expect(elapsed(running, NOW)).toBe(3570);
    expect(elapsed({ ...running, startedAt: null }, NOW)).toBe(3600);
    const queued = job({ state: "queued", status: "queued", conclusion: null, startedAt: null, completedAt: null });
    expect(runTime(queued)).toBeNull();
    expect(waitTime(queued)).toBeNull();
    expect(elapsed(queued, NOW)).toBe(3600);
    // A clock behind GitHub's never makes a time negative.
    expect(elapsed(queued, at("2026-12-13T18:00:00Z"))).toBe(0);
  });

  it("has none for a job that ended without starting, or still reads running though it ended", () => {
    expect(runTime(job({ state: "cancelled", startedAt: null }))).toBeNull();
    expect(runTime(job({ state: "running" }))).toBeNull();
  });
});

describe("picking and ordering jobs", () => {
  it("keeps the jobs queued in the window, and every one that has yet to end", () => {
    const old = job({ createdAt: at("2026-12-12T19:00:00Z") });
    expect(inWindow(job(), NOW, 24)).toBe(true);
    expect(inWindow(old, NOW, 24)).toBe(false);
    expect(inWindow(old, NOW, 168)).toBe(true);
    expect(inWindow({ ...old, state: "running" }, NOW, 24)).toBe(true);
    expect(inWindow({ ...old, state: "queued" }, NOW, 24)).toBe(true);
  });

  it("finds a job by its Dandiset, its state or the step it failed at", () => {
    const failed = job({ state: "failed", failedStep: "Validate Dandiset 000008" });
    expect(matchesJob(failed, "")).toBe(true);
    expect(matchesJob(failed, "0008")).toBe(true);
    expect(matchesJob(failed, "FAILED validate")).toBe(true);
    expect(matchesJob(job(), "failed")).toBe(false);
  });

  it("counts every state", () => {
    expect(countStates([job(), job(), job({ state: "queued" })])).toEqual({
      running: 0,
      queued: 1,
      succeeded: 2,
      failed: 0,
      cancelled: 0,
    });
    expect(Object.keys(countStates([]))).toEqual([...JOB_STATES]);
  });

  it("lists what runs, longest first, then what waits, next first, then what ended, last queued first", () => {
    const jobs = [
      job({ runId: 1, createdAt: at("2026-12-13T10:00:00Z") }),
      job({ runId: 2, state: "queued", createdAt: at("2026-12-13T19:50:00Z") }),
      job({ runId: 3, state: "running", startedAt: at("2026-12-13T19:30:00Z") }),
      job({ runId: 4, state: "queued", createdAt: at("2026-12-13T19:40:00Z") }),
      job({ runId: 5, state: "failed", createdAt: at("2026-12-13T12:00:00Z") }),
      job({ runId: 6, state: "running", startedAt: null, createdAt: at("2026-12-13T19:10:00Z") }),
      job({ runId: 7, dandisetId: "000009", createdAt: at("2026-12-13T10:00:00Z") }),
      job({ runId: 8, createdAt: at("2026-12-13T10:00:00Z") }),
    ];
    expect(orderJobs(jobs).map((each) => each.runId)).toEqual([6, 3, 4, 2, 5, 1, 8, 7]);
  });
});

describe("the distribution of run times", () => {
  it.each([
    [0, 0],
    [14.9, 0],
    [15, 1],
    [59.9, 2],
    [60, 3],
    [179, 4],
    [299, 5],
    [3600, 10],
    [5 * 3600 - 1, 13],
    [5 * 3600, 14],
    [355 * 60, 14],
  ])("a run time of %d s falls in bin %d", (seconds, bin) => {
    expect(binOf(seconds)).toBe(bin);
  });

  it("labels each bin, and every edge but the open-ended last", () => {
    expect(RUNTIME_BINS).toHaveLength(15);
    expect(RUNTIME_BINS.filter((bin) => bin.edge === "")).toEqual([RUNTIME_BINS[14]]);
  });

  it("takes quantiles between the values", () => {
    expect(quantile([], 0.5)).toBeNull();
    expect(quantile([7], 0.9)).toBe(7);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([0, 10], 0.9)).toBe(9);
  });

  it("draws one distribution per state some job ended in, with its median, 90th percentile and longest", () => {
    const ended = (state: Job["state"], minutes: number): Job =>
      job({ state, completedAt: new Date(at("2026-12-13T19:00:30Z").getTime() + minutes * 60_000) });
    const jobs = [
      ended("succeeded", 1.5),
      ended("succeeded", 3),
      ended("succeeded", 3),
      ended("succeeded", 45),
      ended("failed", 330),
      job({ state: "cancelled", startedAt: null }),
      job({ state: "running", completedAt: null }),
    ];
    const distributions = runtimeDistributions(jobs);
    expect(distributions.map((each) => each.state)).toEqual(["succeeded", "failed"]);
    const [succeeded, failed] = distributions;
    expect(succeeded.counts).toEqual([0, 0, 0, 1, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(succeeded).toMatchObject({ jobs: 4, median: 180, longest: 2700 });
    expect(succeeded.p90).toBeCloseTo(1944);
    expect(failed.counts[14]).toBe(1);
    expect(endedRunTimes(jobs)).toEqual([90, 180, 180, 2700, 19_800]);
  });
});

describe("isStale", () => {
  it("is stale once the jobs were checked more than 20 minutes ago", () => {
    const snapshot = { checkedAt: at("2026-12-13T19:40:00Z"), windowDays: 7, repositories: 1, unchecked: [], jobs: [] };
    expect(isStale(snapshot, NOW)).toBe(false);
    expect(isStale(snapshot, at("2026-12-13T20:00:01Z"))).toBe(true);
  });
});
