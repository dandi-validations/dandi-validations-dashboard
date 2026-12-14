// The dashboard's figures, each drawn by its real builder from the records `?test&mock_data`
// serves (parsed here synchronously, as the app parses what it downloads), in both themes.
import { readCapsules } from "../src/lib/capsules";
import { readCapsuleIssues, readCommonIssues } from "../src/lib/issues";
import { buildMatrix } from "../src/lib/matrix";
import { MOCK_CLOCK, MOCK_TAG, mockFiles } from "../src/lib/mockData";
import { recordsFileUrl, SUMMARY_URL } from "../src/lib/sources";
import { readSummary } from "../src/lib/summary";
import { renderCommonIssues } from "../src/ui/commonIssues";
import { COLORINGS, COLORING_LABELS, LABELLED_TILE } from "../src/lib/dandisetGrid";
import { createDandisetGrid } from "../src/ui/dandisetGrid";
import { dandisetRows, renderDandisetsTable, shownRows } from "../src/ui/dandisets";
import { el } from "../src/ui/dom";
import { renderLegend, tallBar } from "../src/ui/marks";
import { renderMatrix, renderMatrixLegend } from "../src/ui/matrix";
import { renderStatusLegend, renderTagsTable } from "../src/ui/overview";
import { severityLegend, severityParts } from "../src/ui/palette";
import { createTooltip } from "../src/ui/tooltip";
import { withTheme } from "./utils";

const files = mockFiles();
const read = (url: string): string => files.get(url) ?? "";
const summary = readSummary(read(SUMMARY_URL));
const capsules = readCapsules(read(recordsFileUrl(MOCK_TAG, "capsules.tsv")));
const issues = readCommonIssues(read(recordsFileUrl(MOCK_TAG, "common_issues.tsv")));
const state = readCapsuleIssues(read(recordsFileUrl(MOCK_TAG, "capsule_issues.jsonl")));
const links = { href: (id: string) => `?dandiset=${id}`, open: () => {} };
const tooltip = createTooltip(el("div"));

/** A figure as the page draws it: a section under its centered title, on the page itself. */
function card(title: string, ...children: HTMLElement[]): HTMLElement {
  const section = el("section", "view-section", el("h2", "section-title", title), ...children);
  section.style.maxWidth = "1200px";
  section.style.margin = "1.5rem auto";
  section.style.padding = "0 20px";
  return section;
}

const FIGURES: Record<string, () => HTMLElement> = {
  tags: () => {
    const legend = el("div", "legend");
    renderStatusLegend(legend, summary);
    const table = el("table", "data-table tags-table");
    renderTagsTable(table, summary, MOCK_TAG, { href: (tag) => `?tag=${tag}`, select: () => {} }, tooltip, MOCK_CLOCK);
    return card("Capsule tags", legend, el("div", "table-scroll", table));
  },
  issues: () => {
    const list = el("ol", "issue-list");
    renderCommonIssues(
      { list, empty: el("p"), more: el("button"), count: el("span") },
      issues,
      issues.length,
      state,
      12,
      links,
      // One tag pressed, as when its term is in the search.
      { has: (key, value) => key === "validator" && value === "pynwb", toggle: () => {} },
    );
    return card("Common issues", list);
  },
  matrix: () => {
    const legend = el("div", "legend");
    renderMatrixLegend(legend);
    const table = el("table", "matrix");
    renderMatrix(table, el("p"), el("span"), buildMatrix(issues, state, capsules), issues.length, links, tooltip);
    return card("Issues across Dandisets", legend, el("div", "matrix-scroll", table));
  },
  dandisets: () => {
    const legend = el("div", "legend");
    renderLegend(
      legend,
      severityLegend(capsules.flatMap((capsule) => (capsule.severities ? [capsule.severities] : []))),
    );
    const table = el("table", "data-table dandisets-table");
    // Ordered by two columns, so the headers show which column of the order each is.
    const sorts = [
      { key: "status", descending: false },
      { key: "issues", descending: true },
    ] as const;
    renderDandisetsTable(table, shownRows(dandisetRows(capsules, state), "", sorts), sorts, () => {}, links, tooltip);
    return card("Dandisets", legend, el("div", "table-scroll", table));
  },
  // Every coloring of the grid, at the size that labels each tile with its Dandiset.
  dandisetGrid: () =>
    card(
      "Dandisets as a grid",
      ...COLORINGS.flatMap((coloring) => {
        const legend = el("div", "legend");
        const list = el("ul", "dandiset-grid");
        const grid = createDandisetGrid(list, legend, links, tooltip);
        grid.render(shownRows(dandisetRows(capsules, state), "", [{ key: "dandiset", descending: false }]), coloring);
        grid.resize(LABELLED_TILE);
        return [el("h3", "figure-label", COLORING_LABELS[coloring]), legend, list];
      }),
    ),
  severity: () => {
    const counts = capsules[0].severities ?? { error: 0, warning: 0, hint: 0, info: 0 };
    const legend = el("div", "legend");
    renderLegend(legend, severityLegend([counts]));
    return card("Issue results by severity", tallBar(severityParts(counts), null, "Issue results"), legend);
  },
};

function story(name: string, theme: "light" | "dark", figure: string) {
  return { name, render: () => withTheme(theme, FIGURES[figure]) };
}

export default {
  title: "Figures",
};

export const TagsLight = story("Capsule tags (light)", "light", "tags");
export const TagsDark = story("Capsule tags (dark)", "dark", "tags");
export const IssuesLight = story("Common issues (light)", "light", "issues");
export const IssuesDark = story("Common issues (dark)", "dark", "issues");
export const MatrixLight = story("Issues across Dandisets (light)", "light", "matrix");
export const MatrixDark = story("Issues across Dandisets (dark)", "dark", "matrix");
export const DandisetsLight = story("Dandisets (light)", "light", "dandisets");
export const DandisetsDark = story("Dandisets (dark)", "dark", "dandisets");
export const DandisetGridLight = story("Dandisets as a grid (light)", "light", "dandisetGrid");
export const DandisetGridDark = story("Dandisets as a grid (dark)", "dark", "dandisetGrid");
export const SeverityLight = story("Issue results by severity (light)", "light", "severity");
export const SeverityDark = story("Issue results by severity (dark)", "dark", "severity");
