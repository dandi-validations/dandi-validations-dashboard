// The issues by Dandiset grid: for the most common issues, how much of each Dandiset has it.
import type { Capsule } from "./capsules";
import { issueKey, type CommonIssue, type DandisetIssues } from "./issues";

export interface MatrixCell {
  dandisetId: string;
  results: number;
  files: number;
  /** Files with the issue over the files of the Dandiset that were streamed, or null if unknown. */
  share: number | null;
}

export interface MatrixRow {
  issue: CommonIssue;
  /** One cell per column, null where the Dandiset does not have the issue. */
  cells: (MatrixCell | null)[];
}

export interface Matrix {
  dandisets: string[];
  rows: MatrixRow[];
}

/** How the grid orders its Dandisets: by ID, or by how many of its issues, or of their results, each has. */
export const MATRIX_ORDERS = ["id", "issues", "results"] as const;
export type MatrixOrder = (typeof MATRIX_ORDERS)[number];

/** The upper bounds of the shade bins, as shares of a Dandiset's files. */
export const SHARE_BINS = [0.1, 0.25, 0.5, 0.9, 1] as const;
export const SHARE_BIN_LABELS = ["Under 10%", "10–25%", "25–50%", "50–90%", "Over 90%"] as const;

/** The shade a share falls in, 0 (lightest) to 4; a share that is unknown takes the middle. */
export function shareBin(share: number | null): number {
  if (share === null) return 2;
  const bin = SHARE_BINS.findIndex((bound) => share <= bound);
  return bin === -1 ? SHARE_BINS.length - 1 : bin;
}

/** The class that shades a share's bin. */
export function shareClass(bin: number): string {
  return `heat-${bin}`;
}

/** The grid for these issues, over the Dandisets whose issues were read, in order of their ID. */
export function buildMatrix(
  issues: readonly CommonIssue[],
  state: readonly DandisetIssues[],
  capsules: readonly Capsule[],
): Matrix {
  const dandisets = state.map((line) => line.dandisetId);
  const streamed = new Map(capsules.map((capsule) => [capsule.dandisetId, capsule.filesStreamed]));
  const byDandiset = state.map((line) => new Map(line.issues.map((issue) => [issueKey(issue), issue])));
  const rows = issues.map((issue) => {
    const key = issueKey(issue);
    const cells = byDandiset.map((found, column) => {
      const match = found.get(key);
      if (!match) return null;
      const dandisetId = dandisets[column];
      const files = streamed.get(dandisetId) ?? null;
      return {
        dandisetId,
        results: match.results,
        files: match.files,
        share: files ? Math.min(1, match.files / files) : null,
      };
    });
    return { issue, cells };
  });
  return { dandisets, rows };
}

/** The grid with its Dandisets in this order: ascending by ID, or most issues or results first, then by ID. */
export function orderMatrix(matrix: Matrix, order: MatrixOrder): Matrix {
  const weight = (column: number): number =>
    order === "id"
      ? 0
      : matrix.rows.reduce((total, row) => {
          const cell = row.cells[column];
          return cell === null ? total : total + (order === "issues" ? 1 : cell.results);
        }, 0);
  const weights = matrix.dandisets.map((_, column) => weight(column));
  const columns = matrix.dandisets
    .map((_, column) => column)
    .sort(
      (a, b) =>
        weights[b] - weights[a] || matrix.dandisets[a].localeCompare(matrix.dandisets[b], "en", { numeric: true }),
    );
  const ordered = {
    dandisets: columns.map((column) => matrix.dandisets[column]),
    rows: matrix.rows.map((row) => ({ ...row, cells: columns.map((column) => row.cells[column]) })),
  };
  return ordered;
}
