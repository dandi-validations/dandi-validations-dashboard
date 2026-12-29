// The records `?test&mock_data` stands in for: two capsule tags of a handful of made-up Dandisets,
// written out as the very files the records publish (summary.tsv, capsules.tsv,
// common_issues.tsv, capsule_issues.jsonl, each capsule's validation.jsonl and the jobs.json of
// their Validate jobs) and served at their real URLs, so every view of them is drawn by the code
// that draws the real ones. The newer tag's branch and capsules also publish gzipped copies, listed
// in a manifest, as the records do now; the older tag's are as they were before. Each copy is
// served here as the text it unpacks to, and no SHA-256 is given, since the mock records are never
// kept between visits.
//
// Every value is fixed, so every snapshot of them comes out alike, and obviously made up: the
// Dandisets are 999001 and up, the validators are all version 0.0.x, and the runs are in 2000.
import { SourceError, type FetchText } from "./fetchText";
import type { Clock } from "./format";
import { issueKey, type IssueIdentity } from "./issues";
import { issueName } from "./results";
import { SEVERITIES, severityKey, type Severity } from "./severity";
import {
  JOBS_URL,
  SUMMARY_GZIP_URL,
  SUMMARY_URL,
  recordsFileUrl,
  recordsManifestUrl,
  resultsUrl,
  type RecordsFile,
} from "./sources";
import type { CapsuleStatus } from "./status";

export const MOCK_TAG = "d0.0.2s0.0.2n0.0.2p0.0.2h0.0.2b0.0.2v0.0.2";
export const MOCK_OLDER_TAG = "d0.0.1s0.0.1n0.0.1p0.0.1h0.0.1b0.0.1v0.0.1";

/** Whether a tag's branch and capsules publish gzipped copies, as the newer one's do. */
const gzipped = (tag: string): boolean => tag === MOCK_TAG;

interface MockIssue {
  id: string;
  severity: Severity;
  validator: string;
  standard: string;
  message: string;
  /** How many of the Dandiset's files have it, from the first. */
  files: number;
  /** Results of it in each of those files. */
  perFile?: number;
}

interface MockCapsule {
  dandisetId: string;
  status: CapsuleStatus;
  files: number;
  issues: MockIssue[];
  /** Whether its Dandiset's repository publishes its results (one, like a private repository, does not). */
  published?: boolean;
  wallClockSeconds: number;
  peakRssBytes: number;
}

const NWBI = (check: string, severity: Severity, message: string, files: number, perFile = 1): MockIssue => ({
  id: `NWBI.${check}`,
  severity,
  validator: "nwbinspector",
  standard: "",
  message,
  files,
  perFile,
});

const PYNWB = (id: string, files: number): MockIssue => ({
  id: `pynwb.${id}`,
  severity: "ERROR",
  validator: "pynwb",
  standard: "NWB",
  message: "Failed to validate. argument missing",
  files,
});

const SUBJECT_AGE = "Subject is missing age and date_of_birth. Please specify at least one of these fields.";
const RESOLUTION = "Units table has spike_times but resolution is not set.";
const LOCATION = "Electrode location 'brain' is not a term in the Allen Mouse Brain CCF ontology.";
const CELL_ID = "Please include a unique cell_id associated with this IntracellularElectrode.";

