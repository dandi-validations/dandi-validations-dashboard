// What each severity and capsule status is drawn in. The colors themselves are tokens in
// src/style.css; a part names its class, and a label always rides beside the color.
import { ISSUE_SEVERITIES, severityKey, severityLabel, type Severity, type SeverityCounts } from "../lib/severity";
import { STATUSES, STATUS_DESCRIPTIONS, statusLabel, type CapsuleStatus, type StatusCounts } from "../lib/status";
import { el } from "./dom";
import { swatch, type Part } from "./marks";

export function severityClass(severity: Severity): string {
  return `sev-${severityKey(severity)}`;
}

export function statusClass(status: CapsuleStatus): string {
  return `status-${status}`;
}

/** The issue severities of some counts, most severe first. */
export function severityParts(counts: SeverityCounts): Part[] {
  return ISSUE_SEVERITIES.map((severity) => ({
    cls: severityClass(severity),
    label: severityLabel(severity),
    value: counts[severityKey(severity)],
  }));
}

/** The severities some of these counts have, most severe first: a legend names only what is drawn. */
export function severityLegend(counts: readonly SeverityCounts[]): { cls: string; label: string }[] {
  return ISSUE_SEVERITIES.filter((severity) => counts.some((each) => each[severityKey(severity)] > 0)).map(
    (severity) => ({ cls: severityClass(severity), label: severityLabel(severity) }),
  );
}

export function statusParts(counts: StatusCounts): Part[] {
  return STATUSES.map((status) => ({ cls: statusClass(status), label: statusLabel(status), value: counts[status] }));
}

/** The statuses some of these counts have, in lifecycle order: a legend names only what is drawn. */
export function statusLegend(counts: readonly StatusCounts[]): { cls: string; label: string }[] {
  return STATUSES.filter((status) => counts.some((each) => each[status] > 0)).map((status) => ({
    cls: statusClass(status),
    label: statusLabel(status),
  }));
}

/** A severity as a colored key and its name. */
export function severityTag(severity: Severity): HTMLSpanElement {
  return el("span", "sev-tag", swatch(severityClass(severity)), severityLabel(severity));
}

/** A capsule status as a colored key and its name, described on hover. */
export function statusTag(status: CapsuleStatus): HTMLSpanElement {
  const tag = el("span", "status-tag", swatch(statusClass(status)), statusLabel(status));
  tag.title = STATUS_DESCRIPTIONS[status];
  return tag;
}
