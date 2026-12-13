// The jobs of the Validate workflow of every Dandiset repository, as the records' `jobs.json` lists
// them: each repository runs its own job on its own GitHub Actions runner, and the records' Watch
// jobs workflow gathers every one there has been into that one file every hour (see docs/jobs.md
// there).

/** A job's state, in the order a job goes through them and the page lists them. */
export const JOB_STATES = ["running", "queued", "succeeded", "failed", "cancelled"] as const;
export type JobState = (typeof JOB_STATES)[number];
export type JobStateCounts = Record<JobState, number>;

/** The states a job ends in, whose run times the distribution draws. */
export const ENDED_STATES = ["succeeded", "failed", "cancelled"] as const satisfies readonly JobState[];
export type EndedState = (typeof ENDED_STATES)[number];

export const JOB_STATE_LABELS: Readonly<Record<JobState, string>> = {
  running: "Running",
  queued: "Queued",
  succeeded: "Succeeded",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const JOB_STATE_DESCRIPTIONS: Readonly<Record<JobState, string>> = {
  running: "Running on its runner now.",
  queued: "Waiting for a runner.",
  succeeded: "Completed: the Dandiset was validated, or had not changed since its last validation.",
  failed: "Failed, or ran out of time.",
  cancelled: "Cancelled, or ended without running.",
};

export interface Job {
  dandisetId: string;
  runId: number;
  runNumber: number | null;
  attempt: number;
  state: JobState;
  /** The run's status and conclusion as GitHub gives them, e.g. `completed` and `timed_out`. */
  status: string;
  conclusion: string | null;
  /** When the run was queued. */
  createdAt: Date;
  /** When its job started and ended on its runner, or null until it has. */
  startedAt: Date | null;
  completedAt: Date | null;
  /** The first step of the job that did not succeed, when the job did not. */
  failedStep: string | null;
}

export interface JobsSnapshot {
  /** When the Watch jobs workflow listed the repositories. */
  checkedAt: Date;
  /** How many Dandiset repositories there are. */
  repositories: number;
  /** The repositories whose runs could not be listed at the last check. */
  unchecked: string[];
  /** Newest first. */
  jobs: Job[];
}

export class JobsError extends Error {}

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);
const DANDISET = /^\d{6}$/;