const CAPSULES: Record<string, MockCapsule[]> = {
  [MOCK_TAG]: [
    {
      dandisetId: "999001",
      status: "successful",
      files: 24,
      wallClockSeconds: 1241.8,
      peakRssBytes: 3_419_537_408,
      issues: [
        NWBI("check_subject_age", "ERROR", SUBJECT_AGE, 24),
        PYNWB("VectorIndex/description (units/spike_times_index): argument missing", 18),
        PYNWB("VectorIndex/description (units/electrodes_index): argument missing", 18),
        NWBI("check_units_resolution_is_set", "WARNING", RESOLUTION, 18),
        NWBI("check_electrodes_location_allen_ccf", "WARNING", LOCATION, 12, 4),
      ],
    },
    {
      dandisetId: "999002",
      status: "successful",
      files: 12,
      wallClockSeconds: 69.2,
      peakRssBytes: 2_017_247_232,
      issues: [
        NWBI("check_subject_age", "ERROR", SUBJECT_AGE, 6),
        PYNWB("VectorIndex/description (units/spike_times_index): argument missing", 12),
        NWBI("check_electrodes_location_allen_ccf", "WARNING", LOCATION, 12, 2),
      ],
    },
    {
      dandisetId: "999003",
      status: "successful",
      files: 8,
      wallClockSeconds: 2532.6,
      peakRssBytes: 2_761_793_536,
      issues: [
        NWBI("check_read_nwb", "ERROR", "The file could not be read as NWB.", 1),
        NWBI("check_subject_age", "ERROR", SUBJECT_AGE, 8),
        NWBI("check_intracellular_electrode_cell_id_exists", "WARNING", CELL_ID, 8),
      ],
    },
    {
      dandisetId: "999004",
      status: "successful",
      files: 31,
      wallClockSeconds: 24,
      peakRssBytes: 1_958_207_488,
      issues: [
        NWBI("check_units_resolution_is_set", "WARNING", RESOLUTION, 3),
        NWBI("check_description", "HINT", "Description is missing.", 2),
      ],
    },
    {
      dandisetId: "999005",
      status: "failed",
      files: 135,
      wallClockSeconds: 7683.9,
      peakRssBytes: 11_271_237_632,
      issues: [],
    },
    {
      dandisetId: "999006",
      status: "successful",
      files: 6,
      published: false,
      wallClockSeconds: 48.1,
      peakRssBytes: 2_153_353_216,
      issues: [
        NWBI("check_subject_age", "ERROR", SUBJECT_AGE, 6),
        NWBI("check_units_resolution_is_set", "WARNING", RESOLUTION, 6),
      ],
    },
  ],
  [MOCK_OLDER_TAG]: [
    {
      dandisetId: "999001",
      status: "successful",
      files: 24,
      wallClockSeconds: 1302.4,
      peakRssBytes: 3_401_000_000,
      issues: [NWBI("check_subject_age", "ERROR", SUBJECT_AGE, 24)],
    },
    {
      dandisetId: "999002",
      status: "stalled",
      files: 12,
      wallClockSeconds: 0,
      peakRssBytes: 0,
      issues: [],
    },
  ],
};

/** The run of the first mock job, which the later ones count up from. */
const FIRST_RUN = 9_000_000;

/** The made-up time of each tag's capsules: the newest tag's first, as the summary orders them. */
const CREATED: Record<string, string> = {
  [MOCK_TAG]: "2000-01-02T03:04:05+00:00",
  [MOCK_OLDER_TAG]: "2000-01-01T03:04:05+00:00",
};

function filePath(index: number): string {
  const subject = String(Math.floor(index / 4) + 1).padStart(2, "0");
  const session = String((index % 4) + 1).padStart(2, "0");
  return `sub-${subject}/sub-${subject}_ses-${session}_ecephys.nwb`;
}

function absolute(capsule: MockCapsule, tag: string, path: string): string {
  const id = capsule.dandisetId;
  return `/home/runner/work/${id}/${id}/derivatives/capsules/pipeline-dandi+validate_tag-${tag}/sourcedata/${id}/${path}`;
}

interface MockResult {
  id: string;
  severity: Severity;
  validator: string;
  standard: string;
  message: string;
  path: string;
}

function resultsOf(capsule: MockCapsule): MockResult[] {
  if (capsule.status !== "successful") return [];
  const results: MockResult[] = [];
  for (let index = 0; index < capsule.files; index++) {
    const blob = `${capsule.dandisetId.slice(3)}${String(index).padStart(5, "0")}`;
    results.push({
      id: "DANDI.FILE_CONTENT_STREAMED",
      severity: "INFO",
      validator: "dandi",
      standard: "DANDI-LAYOUT",
      message:
        "File content is not present locally; content-dependent validation streams it from " +
        `https://dandiarchive.s3.amazonaws.com/blobs/000/000/00000000-0000-0000-0000-${blob.padStart(12, "0")}`,
      path: filePath(index),
    });
  }
  for (const issue of capsule.issues) {
    for (let index = 0; index < issue.files; index++) {
      for (let repeat = 0; repeat < (issue.perFile ?? 1); repeat++) {
        const message =
          (issue.perFile ?? 1) > 1 ? `${issue.message} (${repeat + 1} of ${issue.perFile})` : issue.message;
        results.push({ ...issue, message, path: filePath(index) });
      }
    }
  }
  return results;
}

function validationJsonl(capsule: MockCapsule, tag: string): string {
  return resultsOf(capsule)
    .map((result) => {
      const object = /\(([^()]*)\):/.exec(result.id)?.[1] ?? null;
      const path = absolute(capsule, tag, result.path);
      return JSON.stringify({
        id: result.id,
        message: result.message,
        severity: result.severity,
        scope: "file",
        origin: { validator: result.validator, standard: result.standard || null, type: "VALIDATION" },
        path,
        within_asset_paths: object === null ? null : { [path]: object },
      });
    })
    .join("\n");
}

