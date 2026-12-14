// The search box, severity toggles and validator picker that filter a list of issues. The common
// issues and a Dandiset's results each have a set of their own.
import { defaultFilter, type IssueFilter } from "../lib/filters";
import { formatCount } from "../lib/format";
import { ISSUE_SEVERITIES, severityLabel, type IssueSeverity } from "../lib/severity";
import { clear, el } from "./dom";
import { swatch } from "./marks";
import { severityClass } from "./palette";

export interface FilterControls {
  readonly filter: IssueFilter;
  /** How many issues of each severity there are, shown on its toggle. */
  setCounts(counts: Readonly<Record<IssueSeverity, number>>): void;
  setValidators(validators: readonly string[]): void;
  /**
   * Puts a filter in the controls, as a link or the Back button brings one, without calling back: its
   * validator only if it is one of those offered, and its search kept as typed where the two differ
   * only in spaces at their ends (which the URL leaves out).
   */
  set(filter: IssueFilter): void;
  /** Puts a search in the box, without calling back. */
  setQuery(query: string): void;
  reset(): void;
}

export interface FilterElements {
  search: HTMLInputElement;
  severities: HTMLElement;
  validator: HTMLSelectElement;
}

/** Called back with the filter as a person changes it, `typing` in the search or not. */
export type FilterChange = (filter: IssueFilter, typing: boolean) => void;

export function createFilterControls(els: FilterElements, onChange: FilterChange): FilterControls {
  let filter = defaultFilter();
  /** The validators offered, or null until they are known. */
  let offered: readonly string[] | null = null;
  const counts = new Map<IssueSeverity, HTMLSpanElement>();
  const toggles = new Map<IssueSeverity, HTMLButtonElement>();

  clear(els.severities);
  for (const severity of ISSUE_SEVERITIES) {
    const count = el("span", "chip-count");
    const toggle = el("button", "chip", swatch(severityClass(severity)), severityLabel(severity), count);
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", "true");
    toggle.addEventListener("click", () => {
      const severities = new Set(filter.severities);
      if (severities.has(severity)) severities.delete(severity);
      else severities.add(severity);
      update({ ...filter, severities }, false);
    });
    counts.set(severity, count);
    toggles.set(severity, toggle);
    els.severities.append(toggle);
  }

  function sync(): void {
    els.search.value = filter.query;
    for (const [severity, toggle] of toggles) {
      toggle.setAttribute("aria-pressed", String(filter.severities.has(severity)));
    }
    els.validator.value = filter.validator;
  }

  function update(next: IssueFilter, typing: boolean): void {
    filter = next;
    sync();
    onChange(filter, typing);
  }

  els.search.addEventListener("input", () => update({ ...filter, query: els.search.value }, true));
  els.validator.addEventListener("change", () => update({ ...filter, validator: els.validator.value }, false));

  return {
    get filter() {
      return filter;
    },
    setCounts(values) {
      for (const [severity, count] of counts) {
        count.textContent = formatCount(values[severity]);
        toggles.get(severity)?.classList.toggle("none", values[severity] === 0);
      }
    },
    setValidators(validators) {
      offered = validators;
      const options = [el("option", null, "All validators"), ...validators.map((name) => el("option", null, name))];
      options[0].value = "";
      validators.forEach((name, index) => {
        options[index + 1].value = name;
      });
      els.validator.replaceChildren(...options);
      if (filter.validator !== "" && !validators.includes(filter.validator)) filter = { ...filter, validator: "" };
      els.validator.value = filter.validator;
    },
    set(next) {
      filter = {
        query: filter.query.trim() === next.query.trim() ? filter.query : next.query,
        severities: new Set(next.severities),
        validator: offered === null || offered.includes(next.validator) ? next.validator : "",
      };
      sync();
    },
    setQuery(query) {
      filter = { ...filter, query };
      els.search.value = query;
    },
    reset() {
      filter = defaultFilter();
      sync();
    },
  };
}
