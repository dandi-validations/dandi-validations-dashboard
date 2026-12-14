// The dashboard: reads the summary of every capsule tag, then the records of the tag the page is
// about, and draws either the tag's overview or one of its Dandisets, as the query string says. The
// Status tab is about no tag: it reads only the jobs, and reads nothing of the records until left.
// Following a link changes the query string in place, so every view can be linked to and the
// browser's Back button walks back through them.
import type { Capsule } from "../lib/capsules";
import { SourceError, type FetchText } from "../lib/fetchText";
import { matchesControls, type IssueFilter } from "../lib/filters";
import { formatClock, plural, type Clock } from "../lib/format";
import { dandisetsByIssue, matchesIssueQuery, parseIssueQuery } from "../lib/issueQuery";
import { hasTag, suggestIssueTerms, suggestionTip, toggleTag } from "../lib/issueSuggestions";
import { issueKey, orderIssues, validatorsOf, type CommonIssue, type IssueOrder } from "../lib/issues";
import { buildMatrix, orderMatrix, type MatrixOrder } from "../lib/matrix";
import { loadResults, loadSummary, loadTagRecords, type TagRecords } from "../lib/records";
import { EMPTY_ROUTE, VIEWS, readRoute, tabOf, writeRoute, type Route, type View } from "../lib/route";
import { ISSUE_SEVERITIES, type IssueSeverity } from "../lib/severity";
import type { TagSummary } from "../lib/summary";
import { renderCommonIssues, renderQueryNotes, type DandisetLinks, type IssueTags } from "./commonIssues";
import { createDandisetView, type DandisetContext, type ResultsState } from "./dandiset";
import { dandisetRows, renderDandisetsTable, type Sort } from "./dandisets";
import type { AppElements } from "./elements";
import { followInPlace } from "./dom";
import { createFilterControls } from "./filterControls";
import { createIssueSearch } from "./issueSearch";
import { createJobsView } from "./jobs";
import { renderLegend } from "./marks";
import { renderMatrix, renderMatrixLegend } from "./matrix";
import { renderKpis, renderStatusLegend, renderTagDetails, renderTagsTable } from "./overview";
import { severityLegend } from "./palette";
import { createTooltip } from "./tooltip";

const ISSUES_SHOWN = 12;
const NO_DANDISETS: ReadonlySet<string> = new Set();
/** How long the URL waits for typing in the search to pause, as Safari throttles frequent history updates. */
const SEARCH_URL_DELAY_MS = 300;
const MATRIX_ROWS = 15;
const TITLE = "DANDI Validations";
const TAB_TITLES: Record<View, string> = {
  dandisets: TITLE,
  issues: `Common Issues · ${TITLE}`,
  grid: `Issue Grid · ${TITLE}`,
  status: `Status · ${TITLE}`,
};

export interface App {
  start(): Promise<void>;
}

