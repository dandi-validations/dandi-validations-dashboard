// The search box and the severity and validator toggles that filter a list of issues. The common
// issues and a Dandiset's results each have a set of their own. Where the search reads qualifiers, as
// the common issues' does, a toggle is its `severity:` or `validator:` tag, as on an issue's tags.
import type { FacetCounts } from "../lib/facets";
import { defaultFilter, fitValidators, showsValidator, toggleValidator, type IssueFilter } from "../lib/filters";
import { formatCount } from "../lib/format";
import { hasTag, toggleTag, withSeverityTag, withValidatorTag } from "../lib/issueSuggestions";
import { ISSUE_SEVERITIES, severityKey, severityLabel, type IssueSeverity } from "../lib/severity";
import { clear, el } from "./dom";
import { swatch } from "./marks";
import { severityClass } from "./palette";

export interface FilterControls {
  readonly filter: IssueFilter;
  /** How many issues of each severity and from each validator there are, shown on its toggle. */
  setCounts(counts: FacetCounts): void;
  /** The validators to offer a toggle for, in order. */
  setValidators(validators: readonly string[]): void;
  /**
   * Puts a filter in the controls, as a link or the Back button brings one, without calling back: its
   * validators fitted to those offered, and its search kept as typed where the two differ only in
   * spaces at their ends (which the URL leaves out).
   */
  set(filter: IssueFilter): void;
  /** Puts a search in the box, without calling back. */
  setQuery(query: string): void;
  reset(): void;
}

export interface FilterElements {
  search: HTMLInputElement;
  severities: HTMLElement;
  validators: HTMLElement;
}

/** Called back with the filter as a person changes it, `typing` in the search or not. */
export type FilterChange = (filter: IssueFilter, typing: boolean) => void;

export interface FilterOptions {
  /**
   * Whether a toggle puts its `severity:` or `validator:` tag in the search and takes it out, pressed
   * while the search has it, rather than showing or hiding that severity or validator apart from it.
   */
  searchTags?: boolean;
}

/** A toggle, with the count after its words. */
function chip(...words: (Node | string)[]): { toggle: HTMLButtonElement; count: HTMLSpanElement } {
  const count = el("span", "chip-count");
  const toggle = el("button", "chip", ...words, count);
  toggle.type = "button";
  return { toggle, count };
}

export function createFilterControls(
  els: FilterElements,
  onChange: FilterChange,
  { searchTags = false }: FilterOptions = {},
): FilterControls {
  let filter = defaultFilter();
  /** The validators offered, or null until they are known. */
  let offered: readonly string[] | null = null;
  const counts = new Map<IssueSeverity, HTMLSpanElement>();
  const toggles = new Map<IssueSeverity, HTMLButtonElement>();
  const validatorToggles = new Map<string, { toggle: HTMLButtonElement; count: HTMLSpanElement }>();

  clear(els.severities);
  clear(els.validators);
  // Shown once there are validators to offer.
  els.validators.hidden = true;
  for (const group of [els.severities, els.validators]) group.classList.toggle("search-tags", searchTags);
  for (const severity of ISSUE_SEVERITIES) {
    const { toggle, count } = chip(swatch(severityClass(severity)), severityLabel(severity));
    toggle.addEventListener("click", () => {
      if (searchTags) {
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

  function validatorToggle(validator: string): HTMLButtonElement {
    const { toggle, count } = chip(validator);
    toggle.addEventListener("click", () => {
      if (searchTags) update({ ...filter, query: toggleTag(filter.query, "validator", validator) }, false);
      else update({ ...filter, validators: toggleValidator(filter.validators, validator, offered ?? []) }, false);
    });
    validatorToggles.set(validator, { toggle, count });
    return toggle;
  }

  /** Presses a toggle as the filter has it on or off, or, as the search's tag, as the search has it. */
  function pressTag(toggle: HTMLButtonElement, key: string, value: string, on: boolean): void {
    if (!searchTags) {
      toggle.setAttribute("aria-pressed", String(on));
      return;
    }
    const tag = `${key}:${value}`;
    const pressed = hasTag(filter.query, key, value);
    toggle.setAttribute("aria-pressed", String(pressed));
    toggle.title = pressed ? `Take ${tag} out of the search` : `Search for ${tag}`;
  }

  function pressToggles(): void {
    for (const [severity, toggle] of toggles) {
      pressTag(toggle, "severity", severityKey(severity), filter.severities.has(severity));
    }
    for (const [validator, { toggle }] of validatorToggles) {
      pressTag(toggle, "validator", validator, showsValidator(filter, validator));
    }
  }

  function sync(): void {
    els.search.value = filter.query;
    pressToggles();
  }

  function update(next: IssueFilter, typing: boolean): void {
    filter = next;
    sync();
    onChange(filter, typing);
  }

  pressToggles();
  els.search.addEventListener("input", () => update({ ...filter, query: els.search.value }, true));

  return {
    get filter() {
      return filter;
    },
    setCounts(values) {
      for (const [severity, count] of counts) {
        count.textContent = formatCount(values.severities[severity]);
        toggles.get(severity)?.classList.toggle("none", values.severities[severity] === 0);
      }
      for (const [validator, { toggle, count }] of validatorToggles) {
        const value = values.validators.get(validator) ?? 0;
        count.textContent = formatCount(value);
        toggle.classList.toggle("none", value === 0);
      }
    },
    setValidators(names) {
      // The same validators keep their toggles, and with them their counts and the focus left on one.
      if (offered === null || names.join("\n") !== offered.join("\n")) {
        validatorToggles.clear();
        els.validators.replaceChildren(...names.map(validatorToggle));
      }
      offered = names;
      els.validators.hidden = names.length === 0;
      if (!searchTags) filter = { ...filter, validators: fitValidators(filter.validators, names) };
      pressToggles();
    },
    set(next) {
      const validators = offered === null ? next.validators : fitValidators(next.validators, offered);
      // Severities and validators a link keeps apart from its search are put in it, where the toggles
      // are its tags.
      const query = searchTags
        ? withValidatorTag(withSeverityTag(next.query, next.severities), validators)
        : next.query;
      filter = {
        query: filter.query.trim() === query.trim() ? filter.query : query,
        severities: searchTags ? defaultFilter().severities : new Set(next.severities),
        validators: searchTags ? null : validators,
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