interface CountedIssue extends IssueIdentity {
  results: number;
  files: number;
  ids: Record<string, number>;
}

function countIssues(capsule: MockCapsule): CountedIssue[] {
  const found = new Map<string, CountedIssue & { paths: Set<string> }>();
  for (const result of resultsOf(capsule)) {
    if (result.severity === "INFO") continue;
    const identity: IssueIdentity = {
      issue: issueName(result.id),
      severity: result.severity,
      validator: result.validator,
      standard: result.standard,
    };
    const key = issueKey(identity);
    const entry = found.get(key) ?? { ...identity, results: 0, files: 0, ids: {}, paths: new Set<string>() };
    entry.results++;
    entry.ids[result.id] = (entry.ids[result.id] ?? 0) + 1;
    entry.paths.add(result.path);
    entry.files = entry.paths.size;
    found.set(key, entry);
  }
  return [...found.values()].map(({ issue, severity, validator, standard, results, files, ids }) => ({
    issue,
    severity,
    validator,
    standard,
    results,
    files,
    ids,
  }));
}

function severityCounts(capsule: MockCapsule): Record<string, number> {
  const counts: Record<string, number> = { error: 0, warning: 0, hint: 0, info: 0 };
  for (const result of resultsOf(capsule)) counts[severityKey(result.severity)]++;
  return counts;
}

function filesWithIssues(capsule: MockCapsule): number {
  const paths = resultsOf(capsule)
    .filter((result) => result.severity === "ERROR" || result.severity === "WARNING")
    .map((result) => result.path);
  return new Set(paths).size;
}

const tsv = (rows: (string | number)[][]): string => rows.map((row) => row.join("\t")).join("\n") + "\n";

/** The mock job (see jobsJson) that formed a capsule: its Dandiset's first for the older tag, its fourth for the newer. */
function capsuleRun(tag: string, dandisetId: string): number {
  return FIRST_RUN + (tag === MOCK_TAG ? 18 : 0) + Number(dandisetId) - 999001;
}

function capsulesTsv(tag: string): string {
  const header = [
    "dandiset_id",
    "capsule",
    "status",
    "dandiset_version",
    "assets",
    "created_at",
    "claimed_by",
    "run_exit_code",
    "wall_clock_seconds",
    "peak_rss_bytes",
    "total_results",
    // The records keep a column for CRITICAL, which dandi validate never reports.
    "critical",
    ...SEVERITIES.map(severityKey),
    "files_streamed",
    "files_missing_content",
    "files_with_issues",
    ...(gzipped(tag) ? ["results_sha256", "results_gzipped"] : []),
  ];
  const rows = CAPSULES[tag].map((capsule) => {
    const done = capsule.status === "successful";
    const counts = severityCounts(capsule);
    return [
      capsule.dandisetId,
      `pipeline-dandi+validate_tag-${tag}`,
      capsule.status,
      "draft",
      capsule.files,
      CREATED[tag],
      `https://github.com/dandi-validations/${capsule.dandisetId}/actions/runs/${capsuleRun(tag, capsule.dandisetId)}/attempts/1`,
      done ? 0 : capsule.status === "failed" ? 3 : "n/a",
      capsule.wallClockSeconds || "n/a",
      capsule.peakRssBytes || "n/a",
      done ? resultsOf(capsule).length : "n/a",
      done ? 0 : "n/a",
      ...SEVERITIES.map((severity) => (done ? counts[severityKey(severity)] : "n/a")),
      done ? capsule.files : "n/a",
      done ? 0 : "n/a",
      done ? filesWithIssues(capsule) : "n/a",
      ...(gzipped(tag) ? ["n/a", done ? "true" : "n/a"] : []),
    ];
  });
  return tsv([header, ...rows]);
}

function capsuleIssuesJsonl(tag: string): string {
  return CAPSULES[tag]
    .filter((capsule) => capsule.status === "successful")
    .map((capsule) =>
      JSON.stringify({
        dandiset_id: capsule.dandisetId,
        created_at: CREATED[tag],
        counted_by: "issues-1",
        issues: countIssues(capsule),
      }),
    )
    .join("\n");
}

