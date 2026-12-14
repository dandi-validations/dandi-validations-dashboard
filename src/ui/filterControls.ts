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
  /** Puts a search in the box, as a link or the Back button brings one, without calling back. */
  setQuery(query: string): void;
  reset(): void;
}

export interface FilterElements {
  search: HTMLInputElement;
  severities: HTMLElement;
  validator: HTMLSelectElement;
}

export function createFilterControls(els: FilterElements, onChange: (filter: IssueFilter) => void): FilterControls {
  let filter = defaultFilter();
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
      update({ ...filter, severities });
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

  function update(next: IssueFilter): void {
    filter = next;
    sync();
    onChange(filter);
  }

  els.search.addEventListener("input", () => update({ ...filter, query: els.search.value }));
  els.validator.addEventListener("change", () => update({ ...filter, validator: els.validator.value }));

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
      const options = [el("option", null, "All validators"), ...validators.map((name) => el("option", null, name))];
      options[0].value = "";
      validators.forEach((name, index) => {
        options[index + 1].value = name;
      });
      els.validator.replaceChildren(...options);
      if (filter.validator !== "" && !validators.includes(filter.validator)) filter = { ...filter, validator: "" };
      els.validator.value = filter.validator;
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
