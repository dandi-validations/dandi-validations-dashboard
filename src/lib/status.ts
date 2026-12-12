// The lifecycle of a capsule, as `dandi-validations collect` reads it from the capsule's branch.

export const STATUSES = ["successful", "pending", "stalled", "failed", "unknown"] as const;
export type CapsuleStatus = (typeof STATUSES)[number];

export type StatusCounts = Record<CapsuleStatus, number>;

export const STATUS_DESCRIPTIONS: Readonly<Record<CapsuleStatus, string>> = {
  successful: "The validation completed.",
  pending: "The capsule has not been submitted yet.",
  stalled: "The capsule was submitted, but nothing has been logged since.",
  failed: "The run left logs but no results: it failed, or is still in progress.",
  unknown: "Nothing placed the capsule in its lifecycle.",
};

export function readStatus(value: string | undefined): CapsuleStatus {
  const lower = (value ?? "").trim().toLowerCase();
  return (STATUSES as readonly string[]).includes(lower) ? (lower as CapsuleStatus) : "unknown";
}

export function emptyStatusCounts(): StatusCounts {
  return { successful: 0, pending: 0, stalled: 0, failed: 0, unknown: 0 };
}

export function statusLabel(status: CapsuleStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** "14 successful · 1 failed", naming only the statuses some capsule is in. */
export function describeStatusCounts(counts: StatusCounts): string {
  const parts = STATUSES.filter((status) => counts[status] > 0).map((status) => `${counts[status]} ${status}`);
  return parts.length > 0 ? parts.join(" · ") : "No capsules";
}
