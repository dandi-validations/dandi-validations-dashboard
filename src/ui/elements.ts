// Typed lookups for the static skeleton markup in index.html. Every id the app touches is
// registered here, so a renamed or dropped element fails on import (and in the boot smoke test)
// rather than as a null dereference somewhere down the page.
import { getShellElements, getWhatsNewElements, required } from "@brain-bbqs/ui";

/** The shell's theme toggle and version stamp, looked up by @brain-bbqs/ui (no account menu here). */
export function getShell() {
  return getShellElements({ themeToggle: "theme-toggle" });
}

export function getElements() {
  return {
    tabs: {
      issues: required<HTMLAnchorElement>("tab-issues"),
      grid: required<HTMLAnchorElement>("tab-grid"),
      dandisets: required<HTMLAnchorElement>("tab-dandisets"),
      status: required<HTMLAnchorElement>("tab-status"),
    },
    loadCard: required<HTMLElement>("load-card"),
    loadTitle: required<HTMLHeadingElement>("load-title"),
    loadProgress: required<HTMLDivElement>("load-progress"),
    loadStatus: required<HTMLParagraphElement>("load-status"),
    loadError: required<HTMLParagraphElement>("load-error"),
    retryLoadBtn: required<HTMLButtonElement>("retry-load-btn"),

    dashboard: required<HTMLDivElement>("dashboard"),
    recordsBar: required<HTMLDivElement>("records-bar"),
    recordsStatus: required<HTMLSpanElement>("records-status"),
    refreshBtn: required<HTMLButtonElement>("refresh-btn"),
    refreshLabel: required<HTMLSpanElement>("refresh-label"),
    dashboardNote: required<HTMLParagraphElement>("dashboard-note"),
    tagsCard: required<HTMLElement>("tags-card"),
    tagsToggle: required<HTMLButtonElement>("tags-toggle"),
    tagsToggleLabel: required<HTMLSpanElement>("tags-toggle-label"),
    tagsPanel: required<HTMLDivElement>("tags-panel"),
    statusLegend: required<HTMLDivElement>("status-legend"),
    tagsTable: required<HTMLTableElement>("tags-table"),
    tagVersions: required<HTMLUListElement>("tag-versions"),
    tagRecordsLink: required<HTMLAnchorElement>("tag-records-link"),
    tagError: required<HTMLDivElement>("tag-error"),
    tagErrorMessage: required<HTMLParagraphElement>("tag-error-message"),
    retryTagBtn: required<HTMLButtonElement>("retry-tag-btn"),

    overviewView: required<HTMLDivElement>("overview-view"),
    issueFilters: required<HTMLDivElement>("issue-filters"),
    issuesCard: required<HTMLElement>("issues-card"),
    issueSort: {
      dandisets: required<HTMLButtonElement>("issue-sort-dandisets-btn"),
      results: required<HTMLButtonElement>("issue-sort-results-btn"),
      files: required<HTMLButtonElement>("issue-sort-files-btn"),
      severity: required<HTMLButtonElement>("issue-sort-severity-btn"),
    },
    issueSortDirection: {
      descending: required<HTMLButtonElement>("issue-sort-descending-btn"),
      ascending: required<HTMLButtonElement>("issue-sort-ascending-btn"),
    },
    issuesCount: required<HTMLSpanElement>("issues-count"),
    issueSearch: required<HTMLInputElement>("issue-search"),
    issueSearchNote: required<HTMLParagraphElement>("issue-search-note"),
    issueSearchSuggestions: required<HTMLUListElement>("issue-search-suggestions"),
    issueSeverityFilter: required<HTMLDivElement>("issue-severity-filter"),
    issueValidatorFilter: required<HTMLSelectElement>("issue-validator-filter"),
    issuesList: required<HTMLOListElement>("issues-list"),
    issuesEmpty: required<HTMLParagraphElement>("issues-empty"),
    issuesMoreBtn: required<HTMLButtonElement>("issues-more-btn"),
    matrixCard: required<HTMLElement>("matrix-card"),
    matrixCount: required<HTMLSpanElement>("matrix-count"),
    matrixLegend: required<HTMLDivElement>("matrix-legend"),
    matrixSort: {
      id: required<HTMLButtonElement>("matrix-sort-id-btn"),
      issues: required<HTMLButtonElement>("matrix-sort-issues-btn"),
      results: required<HTMLButtonElement>("matrix-sort-results-btn"),
    },
    matrix: required<HTMLTableElement>("matrix"),
    matrixEmpty: required<HTMLParagraphElement>("matrix-empty"),
    dandisetsCard: required<HTMLElement>("dandisets-card"),
    kpis: required<HTMLDivElement>("kpis"),
    dandisets: {
      layout: {
        grid: required<HTMLButtonElement>("layout-grid-btn"),
        table: required<HTMLButtonElement>("layout-table-btn"),
      },
      search: required<HTMLInputElement>("dandiset-search"),
      settingsBtn: required<HTMLButtonElement>("grid-settings-btn"),
      settingsPanel: required<HTMLDivElement>("grid-settings-panel"),
      tileSettings: required<HTMLDivElement>("tile-settings"),
      tileSize: required<HTMLInputElement>("tile-size"),
      tileSizeValue: required<HTMLOutputElement>("tile-size-value"),
      coloring: {
        severity: required<HTMLButtonElement>("coloring-severity-btn"),
        share: required<HTMLButtonElement>("coloring-share-btn"),
        status: required<HTMLButtonElement>("coloring-status-btn"),
      },
      order: required<HTMLSelectElement>("grid-order"),
      direction: {
        ascending: required<HTMLButtonElement>("grid-ascending-btn"),
        descending: required<HTMLButtonElement>("grid-descending-btn"),
      },
      gridLegend: required<HTMLDivElement>("grid-legend"),
      grid: required<HTMLUListElement>("dandisets-grid"),
      severityLegend: required<HTMLDivElement>("severity-legend"),
      tableScroll: required<HTMLDivElement>("dandisets-table-scroll"),
      table: required<HTMLTableElement>("dandisets-table"),
      empty: required<HTMLParagraphElement>("dandisets-empty"),
    },

    dandisetView: required<HTMLDivElement>("dandiset-view"),
    backLink: required<HTMLAnchorElement>("back-link"),
    dandisetTitle: required<HTMLHeadingElement>("dandiset-title"),
    dandisetStatus: required<HTMLSpanElement>("dandiset-status"),
    dandisetLinks: required<HTMLUListElement>("dandiset-links"),
    dandisetKpis: required<HTMLDivElement>("dandiset-kpis"),
    dandisetSeverity: required<HTMLDivElement>("dandiset-severity"),
    dandisetNote: required<HTMLParagraphElement>("dandiset-note"),
    dandisetIssuesCard: required<HTMLElement>("dandiset-issues-card"),
    groupIssuesBtn: required<HTMLButtonElement>("group-issues-btn"),
    groupFilesBtn: required<HTMLButtonElement>("group-files-btn"),
    resultsStatus: required<HTMLDivElement>("results-status"),
    resultSearch: required<HTMLInputElement>("result-search"),
    resultSeverityFilter: required<HTMLDivElement>("result-severity-filter"),
    resultValidatorFilter: required<HTMLSelectElement>("result-validator-filter"),
    pinnedIssue: required<HTMLParagraphElement>("pinned-issue"),
    pinnedIssueName: required<HTMLElement>("pinned-issue-name"),
    unpinIssueLink: required<HTMLAnchorElement>("unpin-issue-link"),
    dandisetIssues: required<HTMLOListElement>("dandiset-issues"),
    dandisetEmpty: required<HTMLParagraphElement>("dandiset-empty"),
    dandisetMoreBtn: required<HTMLButtonElement>("dandiset-more-btn"),

    statusView: required<HTMLDivElement>("status-view"),
    jobs: {
      status: required<HTMLSpanElement>("jobs-status"),
      loading: required<HTMLElement>("jobs-loading"),
      error: required<HTMLDivElement>("jobs-error"),
      errorMessage: required<HTMLParagraphElement>("jobs-error-message"),
      retryBtn: required<HTMLButtonElement>("retry-jobs-btn"),
      content: required<HTMLDivElement>("jobs-content"),
      range: {
        day: required<HTMLButtonElement>("jobs-day-btn"),
        week: required<HTMLButtonElement>("jobs-week-btn"),
        all: required<HTMLButtonElement>("jobs-all-btn"),
      },
      search: required<HTMLInputElement>("jobs-search"),
      kpis: required<HTMLDivElement>("jobs-kpis"),
      note: required<HTMLParagraphElement>("jobs-note"),
      runtimes: required<HTMLDivElement>("runtimes"),
      runtimesEmpty: required<HTMLParagraphElement>("runtimes-empty"),
      stateFilter: required<HTMLDivElement>("jobs-state-filter"),
      grid: required<HTMLDivElement>("jobs-grid"),
      empty: required<HTMLParagraphElement>("jobs-empty"),
      moreBtn: required<HTMLButtonElement>("jobs-more-btn"),
    },

    tooltip: required<HTMLDivElement>("tooltip"),
    whatsNew: getWhatsNewElements(),
  };
}

export type AppElements = ReturnType<typeof getElements>;
