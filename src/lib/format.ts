// How numbers, sizes, times and dates read on the page.
import { formatBytes } from "@brain-bbqs/utils";

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** A count in full: 7,092. */
export function formatCount(value: number): string {
  return WHOLE.format(value);
}

/** A count in full under 10,000 and shortened from there, as the records' summary draws them: 11K, 12.9K. */
export function formatCompact(value: number): string {
  if (Math.abs(value) < 10_000) return formatCount(value);
  const units: [number, string][] = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [size, suffix] of units) {
    if (Math.abs(value) >= size) {
      const scaled = value / size;
      const digits = Math.abs(scaled) >= 100 ? 0 : 1;
      return `${Number(scaled.toFixed(digits)).toString()}${suffix}`;
    }
  }
  /* v8 ignore next */
  return formatCount(value);
}

/** A share as a percentage with one decimal: 96.9%. */
export function formatPercent(part: number, whole: number): string {
  if (whole <= 0) return "–";
  return `${((100 * part) / whole).toFixed(1)}%`;
}

/** A duration in seconds, to the two largest units: 48 s, 20 min 42 s, 2 h 8 min. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours === 0) return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** A size in bytes: 10.50 GB. */
export function formatSize(bytes: number): string {
  return formatBytes(bytes, { decimals: (unit) => (unit === 0 ? 0 : 1) });
}

/** An ISO time as the records give it, in UTC to the minute: 2026-12-11 01:36 UTC. */
export function formatTime(iso: string | null): string {
  if (iso === null) return "–";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/**
 * A moment's time of day to the minute, named with its zone: by default in the reader's own zone
 * and manner (1:21 PM EST, 18:21 GMT).
 */
export function formatClock(date: Date, locale?: string, timeZone?: string): string {
  return date.toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    ...(timeZone === undefined ? {} : { timeZone }),
  });
}

/** "1 Dandiset", "2 Dandisets". */
export function plural(count: number, noun: string, nouns = `${noun}s`): string {
  return `${formatCount(count)} ${count === 1 ? noun : nouns}`;
}
