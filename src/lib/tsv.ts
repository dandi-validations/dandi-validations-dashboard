// The records are tab-separated with a header row, as `dandi-validations collect` and the records'
// scripts write them. A value the records do not have is written `n/a`.

export type TsvRow = Readonly<Record<string, string>>;

export class TsvError extends Error {}

/** Every row of a TSV as an object keyed by the header, skipping blank lines. */
export function parseTsv(text: string): TsvRow[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return [];
  const header = lines[0].split("\t");
  return lines.slice(1).map((line) => {
    const cells = line.split("\t");
    const row: Record<string, string> = {};
    header.forEach((name, index) => {
      row[name] = cells[index] ?? "";
    });
    return row;
  });
}

/** Fails loudly when a table lacks a column the dashboard reads, rather than drawing zeros. */
export function requireColumns(rows: readonly TsvRow[], columns: readonly string[], table: string): void {
  if (rows.length === 0) return;
  const missing = columns.filter((column) => !(column in rows[0]));
  if (missing.length > 0) throw new TsvError(`${table} has no ${missing.join(", ")} column.`);
}

/** A cell as a number, or null for `n/a`, an empty cell or anything else that is not one. */
export function numberCell(value: string | undefined): number | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "n/a") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

/** A cell as text, or null for `n/a` and an empty cell. */
export function textCell(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === "" || trimmed.toLowerCase() === "n/a" ? null : trimmed;
}