function message(error: unknown): string {
  if (error instanceof SourceError) {
    return error.notFound ? "GitHub has no such file: it may not have been published yet." : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function createApp(els: AppElements, fetchText: FetchText, win: Window = window, clock: Clock = {}): App {
  const tooltip = createTooltip(els.tooltip);
  let summary: TagSummary[] = [];
  const tags = new Map<string, Promise<TagRecords>>();
  const results = new Map<string, ResultsState>();
  let records: TagRecords | null = null;
  /** The Dandisets with each issue of the records shown, worked out the first time a search asks. */
  let issueDandisets: Map<string, ReadonlySet<string>> | null = null;
  let shownTag: string | null = null;
  let issuesShown = ISSUES_SHOWN;
  let sort: Sort = { key: "dandiset", descending: false };
  let matrixOrder: MatrixOrder = "id";
  let issueOrder: IssueOrder = "dandisets";
  let issuesAscending = false;
  let dandisetQuery = "";
  /** Whether every tag of the summary is shown, or only the versions of the one picked. */
  let tagsExpanded = false;
  /** The tag the issue filters were last set up for: a refresh of the same tag keeps them. */
  let controlsTag: string | null = null;
  /** Whether to revalidate every read with GitHub, as every read is once the records were refreshed. */
  let revalidate = false;
  /** The summary while it is being read, so that two views asking for it share one read. */
  let summaryRead: Promise<boolean> | null = null;
  let summaryLoaded = false;
  let route: Route = readRoute(win.location.search);

  // ---------------------------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------------------------

  function href(next: Route): string {
    return `${win.location.pathname}${writeRoute(win.location.search, next)}`;
  }

  /** A search typed but not yet in the URL, which catches up once typing pauses. */
  let searchWrite: number | undefined;

  function writeSearchSoon(): void {
    win.clearTimeout(searchWrite);
    searchWrite = win.setTimeout(flushSearch, SEARCH_URL_DELAY_MS);
  }

  /** Puts a search still waiting in the URL now, before the URL is read or added to. */
  function flushSearch(): void {
    if (searchWrite === undefined) return;
    win.clearTimeout(searchWrite);
    searchWrite = undefined;
    win.history.replaceState(win.history.state, "", href(route));
  }

  function navigate(next: Route): void {
    flushSearch();
    win.history.pushState(null, "", href(next));
    void render();
    win.scrollTo({ top: 0 });
  }

  const dandisetRoute = (dandiset: string, issue?: string): Route => ({
    tag: shownTag,
    view: "dandisets",
    dandiset,
    issue: issue ?? null,
    search: null,
  });
  const dandisetLinks: DandisetLinks = {
    href: (dandiset, issue) => href(dandisetRoute(dandiset, issue)),
    open: (dandiset, issue) => navigate(dandisetRoute(dandiset, issue)),
  };

  const jobsView = createJobsView(els.jobs, fetchText, tooltip, win, clock);

  /** A tab of the tag the page shows (as a bare URL leaves it, the newest), keeping its search. */
  const tabRoute = (view: View): Route => ({ ...EMPTY_ROUTE, tag: route.tag, view, search: route.search });
  for (const view of VIEWS) followInPlace(els.tabs[view], () => navigate(tabRoute(view)));

  function renderTabs(): void {
    const active = tabOf(route);
    for (const view of VIEWS) {
      const tab = els.tabs[view];
      tab.href = href(tabRoute(view));
      tab.classList.toggle("active", view === active);
      if (view === active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  }

  win.addEventListener("popstate", () => {
    // The entry left behind keeps the search it had; a search still waiting belonged to it.
    win.clearTimeout(searchWrite);
    searchWrite = undefined;
    void render();
  });
  followInPlace(els.backLink, () => navigate({ ...EMPTY_ROUTE, tag: shownTag, view: "dandisets" }));

  // ---------------------------------------------------------------------------------------------
  // The overview of a tag
  // ---------------------------------------------------------------------------------------------

  /** Redraws the issues for the filters, and keeps the URL and the tabs' links up with the search. */
  function onIssueFilter(filter: IssueFilter): void {
    issuesShown = ISSUES_SHOWN;
    const search = filter.query.trim() || null;
    if (search !== route.search) {
      route = { ...route, search };
      writeSearchSoon();
      renderTabs();
    }
    renderIssues();
  }

  const issueControls = createFilterControls(
    { search: els.issueSearch, severities: els.issueSeverityFilter, validator: els.issueValidatorFilter },
    onIssueFilter,
  );

  const issueTags: IssueTags = {
    has: (key, value) => hasTag(issueControls.filter.query, key, value),
    toggle: (key, value) => {
      issueControls.setQuery(toggleTag(issueControls.filter.query, key, value));
      onIssueFilter(issueControls.filter);
      // Brings the search back into view, so that what the click did can be seen.
      const top = els.issueFilters.getBoundingClientRect().top;
      const header = win.document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
      if (top < header) win.scrollTo({ top: win.scrollY + top - header - 12, behavior: "smooth" });
    },
  };
  createIssueSearch(
    { input: els.issueSearch, list: els.issueSearchSuggestions },
    (query, caret) => {
      const issues = (records?.commonIssues ?? []).filter((issue) => matchesControls(issue, issueControls.filter));
      return suggestIssueTerms(query, caret, issues, dandisetsOf);
    },
    suggestionTip,
  );

  /** Puts the route's search in the issue filters, redrawing the issues if it changed. */
  function applySearch(): void {
    const query = route.search ?? "";
    if (issueControls.filter.query.trim() === query) return;
    issueControls.setQuery(query);
    issuesShown = ISSUES_SHOWN;
    renderIssues();
  }
  els.issuesMoreBtn.addEventListener("click", () => {
    issuesShown = Infinity;
    renderIssues();
  });
  els.dandisetSearch.addEventListener("input", () => {
    dandisetQuery = els.dandisetSearch.value;
    renderDandisets();
  });
  renderMatrixLegend(els.matrixLegend);
  for (const [order, button] of Object.entries(els.matrixSort) as [MatrixOrder, HTMLButtonElement][]) {
    button.addEventListener("click", () => {
      matrixOrder = order;
      for (const [other, otherButton] of Object.entries(els.matrixSort)) {
        otherButton.setAttribute("aria-pressed", String(other === order));
      }
      renderIssues();
    });
  }

  for (const [order, button] of Object.entries(els.issueSort) as [IssueOrder, HTMLButtonElement][]) {
    button.addEventListener("click", () => {
      issueOrder = order;
      for (const [other, otherButton] of Object.entries(els.issueSort)) {
        otherButton.setAttribute("aria-pressed", String(other === order));
      }
      renderIssues();
    });
  }

  for (const [direction, button] of Object.entries(els.issueSortDirection)) {
    button.addEventListener("click", () => {
      issuesAscending = direction === "ascending";
      for (const [other, otherButton] of Object.entries(els.issueSortDirection)) {
        otherButton.setAttribute("aria-pressed", String(other === direction));
      }
      renderIssues();
    });
  }

  function dandisetsOf(issue: CommonIssue): ReadonlySet<string> {
    issueDandisets ??= dandisetsByIssue(records?.commonIssues ?? [], records?.state ?? null);
    return issueDandisets.get(issueKey(issue)) ?? NO_DANDISETS;
  }

  function renderIssues(): void {
    if (!records) return;
    const all = records.commonIssues ?? [];
    const filter = issueControls.filter;
    const query = parseIssueQuery(filter.query);
    renderQueryNotes(els.issueSearchNote, query.notes);
    const issues = all.filter(
      (issue) => matchesControls(issue, filter) && matchesIssueQuery(issue, query, dandisetsOf),
    );
    renderCommonIssues(
      { list: els.issuesList, empty: els.issuesEmpty, more: els.issuesMoreBtn, count: els.issuesCount },
      orderIssues(issues, issueOrder, issuesAscending),
      all.length,
      records.state,
      issuesShown,
      dandisetLinks,
      issueTags,
    );
    if (records.commonIssues === null) els.issuesEmpty.textContent = "The issues of this capsule tag were not counted.";
    const matrix = orderMatrix(
      buildMatrix(issues.slice(0, MATRIX_ROWS), records.state ?? [], records.capsules),
      matrixOrder,
    );
    renderMatrix(els.matrix, els.matrixEmpty, els.matrixCount, matrix, issues.length, dandisetLinks, tooltip);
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

  function renderTagsBar(): void {
    els.tagsCard.classList.toggle("collapsed", !tagsExpanded);
    els.tagsToggle.setAttribute("aria-expanded", String(tagsExpanded));
    els.tagsToggleLabel.textContent = tagsExpanded
      ? "Hide the capsule tags"
      : `Show all ${plural(summary.length, "capsule tag")}`;
  }
  function showTags(expanded: boolean): void {
    tagsExpanded = expanded;
    renderTagsBar();
  }
  els.tagsToggle.addEventListener("click", () => showTags(!tagsExpanded));
  // As a dropdown does, the tags fold away on a click anywhere else, or on Escape.
  win.document.addEventListener("click", (event) => {
    if (tagsExpanded && event.target instanceof Node && !els.tagsCard.contains(event.target)) showTags(false);
  });
  win.document.addEventListener("keydown", (event) => {
    if (!tagsExpanded || event.key !== "Escape") return;
    showTags(false);
    els.tagsToggle.focus();
  });

  function renderTag(tag: string, loaded: TagRecords): void {
    records = loaded;
    issueDandisets = null;
    shownTag = tag;
    if (tag !== controlsTag) {
      // A tag just picked folds the list back up, and starts its issues unfiltered.
      tagsExpanded = false;
      issueControls.reset();
      issuesShown = ISSUES_SHOWN;
      controlsTag = tag;
    }
    issueControls.setQuery(route.search ?? "");
    renderTagsBar();
    const row = summary.find((each) => each.tag === tag) ?? null;
    renderTagDetails(els.tagVersions, els.tagRecordsLink, tag);
    renderStatusLegend(els.statusLegend, summary);
    renderKpis(els.kpis, row, loaded);
    const severities = loaded.capsules.flatMap((capsule) => (capsule.severities ? [capsule.severities] : []));
    renderLegend(els.severityLegend, severityLegend(severities));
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

  function readResultsOf(tag: string, capsule: Capsule): void {
    const { dandisetId } = capsule;
    const key = `${tag}/${dandisetId}`;
    results.set(key, { kind: "loading", loaded: 0, total: null });
    loadResults(capsule, tag, fetchText, {
      fresh: revalidate,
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
    if (capsule?.status === "successful" && !results.has(`${tag}/${dandisetId}`)) readResultsOf(tag, capsule);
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
      loading = loadTagRecords(tag, fetchText, { fresh: revalidate });
      tags.set(tag, loading);
      loading.catch(() => tags.delete(tag));
    }
    return loading;
  }

  /** The tags to pick from, each a link to the same view of that tag. */
  function renderTagSelector(): void {
    if (shownTag === null) return;
    // A tag just picked starts its issues unfiltered.
    const switchTo = (tag: string): Route => ({ ...route, tag, issue: null, search: null });
    renderTagsTable(
      els.tagsTable,
      summary,
      shownTag,
      {
        href: (tag) => href(switchTo(tag)),
        select: (tag) => {
          showTags(false);
          navigate(switchTo(tag));
        },
      },
      tooltip,
      clock,
    );
  }

  /** Shows the Status tab, which is about every job rather than any capsule tag. */
  function showStatus(): void {
    renderTabs();
    els.loadCard.hidden = true;
    els.dashboard.hidden = false;
    els.dashboard.classList.remove("is-loading");
    for (const node of [els.recordsBar, els.tagsCard, els.dashboardNote, els.tagError]) node.hidden = true;
    els.overviewView.hidden = true;
    els.dandisetView.hidden = true;
    els.statusView.hidden = false;
    tooltip.hide();
    win.document.title = TAB_TITLES.status;
    jobsView.show();
  }

  /** Shows the sections of the tab the route is on, or the Dandiset it names. */
  function showView(): void {
    const tab = tabOf(route);
    const one = route.dandiset !== null;
    renderTabs();
    renderTagSelector();
    els.statusView.hidden = true;
    els.recordsBar.hidden = false;
    els.tagsCard.hidden = false;
    els.dashboardNote.hidden = els.dashboardNote.textContent === "";
    els.overviewView.hidden = one;
    els.dandisetView.hidden = !one;
    els.issueFilters.hidden = tab !== "issues" && tab !== "grid";
    els.issueSearchNote.hidden = els.issueFilters.hidden || els.issueSearchNote.childElementCount === 0;
    els.issuesCard.hidden = tab !== "issues";
    els.matrixCard.hidden = tab !== "grid";
    els.dandisetsCard.hidden = tab !== "dandisets";
    tooltip.hide();
    if (one) {
      showDandiset();
      win.document.title = `Dandiset ${route.dandiset} · ${TITLE}`;
    } else {
      win.document.title = TAB_TITLES[tab];
    }
  }

  /** Reads the summary of every capsule tag, once: whether it could be. */
  function ensureSummary(): Promise<boolean> {
    if (summaryLoaded) return Promise.resolve(true);
    if (summaryRead === null) {
      els.dashboard.hidden = true;
      showLoading("Reading the summary of every capsule tag from GitHub…");
      summaryRead = loadSummary(fetchText, { fresh: revalidate }).then(
        (read) => {
          summary = read;
          summaryLoaded = true;
          readNow();
          return true;
        },
        (error: unknown) => {
          showLoadError(message(error));
          return false;
        },
      );
      void summaryRead.finally(() => {
        summaryRead = null;
      });
    }
    return summaryRead;
  }

  let rendering = 0;
  async function render(): Promise<void> {
    flushSearch();
    route = readRoute(win.location.search);
    const ticket = ++rendering;
    if (tabOf(route) === "status") {
      showStatus();
      return;
    }
    jobsView.hide();
    // Only the first view of a tag waits for the summary, so that every later one is drawn at once. A
    // fragment change (What's New's #changelog) is a popstate too, and may come before the summary.
    if (!summaryLoaded && !(await ensureSummary())) return;
    if (ticket !== rendering || summary.length === 0) return;
    const tag = route.tag ?? summary[0].tag;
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
        }
        return;
      }
      if (ticket !== rendering) return;
      els.dashboard.classList.remove("is-loading");
      renderTag(tag, loaded);
    }
    applySearch();
    els.loadCard.hidden = true;
    els.dashboard.hidden = false;
    showView();
  }

  els.retryTagBtn.addEventListener("click", () => void render());

  function readNow(): void {
    els.recordsStatus.classList.remove("err");
    els.recordsStatus.textContent = `Records read ${formatClock(clock.now?.() ?? new Date(), clock)}`;
  }

  async function start(): Promise<void> {
    await render();
  }

  /**
   * Reads the summary and the tag's records from GitHub again, then redraws the view the page is on
   * from them, keeping its filters; any Dandiset's results are read again as it is shown. What was
   * read before is dropped only once the new records are in, so a refresh that fails changes nothing.
   */
  async function refresh(): Promise<void> {
    els.refreshBtn.disabled = true;
    els.refreshLabel.textContent = "Refreshing…";
    els.dashboard.classList.add("is-loading");
    revalidate = true;
    try {
      const fresh = await loadSummary(fetchText, { fresh: true });
      const tag = route.tag ?? fresh[0].tag;
      const loaded = await loadTagRecords(tag, fetchText, { fresh: true });
      summary = fresh;
      summaryLoaded = true;
      tags.clear();
      tags.set(tag, Promise.resolve(loaded));
      results.clear();
      shownTag = null;
      readNow();
      await render();
    } catch (error) {
      els.recordsStatus.classList.add("err");
      els.recordsStatus.textContent = `Refresh failed. ${message(error)}`;
    } finally {
      els.dashboard.classList.remove("is-loading");
      els.refreshBtn.disabled = false;
      els.refreshLabel.textContent = "Refresh";
    }
  }

  els.refreshBtn.addEventListener("click", () => void refresh());

  els.retryLoadBtn.addEventListener("click", () => void start());

  return { start };
}
