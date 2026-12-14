// The search box, severity toggles and validator picker that filter a list of issues. The common
// issues and a Dandiset's results each have a set of their own. Where the search reads qualifiers, as
// the common issues' does, a severity's toggle is its `severity:` tag, as on an issue's tags.
import { defaultFilter, type IssueFilter } from "../lib/filters";
import { formatCount } from "../lib/format";
import { hasTag, toggleTag, withSeverityTag } from "../lib/issueSuggestions";
import { ISSUE_SEVERITIES, severityKey, severityLabel, type IssueSeverity } from "../lib/severity";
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

export interface FilterOptions {
  /**
   * Whether a severity's toggle puts its `severity:` tag in the search and takes it out, pressed while
   * the search has it, rather than showing or hiding that severity apart from the search.
   */
  severityTags?: boolean;
}

export function createFilterControls(
  els: FilterElements,
  onChange: FilterChange,
  { severityTags = false }: FilterOptions = {},
): FilterControls {
  let filter = defaultFilter();
  /** The validators offered, or null until they are known. */
  let offered: readonly string[] | null = null;
  const counts = new Map<IssueSeverity, HTMLSpanElement>();
  const toggles = new Map<IssueSeverity, HTMLButtonElement>();

  clear(els.severities);
  els.severities.classList.toggle("severity-tags", severityTags);
  for (const severity of ISSUE_SEVERITIES) {
    const count = el("span", "chip-count");
    const toggle = el("button", "chip", swatch(severityClass(severity)), severityLabel(severity), count);
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      if (severityTags) {
        update({ ...filter, query: toggleTag(filter.query, "severity", severityKey(severity)) }, false);
        return;
      }
      const severities = new Set(filter.severities);
      if (severities.has(severity)) severities.delete(severity);
      else severities.add(severity);
      update({ ...filter, severities }, false);
    });
    counts.set(severity, count);
    toggles.set(severity, toggle);
    els.severities.append(toggle);
  }

  function pressToggles(): void {
    for (const [severity, toggle] of toggles) {
      if (!severityTags) {
        toggle.setAttribute("aria-pressed", String(filter.severities.has(severity)));
        continue;
      }
      const tag = `severity:${severityKey(severity)}`;
      const pressed = hasTag(filter.query, "severity", severityKey(severity));
      toggle.setAttribute("aria-pressed", String(pressed));
      toggle.title = pressed ? `Take ${tag} out of the search` : `Search for ${tag}`;
    }
  }

  function sync(): void {
    els.search.value = filter.query;
    pressToggles();
    els.validator.value = filter.validator;
  }

  function update(next: IssueFilter, typing: boolean): void {
    filter = next;
    sync();
    onChange(filter, typing);
  }

  pressToggles();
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
      // Severities a link keeps apart from its search are put in it, where the toggles are its tags.
      const query = severityTags ? withSeverityTag(next.query, next.severities) : next.query;
      filter = {
        query: filter.query.trim() === query.trim() ? filter.query : query,
        severities: severityTags ? defaultFilter().severities : new Set(next.severities),
        validator: offered === null || offered.includes(next.validator) ? next.validator : "",
      };
      sync();
    },
    setQuery(query) {
      filter = { ...filter, query };
      els.search.value = query;
      pressToggles();
    },
    reset() {
      filter = defaultFilter();
      sync();
    },
  };
}
