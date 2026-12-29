// The dashboard: reads the summary of every capsule tag, then the records of the tag the page is
// about, and draws either the tag's overview or one of its Dandisets, as the query string says. The
// Status tab is about no tag: it reads only the jobs, and reads nothing of the records until left.
// The query string holds where the page is and how it is set up (see lib/route.ts and
// lib/pageState.ts). Following a link to another view pushes another, set up as that view was last
// left, so the browser's Back button walks back through them; setting a control replaces it in place,
// so that every view, as it stands, can be reloaded and linked to.
import { errorMessage } from "@brain-bbqs/utils";
import type { Capsule } from "../lib/capsules";
import { SourceError, type FetchText } from "../lib/fetchText";
import { queryFacets, unfilteredFacets } from "../lib/facets";
import { matchesControls } from "../lib/filters";
import { formatClock, plural, type Clock } from "../lib/format";
import { dandisetsByIssue, matchesIssueQuery, parseIssueQuery } from "../lib/issueQuery";
import { hasTag, suggestIssueTerms, suggestionTip, toggleTag } from "../lib/issueSuggestions";
import { ISSUE_ORDERS, issueKey, orderIssues, validatorsOf, type CommonIssue } from "../lib/issues";
import { MATRIX_ORDERS, buildMatrix, orderMatrix } from "../lib/matrix";
import {
  DEFAULT_DANDISET_PAGE,
  DEFAULT_GRID_TAB,
  DEFAULT_ISSUES_TAB,
  readDandisetPage,
  readDandisetsTab,
  readGridTab,
  readIssueFilter,
  readIssuesTab,
  readStatusTab,
  writeDandisetPage,
  writeDandisetsTab,
  writeGridTab,
  writeIssueFilter,
  writeIssuesTab,
  writeStatusTab,
  type DandisetPageState,
  type GridTabState,
  type IssuesTabState,
} from "../lib/pageState";
import { loadResults, loadSummary, loadRunTags, loadTagRecords, type TagRecords } from "../lib/records";
import { EMPTY_ROUTE, VIEWS, readRoute, tabOf, writeRoute, type Route, type View } from "../lib/route";
import type { TagSummary } from "../lib/summary";
import { renderCommonIssues, renderQueryNotes, type IssueTags, type OpenRows } from "./commonIssues";
import { createDandisetView, type DandisetContext, type ResultsState } from "./dandiset";
import type { DandisetLinks } from "./dandisetLinks";
import { dandisetRows } from "./dandisets";
import { createDandisetsView } from "./dandisetsView";
import type { AppElements } from "./elements";
import { followInPlace, press } from "./dom";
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
/** How long the URL waits for typing in a search to pause, as Safari throttles frequent history updates. */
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
  return errorMessage(error);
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
  /** How the Common Issues and the Issue Grid tabs were last set up, besides the filters they share. */
  let issuesTab: IssuesTabState = DEFAULT_ISSUES_TAB;
  let gridTab: GridTabState = DEFAULT_GRID_TAB;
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
  /** The tag of the last view about one, as its URL names it (null for the newest), which the tabs keep. */
  let lastTag: string | null = route.tag;

  // ---------------------------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------------------------

  /** The newest tag, which a URL that names none is about. */
  const newestTag = (): string | null => summary[0]?.tag ?? null;

  /**
   * How the view a link leads to is set up: as it was last left, or for a view it has not been in (another
   * Dandiset, or another tag's issues) as it starts.
   */
  function stateOf(target: Route): URLSearchParams {
    const params = new URLSearchParams();
    const sameTag = (target.tag ?? newestTag()) === shownTag;
    if (target.dandiset !== null) {
      if (sameTag && target.dandiset === route.dandiset) {
        // Pinned to another issue, or to none, this Dandiset starts again at its first page.
        const state = dandisetView.state;
        writeDandisetPage(
          params,
          target.issue === route.issue ? state : { ...state, shown: DEFAULT_DANDISET_PAGE.shown },
        );
      }
      return params;
    }
    switch (target.view) {
      case "status":
        writeStatusTab(params, jobsView.state);
        break;
      case "dandisets":
        writeDandisetsTab(params, dandisetsView.state);
        break;
      case "issues":
        // Another tag starts its issues unfiltered, all of them closed.
        if (sameTag) writeIssueFilter(params, issueControls.filter);
        writeIssuesTab(params, sameTag ? issuesTab : { ...issuesTab, all: false, open: new Set() });
        break;
      case "grid":
        if (sameTag) writeIssueFilter(params, issueControls.filter);
        writeGridTab(params, gridTab);
        break;
    }
    return params;
  }

  function href(target: Route): string {
    return `${win.location.pathname}${writeRoute(win.location.search, target, stateOf(target))}`;
  }

  /** A write of the URL waiting for typing to pause. */
  let urlWrite: number | undefined;

  /** Puts how the view shown is set up in its URL, in place. */
  function writeUrl(): void {
    win.clearTimeout(urlWrite);
    urlWrite = undefined;
    const { pathname, search, hash } = win.location;
    const next = `${href(route)}${hash}`;
    if (next !== `${pathname}${search}${hash}`) win.history.replaceState(win.history.state, "", next);
  }

  /** Puts a write still waiting in the URL now, before the URL is read or added to. */
  function flushUrl(): void {
    if (urlWrite !== undefined) writeUrl();
  }

  /** A person set a control: the links to other views follow at once, and the URL once any typing pauses. */
  function stateChanged(typing: boolean): void {
    renderLinks();
    if (typing) {
      win.clearTimeout(urlWrite);
      urlWrite = win.setTimeout(writeUrl, SEARCH_URL_DELAY_MS);
    } else {
      writeUrl();
    }
  }

  function navigate(next: Route): void {
    flushUrl();
    win.history.pushState(null, "", href(next));
    void render();
    win.scrollTo({ top: 0 });
  }

  const dandisetRoute = (dandiset: string, issue?: string): Route => ({
    tag: shownTag,
    view: "dandisets",
    dandiset,
    issue: issue ?? null,
  });
  const dandisetLinks: DandisetLinks = {
    href: (dandiset, issue) => href(dandisetRoute(dandiset, issue)),
    open: (dandiset, issue) => navigate(dandisetRoute(dandiset, issue)),
  };
  const dandisetsView = createDandisetsView(els.dandisets, dandisetLinks, tooltip, win, stateChanged);

  /** Adds the capsule tag of every run the records name to `runs`, for the tooltips of the Status tab's grid. */
  async function readRunTags(runs: Map<string, string>): Promise<void> {
    const options = { fresh: revalidate };
    // Read on its own, since the page's reading of the summary shows its progress in place of the tab.
    const known = await loadSummary(fetchText, options);
    await loadRunTags(
      known.map((each) => each.tag),
      fetchText,
      runs,
      options,
    );
  }

  const jobsView = createJobsView(els.jobs, fetchText, tooltip, win, clock, stateChanged, dandisetLinks, readRunTags);

  /** A tab of the tag the page was last about (as a bare URL leaves it, the newest), as it was left. */
  const tabRoute = (view: View): Route => ({ ...EMPTY_ROUTE, tag: lastTag, view });
  for (const view of VIEWS) followInPlace(els.tabs[view], () => navigate(tabRoute(view)));

  const backRoute = (): Route => ({ ...EMPTY_ROUTE, tag: shownTag, view: "dandisets" });
  followInPlace(els.backLink, () => navigate(backRoute()));

  /** Points every link to another view of the page at that view as it was last left. */
  function renderLinks(): void {
    const active = tabOf(route);
    for (const view of VIEWS) {
      const tab = els.tabs[view];
      tab.href = href(tabRoute(view));
      tab.classList.toggle("active", view === active);
      if (view === active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    els.backLink.href = href(backRoute());
    if (route.dandiset !== null) els.unpinIssueLink.href = href({ ...route, issue: null });
    renderTagSelector();
  }

  win.addEventListener("popstate", () => {
    // The entry left behind keeps the state it had; a write still waiting belonged to it.
    win.clearTimeout(urlWrite);
    urlWrite = undefined;
    void render();
  });

  // ---------------------------------------------------------------------------------------------
  // The overview of a tag
  // ---------------------------------------------------------------------------------------------

  /** Redraws the issues for the filters, from the first few again, and keeps the URL up with them. */
  function onIssueFilter(typing: boolean): void {
    issuesTab = { ...issuesTab, all: false };
    renderIssues();
    stateChanged(typing);
  }

  const issueControls = createFilterControls(
    { search: els.issueSearch, severities: els.issueSeverityFilter, validators: els.issueValidatorFilter },
    (_filter, typing) => onIssueFilter(typing),
    { searchTags: true },
  );

  const issueTags: IssueTags = {
    has: (key, value) => hasTag(issueControls.filter.query, key, value),
    toggle: (key, value) => {
      issueControls.setQuery(toggleTag(issueControls.filter.query, key, value));
      onIssueFilter(false);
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

  /** The issues of the Common Issues tab a person opened, by name. */
  const openIssues: OpenRows = {
    has: (key) => issuesTab.open.has(key),
    set: (key, open) => {
      const next = new Set(issuesTab.open);
      if (open) next.add(key);
      else next.delete(key);
      issuesTab = { ...issuesTab, open: next };
      stateChanged(false);
    },
  };

  /** Sets the issues up anew from a control a person used. */
  function setIssues(next: Partial<IssuesTabState>, grid: GridTabState = gridTab): void {
    issuesTab = { ...issuesTab, ...next };
    gridTab = grid;
    pressIssueControls();
    renderIssues();
    stateChanged(false);
  }

  function pressIssueControls(): void {
    press(els.issueSort, issuesTab.order);
    press(els.issueSortDirection, issuesTab.ascending ? "ascending" : "descending");
    press(els.matrixSort, gridTab.order);
  }

  els.issuesMoreBtn.addEventListener("click", () => setIssues({ all: true }));
  renderMatrixLegend(els.matrixLegend);
  for (const order of MATRIX_ORDERS) els.matrixSort[order].addEventListener("click", () => setIssues({}, { order }));
  for (const order of ISSUE_ORDERS) els.issueSort[order].addEventListener("click", () => setIssues({ order }));
  els.issueSortDirection.ascending.addEventListener("click", () => setIssues({ ascending: true }));
  els.issueSortDirection.descending.addEventListener("click", () => setIssues({ ascending: false }));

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
    issueControls.setCounts(queryFacets(all, query, dandisetsOf), unfilteredFacets(all));
    const issues = all.filter(
      (issue) => matchesControls(issue, filter) && matchesIssueQuery(issue, query, dandisetsOf),
    );
    renderCommonIssues(
      { list: els.issuesList, empty: els.issuesEmpty, more: els.issuesMoreBtn, count: els.issuesCount },
      orderIssues(issues, issuesTab.order, issuesTab.ascending),
      all.length,
      records.state,
      issuesTab.all ? Infinity : ISSUES_SHOWN,
      dandisetLinks,
      issueTags,
      openIssues,
    );
    if (records.commonIssues === null) els.issuesEmpty.textContent = "The issues of this capsule tag were not counted.";
    const matrix = orderMatrix(
      buildMatrix(issues.slice(0, MATRIX_ROWS), records.state ?? [], records.capsules),
      gridTab.order,
    );
    renderMatrix(els.matrix, els.matrixEmpty, els.matrixCount, matrix, issues.length, dandisetLinks, tooltip);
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
      // A tag just picked folds the list back up, and starts its issues unfiltered, all of them closed.
      tagsExpanded = false;
      issueControls.reset();
      issuesTab = { ...issuesTab, all: false, open: new Set() };
      controlsTag = tag;
    }
    renderTagsBar();
    const row = summary.find((each) => each.tag === tag) ?? null;
    renderTagDetails(els.tagVersions, els.tagRecordsLink, tag);
    renderStatusLegend(els.statusLegend, summary);
    renderKpis(els.kpis, row, loaded);
    const severities = loaded.capsules.flatMap((capsule) => (capsule.severities ? [capsule.severities] : []));
    renderLegend(els.dandisets.severityLegend, severityLegend(severities));
    issueControls.setValidators(validatorsOf(loaded.commonIssues ?? []));
    // A tab of the issues draws them once it has set their filters up as its URL says (see applyTab).
    if (tabOf(route) === "dandisets") renderIssues();
    dandisetsView.render(dandisetRows(loaded.capsules, loaded.state));
    els.dashboardNote.hidden = row !== null;
    els.dashboardNote.textContent = row === null ? `Capsule tag ${tag} is not in the summary of the records.` : "";
  }

  // ---------------------------------------------------------------------------------------------
  // One Dandiset
  // ---------------------------------------------------------------------------------------------

  const dandisetView = createDandisetView(
    els,
    tooltip,
    {
      pin: (issue) => navigate({ ...route, issue }),
      retryResults: () => {
        if (route.dandiset && shownTag) {
          results.delete(`${shownTag}/${route.dandiset}`);
          showDandiset();
        }
      },
    },
    stateChanged,
    win,
    clock,
  );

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

  /** Shows the Dandiset the route names, set up as `state` says, or else as it was. */
  function showDandiset(state?: DandisetPageState): void {
    const tag = shownTag;
    const dandisetId = route.dandiset;
    if (!tag || !dandisetId) return;
    const capsule = records?.capsules.find((each) => each.dandisetId === dandisetId);
    if (capsule?.status === "successful" && !results.has(`${tag}/${dandisetId}`)) readResultsOf(tag, capsule);
    dandisetView.show(context(tag, dandisetId), state);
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
    const switchTo = (tag: string): Route => ({ ...route, tag, issue: null });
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
    renderLinks();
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

  /** Sets the tab the route is on up as its URL's `params` say, and draws it. */
  function applyTab(params: URLSearchParams): void {
    const tab = tabOf(route);
    if (tab === "dandisets") {
      dandisetsView.set(readDandisetsTab(params, dandisetsView.kept));
      return;
    }
    // The filters are both tabs', and each tab's own state is only in its own URL.
    issueControls.set(readIssueFilter(params));
    if (tab === "issues") issuesTab = readIssuesTab(params);
    else gridTab = readGridTab(params);
    pressIssueControls();
    renderIssues();
  }

  /** Shows the sections of the tab the route is on, or the Dandiset it names, as its URL's `params` say. */
  function showView(params: URLSearchParams): void {
    const tab = tabOf(route);
    const one = route.dandiset !== null;
    els.statusView.hidden = true;
    els.recordsBar.hidden = false;
    els.tagsCard.hidden = false;
    els.dashboardNote.hidden = els.dashboardNote.textContent === "";
    els.overviewView.hidden = one;
    els.dandisetView.hidden = !one;
    els.issueFilters.hidden = tab !== "issues" && tab !== "grid";
    els.issuesCard.hidden = tab !== "issues";
    els.matrixCard.hidden = tab !== "grid";
    els.dandisetsCard.hidden = tab !== "dandisets";
    tooltip.hide();
    if (one) {
      showDandiset(readDandisetPage(params));
      win.document.title = `Dandiset ${route.dandiset} · ${TITLE}`;
    } else {
      applyTab(params);
      win.document.title = TAB_TITLES[tab];
    }
    els.issueSearchNote.hidden = els.issueFilters.hidden || els.issueSearchNote.childElementCount === 0;
    renderLinks();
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
  /** Draws the view the URL is of, as it sets it up, then writes in it what the view could not take. */
  async function render(): Promise<void> {
    flushUrl();
    route = readRoute(win.location.search);
    const params = new URLSearchParams(win.location.search);
    const ticket = ++rendering;
    if (tabOf(route) === "status") {
      jobsView.set(readStatusTab(params, jobsView.keptCellSize));
      showStatus();
      writeUrl();
      return;
    }
    lastTag = route.tag;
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
    els.loadCard.hidden = true;
    els.dashboard.hidden = false;
    showView(params);
    writeUrl();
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
      // The URL takes anything still waiting while it is still of the tag shown.
      flushUrl();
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
