// The dashboard: reads the summary of every capsule tag, then the records of the tag the page is
// about, and draws either the tag's overview or one of its Dandisets, as the query string says.
// Following a link changes the query string in place, so every view can be linked to and the
// browser's Back button walks back through them.
import { SourceError, type FetchText } from "../lib/fetchText";
import { matchesIssue } from "../lib/filters";
import { validatorsOf } from "../lib/issues";
import { buildMatrix } from "../lib/matrix";
import { loadResults, loadSummary, loadTagRecords, type TagRecords } from "../lib/records";
import { readRoute, writeRoute, type Route } from "../lib/route";
import { ISSUE_SEVERITIES, type IssueSeverity } from "../lib/severity";
import type { TagSummary } from "../lib/summary";
import { renderCommonIssues, type DandisetLinks } from "./commonIssues";
import { createDandisetView, type DandisetContext, type ResultsState } from "./dandiset";
import { dandisetRows, renderDandisetsTable, type Sort } from "./dandisets";
import type { AppElements } from "./elements";
import { followInPlace } from "./dom";
import { createFilterControls } from "./filterControls";
import { renderLegend } from "./marks";
import { renderMatrix, renderMatrixLegend } from "./matrix";
import { renderKpis, renderStatusLegend, renderTagBar, renderTagsTable } from "./overview";
import { SEVERITY_LEGEND } from "./palette";
import { createTooltip } from "./tooltip";

const ISSUES_SHOWN = 12;
const MATRIX_ROWS = 15;
const TITLE = "DANDI Validations";

export interface App {
  start(): Promise<void>;
}

