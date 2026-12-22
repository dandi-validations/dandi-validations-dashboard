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

/** How long ago something happened, to its largest unit: 12 s ago, 4 min ago, 3 h ago, 2 days ago. */
export function formatAge(seconds: number): string {
  const total = Math.floor(seconds);
  if (total < 1) return "just now";
  if (total < 60) return `${total} s ago`;
  if (total < 3600) return `${Math.floor(total / 60)} min ago`;
  if (total < 86_400) return `${Math.floor(total / 3600)} h ago`;
  return plural(Math.floor(total / 86_400), "day") + " ago";
}

/** A size in bytes: 10.50 GB. */
export function formatSize(bytes: number): string {
  return formatBytes(bytes, { decimals: (unit) => (unit === 0 ? 0 : 1) });
}

/** What time it is, and the zone and manner to show times in: the reader's own unless named. */
export interface Clock {
  now?: () => Date;
  locale?: string;
  timeZone?: string;
}

function zoned(clock: Clock): Intl.DateTimeFormatOptions {
  return clock.timeZone === undefined ? {} : { timeZone: clock.timeZone };
}

/** A moment's time of day to the minute, named with its zone: 1:21 PM EST, 18:21 GMT. */
export function formatClock(date: Date, clock: Clock = {}): string {
  return date.toLocaleTimeString(clock.locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    ...zoned(clock),
  });
}

/** A moment to the second, with its day and zone, for a tooltip: Dec 12, 2026, 1:21:05 PM UTC. */
export function formatMoment(date: Date, clock: Clock = {}): string {
  return date.toLocaleString(clock.locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
    ...zoned(clock),
  });
}

/** A moment's day: Dec 12, 2026, 12 Dec 2026. */
export function formatDay(date: Date, clock: Clock = {}): string {
  return date.toLocaleDateString(clock.locale, { year: "numeric", month: "short", day: "numeric", ...zoned(clock) });
}

/** An ISO time as the records give it, or null when it is missing or cannot be read. */
export function readMoment(iso: string | null): Date | null {
  if (iso === null) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The noun for a count: "Dandiset" for 1, "Dandisets" otherwise. */
export function nounFor(count: number, noun: string, nouns = `${noun}s`): string {
  return count === 1 ? noun : nouns;
}

/** "1 Dandiset", "2 Dandisets". */
export function plural(count: number, noun: string, nouns = `${noun}s`): string {
  return `${formatCount(count)} ${nounFor(count, noun, nouns)}`;
}