function commonIssuesTsv(tag: string): string {
  const successful = CAPSULES[tag].filter((capsule) => capsule.status === "successful");
  const rows = new Map<string, { issue: CountedIssue; dandisets: [string, number][]; ids: Record<string, number> }>();
  for (const capsule of successful) {
    for (const issue of countIssues(capsule)) {
      const key = issueKey(issue);
      const row = rows.get(key) ?? { issue: { ...issue, results: 0, files: 0, ids: {} }, dandisets: [], ids: {} };
      row.issue.results += issue.results;
      row.issue.files += issue.files;
      row.dandisets.push([capsule.dandisetId, issue.results]);
      for (const [id, count] of Object.entries(issue.ids)) row.ids[id] = (row.ids[id] ?? 0) + count;
      rows.set(key, row);
    }
  }
  const header = ["issue", "severity", "validator", "standard", "dandisets", "share_of_dandisets", "results"];
  const body = [...rows.values()]
    .sort((a, b) => b.dandisets.length - a.dandisets.length || b.issue.results - a.issue.results)
    .map(({ issue, dandisets, ids }) => {
      const examples = [...dandisets].sort((a, b) => b[1] - a[1]).slice(0, 5);
      const example = Object.entries(ids).sort((a, b) => b[1] - a[1])[0][0];
      return [
        issue.issue,
        issue.severity,
        issue.validator,
        issue.standard || "n/a",
        dandisets.length,
        (dandisets.length / successful.length).toFixed(4),
        issue.results,
        issue.files,
        Object.keys(ids).length,
        example,
        examples.map(([id]) => id).join(","),
      ];
    });
  return tsv([[...header, "files", "ids", "example_id", "example_dandisets"], ...body]);
}

function summaryTsv(): string {
  const header = [
    "capsule_tag",
    "dandisets",
    "successful",
    "pending",
    "stalled",
    "failed",
    "unknown",
    "without_errors",
    "critical",
    ...SEVERITIES.map(severityKey),
    "assets",
    "files_streamed",
    "files_missing_content",
    "files_with_issues",
    "wall_clock_seconds",
    "peak_rss_bytes",
    "first_capsule",
    "last_capsule",
  ];
  const rows = [MOCK_TAG, MOCK_OLDER_TAG].map((tag) => {
    const capsules = CAPSULES[tag];
    const done = capsules.filter((capsule) => capsule.status === "successful");
    const status = (name: CapsuleStatus) => capsules.filter((capsule) => capsule.status === name).length;
    const sum = (value: (capsule: MockCapsule) => number) => capsules.reduce((total, c) => total + value(c), 0);
    const severity = (key: string) => done.reduce((total, capsule) => total + severityCounts(capsule)[key], 0);
    const withoutErrors = done.filter((capsule) => {
      const counts = severityCounts(capsule);
      return counts.error === 0;
    }).length;
    return [
      tag,
      capsules.length,
      status("successful"),
      status("pending"),
      status("stalled"),
      status("failed"),
      status("unknown"),
      withoutErrors,
      0,
      ...SEVERITIES.map((name) => severity(severityKey(name))),
      sum((capsule) => capsule.files),
      done.reduce((total, capsule) => total + capsule.files, 0),
      0,
      done.reduce((total, capsule) => total + filesWithIssues(capsule), 0),
      sum((capsule) => capsule.wallClockSeconds),
      Math.max(...capsules.map((capsule) => capsule.peakRssBytes)),
      CREATED[tag],
      CREATED[tag],
    ];
  });
  return tsv([header, ...rows]);
}

// ---------------------------------------------------------------------------------------------
// The jobs: a day and a bit of Validate runs of the same Dandisets, as the Watch jobs workflow
// would list them, two of them running and two queued at the moment the mock clock reads.
// ---------------------------------------------------------------------------------------------

const MOCK_NOW = Date.parse("2000-01-02T04:05:06Z");
const iso = (time: number): string => new Date(time).toISOString().replace(/\.000Z$/, "Z");
/** The waits for a runner and the run times, in seconds, that the ended runs take in turn. */
const WAITS = [4, 9, 31, 6, 120, 12, 3, 45];
const RUN_TIMES = [52, 74, 98, 131, 6100, 260, 410, 650, 1290, 2140, 3720, 185, 9400, 13300];

interface MockJob {
  dandiset_id: string;
  run_id: number;
  run_number: number;
  run_attempt: number;
  event: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
  failed_step: string | null;
  job_status: string | null;
}

function mockJob(index: number, dandisetId: string, created: number, end: Partial<MockJob>): MockJob {
  return {
    dandiset_id: dandisetId,
    run_id: FIRST_RUN + index,
    run_number: 1 + Math.floor(index / 6),
    run_attempt: 1,
    event: "workflow_dispatch",
    status: "completed",
    conclusion: "success",
    created_at: iso(created),
    started_at: null,
    completed_at: null,
    updated_at: iso(created),
    failed_step: null,
    job_status: null,
    ...end,
  };
}