function message(error: unknown): string {
  if (error instanceof SourceError) {
    return error.notFound ? "GitHub has no such file: it may not have been published yet." : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function createApp(els: AppElements, fetchText: FetchText, win: Window = window): App {
  const tooltip = createTooltip(els.tooltip);
  let summary: TagSummary[] = [];
  const tags = new Map<string, Promise<TagRecords>>();
  const results = new Map<string, ResultsState>();
  let records: TagRecords | null = null;
  let shownTag: string | null = null;
  let issuesShown = ISSUES_SHOWN;
  let sort: Sort = { key: "issues", descending: true };
  let dandisetQuery = "";
  let route: Route = readRoute(win.location.search);

  // ---------------------------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------------------------

  function href(next: Route): string {
    return `${win.location.pathname}${writeRoute(win.location.search, next)}`;
  }

  function navigate(next: Route): void {
    win.history.pushState(null, "", href(next));
    void render();
    win.scrollTo({ top: 0 });
  }

  const dandisetLinks: DandisetLinks = {
    href: (dandiset, issue) => href({ tag: shownTag, dandiset, issue: issue ?? null }),
    open: (dandiset, issue) => navigate({ tag: shownTag, dandiset, issue: issue ?? null }),
  };

  win.addEventListener("popstate", () => void render());
  els.tagSelect.addEventListener("change", () =>
    navigate({ tag: els.tagSelect.value, dandiset: route.dandiset, issue: null }),
  );
  followInPlace(els.backLink, () => navigate({ tag: shownTag, dandiset: null, issue: null }));

  // ---------------------------------------------------------------------------------------------
  // The overview of a tag
  // ---------------------------------------------------------------------------------------------

  const issueControls = createFilterControls(
    { search: els.issueSearch, severities: els.issueSeverityFilter, validator: els.issueValidatorFilter },
    () => {
      issuesShown = ISSUES_SHOWN;
      renderIssues();
    },
  );
  els.issuesMoreBtn.addEventListener("click", () => {
    issuesShown = Infinity;
    renderIssues();
  });
  els.dandisetSearch.addEventListener("input", () => {
    dandisetQuery = els.dandisetSearch.value;
    renderDandisets();
  });
  renderStatusLegend(els.statusLegend);
  renderMatrixLegend(els.matrixLegend);
  renderLegend(els.severityLegend, SEVERITY_LEGEND);

  function renderIssues(): void {
    if (!records) return;
    const all = records.commonIssues ?? [];
    const issues = all.filter((issue) => matchesIssue(issue, issueControls.filter, issue.exampleId));
    els.issuesCard.hidden = records.commonIssues === null;
    els.matrixCard.hidden = records.commonIssues === null || records.state === null;
    renderCommonIssues(
      { list: els.issuesList, empty: els.issuesEmpty, more: els.issuesMoreBtn, count: els.issuesCount },
      issues,
      all.length,
      records.state,
      issuesShown,
      dandisetLinks,
    );
    if (records.state !== null) {
      const matrix = buildMatrix(issues.slice(0, MATRIX_ROWS), records.state, records.capsules);
      renderMatrix(els.matrix, els.matrixEmpty, els.matrixCount, matrix, issues.length, dandisetLinks, tooltip);
    }
  }

  function renderDandisets(): void {
    if (!records) return;
    renderDandisetsTable(
      els.dandisetsTable,
      els.dandisetsEmpty,
      dandisetRows(records.capsules, records.state),
      dandisetQuery,
      sort,
      (next) => {
        sort = next;
        renderDandisets();
      },
      dandisetLinks,
      tooltip,
    );
  }

  function renderTag(tag: string, loaded: TagRecords): void {
    records = loaded;
    shownTag = tag;
    const row = summary.find((each) => each.tag === tag) ?? null;
    renderTagsTable(
      els.tagsTable,
      summary,
      tag,
      {
        href: (each) => href({ tag: each, dandiset: null, issue: null }),
        select: (each) => navigate({ tag: each, dandiset: null, issue: null }),
      },
      tooltip,
    );
    renderTagBar(els.tagSelect, els.tagVersions, els.tagRecordsLink, summary, tag);
    renderKpis(els.kpis, row, loaded);
    issueControls.reset();
    issuesShown = ISSUES_SHOWN;
    const issues = loaded.commonIssues ?? [];
    const counts = Object.fromEntries(ISSUE_SEVERITIES.map((severity) => [severity, 0])) as Record<
      IssueSeverity,
      number
    >;
    for (const issue of issues) counts[issue.severity]++;
    issueControls.setCounts(counts);
    issueControls.setValidators(validatorsOf(issues));
    renderIssues();
    renderDandisets();
    els.dashboardNote.hidden = row !== null;
    els.dashboardNote.textContent = row === null ? `Capsule tag ${tag} is not in the summary of the records.` : "";
  }

  // ---------------------------------------------------------------------------------------------
  // One Dandiset
  // ---------------------------------------------------------------------------------------------

  const dandisetView = createDandisetView(els, tooltip, {
    issueHref: (issue) => href({ ...route, issue }),
    pin: (issue) => navigate({ ...route, issue }),
    retryResults: () => {
      if (route.dandiset && shownTag) {
        results.delete(`${shownTag}/${route.dandiset}`);
        showDandiset();
      }
    },
  });

  function context(tag: string, dandisetId: string): DandisetContext {
    const capsule = records?.capsules.find((each) => each.dandisetId === dandisetId) ?? null;
    const line = records?.state?.find((each) => each.dandisetId === dandisetId) ?? null;
    const state = results.get(`${tag}/${dandisetId}`) ?? { kind: "none" };
    return { tag, dandisetId, capsule, line, results: state, pinnedIssue: route.issue };
  }

  function isShowing(tag: string, dandisetId: string): boolean {
    return shownTag === tag && route.dandiset === dandisetId;
  }

  function readResultsOf(tag: string, dandisetId: string): void {
    const key = `${tag}/${dandisetId}`;
    results.set(key, { kind: "loading", loaded: 0, total: null });
    loadResults(dandisetId, tag, fetchText, {
      onProgress: (progress) => {
        results.set(key, { kind: "loading", loaded: progress.loaded, total: progress.total });
        if (isShowing(tag, dandisetId)) dandisetView.showProgress(context(tag, dandisetId));
      },
    }).then(
      (read) => {
        results.set(key, read === null ? { kind: "unpublished" } : { kind: "loaded", results: read });
        if (isShowing(tag, dandisetId)) dandisetView.show(context(tag, dandisetId));
      },
      (error: unknown) => {
        results.set(key, { kind: "error", message: `The full results could not be read. ${message(error)}` });
        if (isShowing(tag, dandisetId)) dandisetView.show(context(tag, dandisetId));
      },
    );
  }

  function showDandiset(): void {
    const tag = shownTag;
    const dandisetId = route.dandiset;
    if (!tag || !dandisetId) return;
    const capsule = records?.capsules.find((each) => each.dandisetId === dandisetId);
    if (capsule?.status === "successful" && !results.has(`${tag}/${dandisetId}`)) readResultsOf(tag, dandisetId);
    dandisetView.show(context(tag, dandisetId));
  }

  // ---------------------------------------------------------------------------------------------
  // Loading and drawing
  // ---------------------------------------------------------------------------------------------

  function showLoadError(text: string): void {
    els.dashboard.hidden = true;
    els.loadCard.hidden = false;
    els.loadTitle.textContent = "The records could not be loaded";
    els.loadProgress.parentElement?.setAttribute("hidden", "");
    els.loadStatus.hidden = true;
    els.loadError.textContent = text;
    els.loadError.hidden = false;
    els.retryLoadBtn.hidden = false;
  }

  function showLoading(text: string): void {
    els.loadCard.hidden = false;
    els.loadTitle.textContent = "Loading the records";
    els.loadProgress.parentElement?.removeAttribute("hidden");
    els.loadStatus.hidden = false;
    els.loadStatus.textContent = text;
    els.loadError.hidden = true;
    els.retryLoadBtn.hidden = true;
  }

  function recordsOf(tag: string): Promise<TagRecords> {
    let loading = tags.get(tag);
    if (!loading) {
      loading = loadTagRecords(tag, fetchText);
      tags.set(tag, loading);
      loading.catch(() => tags.delete(tag));
    }
    return loading;
  }

  function showView(): void {
    const one = route.dandiset !== null;
    els.overviewView.hidden = one;
    els.tagsCard.hidden = one;
    els.dandisetView.hidden = !one;
    tooltip.hide();
    if (one) {
      showDandiset();
      win.document.title = `Dandiset ${route.dandiset} · ${TITLE}`;
    } else {
      win.document.title = TITLE;
    }
  }

  let rendering = 0;
  async function render(): Promise<void> {
    // A fragment change (What's New's #changelog) is a popstate too, and may come before the summary.
    if (summary.length === 0) return;
    route = readRoute(win.location.search);
    const tag = route.tag ?? summary[0].tag;
    const ticket = ++rendering;
    els.tagError.hidden = true;
    if (tag !== shownTag) {
      if (records === null) showLoading(`Reading the records of ${tag}…`);
      else els.dashboard.classList.add("is-loading");
      let loaded: TagRecords;
      try {
        loaded = await recordsOf(tag);
      } catch (error) {
        if (ticket !== rendering) return;
        els.dashboard.classList.remove("is-loading");
        const text = `The records of capsule tag ${tag} could not be loaded. ${message(error)}`;
        if (records === null) {
          showLoadError(text);
        } else {
          els.tagErrorMessage.textContent = text;
          els.tagError.hidden = false;
          els.tagSelect.value = shownTag ?? "";
        }
        return;
      }
      if (ticket !== rendering) return;
      els.dashboard.classList.remove("is-loading");
      renderTag(tag, loaded);
    }
    els.loadCard.hidden = true;
    els.dashboard.hidden = false;
    showView();
  }

  els.retryTagBtn.addEventListener("click", () => void render());

  async function start(): Promise<void> {
    showLoading("Reading the summary of every capsule tag from GitHub…");
    try {
      summary = await loadSummary(fetchText);
    } catch (error) {
      showLoadError(message(error));
      return;
    }
    await render();
  }

  els.retryLoadBtn.addEventListener("click", () => void start());

  return { start };
}