/** What a run's status and conclusion mean for its job. */
export function jobState(status: string, conclusion: string | null): JobState {
  if (status === "in_progress") return "running";
  // GitHub's queued, requested, waiting and pending, and any status it may add before a job starts.
  if (status !== "completed") return "queued";
  if (conclusion === "success") return "succeeded";
  return conclusion !== null && FAILED.has(conclusion) ? "failed" : "cancelled";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function moment(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function readJob(value: unknown): Job | null {
  if (!isRecord(value)) return null;
  const dandisetId = text(value.dandiset_id);
  const runId = count(value.run_id);
  const status = text(value.status);
  const createdAt = moment(value.created_at);
  if (dandisetId === null || !DANDISET.test(dandisetId) || runId === null || status === null || createdAt === null) {
    return null;
  }
  const conclusion = text(value.conclusion);
  return {
    dandisetId,
    runId,
    runNumber: count(value.run_number),
    attempt: count(value.run_attempt) ?? 1,
    state: jobState(status, conclusion),
    status,
    conclusion,
    createdAt,
    startedAt: moment(value.started_at),
    completedAt: moment(value.completed_at),
    failedStep: text(value.failed_step),
  };
}

/** Reads `jobs.json`, skipping any job it cannot make sense of rather than failing the whole page. */
export function parseJobs(source: string): JobsSnapshot {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    throw new JobsError("The list of jobs is not JSON.");
  }
  if (!isRecord(data) || !Array.isArray(data.jobs)) throw new JobsError("The list of jobs has no jobs.");
  const checkedAt = moment(data.checked_at);
  if (checkedAt === null) throw new JobsError("The list of jobs does not say when it was made.");
  return {
    checkedAt,
    repositories: count(data.repositories) ?? 0,
    unchecked: Array.isArray(data.unchecked) ? data.unchecked.filter((each) => typeof each === "string") : [],
    jobs: data.jobs.flatMap((each) => readJob(each) ?? []),
  };
}

const seconds = (from: Date, to: Date): number => Math.max(0, (to.getTime() - from.getTime()) / 1000);

/** How long a job ran on its runner, once it has ended; null for one that never started. */
export function runTime(job: Job): number | null {
  if (job.startedAt === null || job.completedAt === null) return null;
  if (job.state === "running" || job.state === "queued") return null;
  return seconds(job.startedAt, job.completedAt);
}

/** How long a running job has run so far, or a queued one has waited. */
export function elapsed(job: Job, now: Date): number | null {
  if (job.state === "running") return seconds(job.startedAt ?? job.createdAt, now);
  if (job.state === "queued") return seconds(job.createdAt, now);
  return null;
}

/** How long a job waited for a runner, once it started. */
export function waitTime(job: Job): number | null {
  return job.startedAt === null ? null : seconds(job.createdAt, job.startedAt);
}

/** Whether a job was queued within the last `hours`, or has yet to end however old it is. */
export function inWindow(job: Job, now: Date, hours: number): boolean {
  if (job.state === "running" || job.state === "queued") return true;
  return now.getTime() - job.createdAt.getTime() <= hours * 3600 * 1000;
}

export function matchesJob(job: Job, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${job.dandisetId} ${job.state} ${job.failedStep ?? ""}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function emptyStateCounts(): JobStateCounts {
  return { running: 0, queued: 0, succeeded: 0, failed: 0, cancelled: 0 };
}

export function countStates(jobs: readonly Job[]): JobStateCounts {
  const counts = emptyStateCounts();
  for (const job of jobs) counts[job.state]++;
  return counts;
}

/**
 * The order the table lists jobs in: what runs now, longest running first, then what waits, next to
 * start first, then what has ended, the last queued first.
 */
export function orderJobs(jobs: readonly Job[]): Job[] {
  const rank = (job: Job): number => (job.state === "running" ? 0 : job.state === "queued" ? 1 : 2);
  const key = (job: Job): number => {
    if (job.state === "running") return (job.startedAt ?? job.createdAt).getTime();
    if (job.state === "queued") return job.createdAt.getTime();
    return -job.createdAt.getTime();
  };
  return [...jobs].sort(
    (a, b) => rank(a) - rank(b) || key(a) - key(b) || a.dandisetId.localeCompare(b.dandisetId) || a.runId - b.runId,
  );
}

// ---------------------------------------------------------------------------------------------
// The distribution of run times
// ---------------------------------------------------------------------------------------------

export interface RuntimeBin {
  /** The bin holds run times from the previous bin's `upTo` up to, but not including, this. */
  upTo: number;
  /** Its range, for a tooltip: "2 to 5 min". */
  label: string;
  /** Where it ends, for the axis: "5 min". */
  edge: string;
}

const MINUTE = 60;
const HOUR = 3600;

/**
 * Run times binned on a roughly logarithmic scale, as they span seconds (a Dandiset that has not
 * changed) to the job's six-hour limit, finest around the few minutes most jobs take.
 */
export const RUNTIME_BINS: readonly RuntimeBin[] = [
  { upTo: 15, label: "Under 15 s", edge: "15 s" },
  { upTo: 30, label: "15 to 30 s", edge: "30 s" },
  { upTo: MINUTE, label: "30 s to 1 min", edge: "1 min" },
  { upTo: 2 * MINUTE, label: "1 to 2 min", edge: "2 min" },
  { upTo: 3 * MINUTE, label: "2 to 3 min", edge: "3 min" },
  { upTo: 5 * MINUTE, label: "3 to 5 min", edge: "5 min" },
  { upTo: 10 * MINUTE, label: "5 to 10 min", edge: "10 min" },
  { upTo: 15 * MINUTE, label: "10 to 15 min", edge: "15 min" },
  { upTo: 30 * MINUTE, label: "15 to 30 min", edge: "30 min" },
  { upTo: HOUR, label: "30 min to 1 h", edge: "1 h" },
  { upTo: 2 * HOUR, label: "1 to 2 h", edge: "2 h" },
  { upTo: 3 * HOUR, label: "2 to 3 h", edge: "3 h" },
  { upTo: 4 * HOUR, label: "3 to 4 h", edge: "4 h" },
  { upTo: 5 * HOUR, label: "4 to 5 h", edge: "5 h" },
  { upTo: Infinity, label: "5 h or more", edge: "" },
];

export function binOf(runtime: number): number {
  return RUNTIME_BINS.findIndex((bin) => runtime < bin.upTo);
}

/** A job's time limit: the open-ended last bin is drawn as ending there. */
const JOB_LIMIT = 6 * HOUR;

/**
 * Where a run time falls along the bins, from 0 at the start of the first to 1 at the end of the
 * last: the bin it is in, and how far into that bin on a logarithmic scale (the first bin, from
 * nothing, on a linear one).
 */
export function runtimePosition(runtime: number): number {
  const index = binOf(runtime);
  const lower = index === 0 ? 0 : RUNTIME_BINS[index - 1].upTo;
  const upper = Math.min(RUNTIME_BINS[index].upTo, JOB_LIMIT);
  const within = index === 0 ? runtime / upper : Math.log(runtime / lower) / Math.log(upper / lower);
  return (index + Math.min(1, Math.max(0, within))) / RUNTIME_BINS.length;
}

/** The value below which a share `q` of some sorted values falls, interpolated between them. */
export function quantile(sorted: readonly number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const position = (sorted.length - 1) * q;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  return sorted[below] + (sorted[above] - sorted[below]) * (position - below);
}

export interface RuntimeDistribution {
  state: EndedState;
  /** How many of its jobs fall in each of RUNTIME_BINS. */
  counts: number[];
  jobs: number;
  median: number;
  p90: number;
  longest: number;
}

/** The run times of the jobs that ended, one distribution per state that some job ended in. */
export function runtimeDistributions(jobs: readonly Job[]): RuntimeDistribution[] {
  return ENDED_STATES.flatMap((state) => {
    const times = endedRunTimes(jobs.filter((job) => job.state === state));
    if (times.length === 0) return [];
    const counts = RUNTIME_BINS.map(() => 0);
    for (const time of times) counts[binOf(time)]++;
    return [
      {
        state,
        counts,
        jobs: times.length,
        median: quantile(times, 0.5) ?? 0,
        p90: quantile(times, 0.9) ?? 0,
        longest: times[times.length - 1],
      },
    ];
  });
}

/** The run time of every job that ended, whatever its state, shortest first. */
export function endedRunTimes(jobs: readonly Job[]): number[] {
  return jobs
    .map(runTime)
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b);
}

/** A list of jobs older than this is no longer live: the Watch jobs workflow runs every hour. */
export const STALE_AFTER_SECONDS = 2 * HOUR;

export function isStale(snapshot: JobsSnapshot, now: Date): boolean {
  return seconds(snapshot.checkedAt, now) > STALE_AFTER_SECONDS;
}