function jobsJson(): string {
  const jobs: MockJob[] = [];
  const first = Date.parse("2000-01-01T00:10:00Z");
  for (let index = 0; index < 26; index++) {
    const dandisetId = String(999001 + (index % 6));
    const created = first + index * 65 * 60_000;
    const started = created + WAITS[index % WAITS.length] * 1000;
    // 999005 fails, as its capsule did, once by running out of time; one run of 999002 is cancelled.
    let runTime = RUN_TIMES[index % RUN_TIMES.length];
    let conclusion = "success";
    let failedStep: string | null = null;
    if (dandisetId === "999005") {
      conclusion = index === 10 ? "timed_out" : "failure";
      runTime = index === 10 ? 19_800 : 840 + 60 * index;
      failedStep = `Validate Dandiset ${dandisetId}`;
    } else if (index === 7) {
      conclusion = "cancelled";
      runTime = 170;
      failedStep = "Set up DANDI Validations";
    }
    const completed = started + runTime * 1000;
    jobs.push(
      mockJob(index, dandisetId, created, {
        run_attempt: index === 13 ? 2 : 1,
        conclusion,
        started_at: iso(started),
        completed_at: iso(completed),
        updated_at: iso(completed + 2000),
        failed_step: failedStep,
        job_status: "completed",
      }),
    );
  }
  const running = (index: number, dandisetId: string, created: string, started: string): MockJob =>
    mockJob(index, dandisetId, Date.parse(created), {
      status: "in_progress",
      conclusion: null,
      started_at: started,
      updated_at: started,
      job_status: "in_progress",
    });
  const queued = (index: number, dandisetId: string, created: string): MockJob =>
    mockJob(index, dandisetId, Date.parse(created), { status: "queued", conclusion: null });
  jobs.push(
    running(26, "999001", "2000-01-02T03:40:02Z", "2000-01-02T03:41:10Z"),
    running(27, "999002", "2000-01-02T03:58:00Z", "2000-01-02T04:01:30Z"),
    queued(28, "999003", "2000-01-02T04:02:40Z"),
    queued(29, "999004", "2000-01-02T04:04:10Z"),
  );
  jobs.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.dandiset_id.localeCompare(a.dandiset_id));
  return JSON.stringify({
    checked_at: iso(MOCK_NOW - 126_000),
    organization: "dandi-validations",
    workflow: "validate.yml",
    repositories: 6,
    unchecked: [],
    jobs,
  });
}

/** Every file the mock records hold, by the URL the real one is read from. */
export function mockFiles(): Map<string, string> {
  const summary = summaryTsv();
  const files = new Map<string, string>([
    [SUMMARY_URL, summary],
    [SUMMARY_GZIP_URL, summary],
    [JOBS_URL, jobsJson()],
  ]);
  for (const tag of [MOCK_TAG, MOCK_OLDER_TAG]) {
    const tables: [RecordsFile, string][] = [
      ["capsules.tsv", capsulesTsv(tag)],
      ["common_issues.tsv", commonIssuesTsv(tag)],
      ["capsule_issues.jsonl", capsuleIssuesJsonl(tag)],
    ];
    for (const [file, text] of tables) {
      files.set(recordsFileUrl(tag, file), text);
      if (gzipped(tag)) files.set(recordsFileUrl(tag, file, true), text);
    }
    if (gzipped(tag)) {
      const listed = Object.fromEntries(tables.map(([file]) => [file, { gzip: `${file}.gz` }]));
      files.set(recordsManifestUrl(tag), JSON.stringify({ files: listed }));
    }
    for (const capsule of CAPSULES[tag]) {
      if (capsule.status === "successful" && capsule.published !== false) {
        const results = validationJsonl(capsule, tag);
        files.set(resultsUrl(capsule.dandisetId, tag), results);
        if (gzipped(tag)) files.set(resultsUrl(capsule.dandisetId, tag, true), results);
      }
    }
  }
  return files;
}

/** The mock records' clock: read at a fixed moment, and shown in UTC and US English wherever the page runs. */
export const MOCK_CLOCK: Required<Clock> = {
  now: () => new Date(MOCK_NOW),
  locale: "en-US",
  timeZone: "UTC",
};

/** Serves the mock records in place of GitHub: a 404 for any other URL, as GitHub answers. */
export function createMockSource(): FetchText {
  const files = mockFiles();
  return (url) => {
    const text = files.get(url);
    return text === undefined ? Promise.reject(new SourceError(`${url} answered 404.`, 404)) : Promise.resolve(text);
  };
}
