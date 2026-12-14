// The dropdown under the issue search, after the record search of CodyCBakerPhD/website and the DANDI
// Compute dashboard's: it suggests the qualifiers and their values for the term at the caret, and a
// click (or the arrow keys and Enter) puts one in that term's place. A whole term then applies at
// once; a qualifier's key leaves the dropdown open on its values.
import { applySuggestion, type Suggestion, type SuggestionGroup, type TipPart } from "../lib/issueSuggestions";
import { el } from "./dom";

export interface IssueSearchElements {
  input: HTMLInputElement;
  list: HTMLUListElement;
}

export interface IssueSearch {
  close(): void;
}

/** Wires the dropdown; `suggest` gives the groups for a search and its caret, and `tip` a hint under them. */
export function createIssueSearch(
  els: IssueSearchElements,
  suggest: (query: string, caret: number) => SuggestionGroup[],
  tip: (query: string, caret: number) => TipPart[] | null = () => null,
): IssueSearch {
  const { input, list } = els;
  let suggestions: Suggestion[] = [];
  let active = -1;

  function highlight(index: number): void {
    active = index;
    list.querySelectorAll<HTMLElement>("[role=option]").forEach((option, position) => {
      option.setAttribute("aria-selected", String(position === index));
      if (position === index) option.scrollIntoView({ block: "nearest" });
    });
    if (index >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${index}`);
    else input.removeAttribute("aria-activedescendant");
  }

  function close(): void {
    list.hidden = true;
    list.replaceChildren();
    suggestions = [];
    input.setAttribute("aria-expanded", "false");
    highlight(-1);
  }

  function option(suggestion: Suggestion, index: number): HTMLLIElement {
    const typedValue = suggestion.text.slice(suggestion.text.indexOf(":") + 1);
    const term = el(
      "span",
      "search-option-term",
      el("span", "search-option-key", suggestion.text.slice(0, suggestion.text.indexOf(":") + 1)),
      el("span", "search-option-value", typedValue),
    );
    const item = el(
      "li",
      suggestion.complete ? "search-option" : "search-option search-option-qualifier",
      term,
      el("span", suggestion.complete ? "search-option-count" : "search-option-hint", suggestion.hint),
    );
    item.id = `${list.id}-${index}`;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", "false");
    item.addEventListener("click", () => choose(index));
    item.addEventListener("mousemove", () => {
      if (active !== index) highlight(index);
    });
    return item;
  }

  /** A hint under the options, which the arrow keys pass over. */
  function tipRow(parts: readonly TipPart[]): HTMLLIElement {
    const row = el(
      "li",
      "search-tip",
      ...parts.map((part) => (typeof part === "string" ? part : el("code", null, part.code))),
    );
    row.setAttribute("role", "presentation");
    return row;
  }

  function open(): void {
    const caret = input.selectionStart ?? input.value.length;
    const groups = suggest(input.value, caret);
    suggestions = groups.flatMap((group) => group.suggestions);
    if (suggestions.length === 0) {
      close();
      return;
    }
    let index = 0;
    const rows = groups.flatMap((group) => {
      const label = el("li", "search-group-label", group.label);
      label.setAttribute("role", "presentation");
      return [label, ...group.suggestions.map((suggestion) => option(suggestion, index++))];
    });
    const hint = tip(input.value, caret);
    if (hint) rows.push(tipRow(hint));
    list.replaceChildren(...rows);
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    highlight(-1);
  }

  function choose(index: number): void {
    const suggestion = suggestions.at(index);
    if (suggestion === undefined) return;
    const next = applySuggestion(input.value, input.selectionStart ?? input.value.length, suggestion);
    input.value = next.query;
    input.setSelectionRange(next.caret, next.caret);
    // The filters read the search from its input event, as they do from typing.
    input.dispatchEvent(new Event("input"));
    if (suggestion.complete) close();
  }

  input.addEventListener("input", open);
  input.addEventListener("focus", open);
  input.addEventListener("click", open);
  input.addEventListener("blur", close);
  // Keeps the focus in the search when the list (an option, or its scroll bar) is pressed.
  list.addEventListener("mousedown", (event) => event.preventDefault());
  input.addEventListener("keyup", (event) => {
    // The caret may have moved to another term.
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) && !list.hidden) open();
  });
  input.addEventListener("keydown", (event) => {
    const shown = !list.hidden;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!shown) {
        open();
        return;
      }
      const count = suggestions.length;
      highlight(event.key === "ArrowDown" ? (active + 1) % count : active <= 0 ? count - 1 : active - 1);
    } else if (event.key === "Enter" && shown && active >= 0) {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape" && shown) {
      // Only closes the list: a second Escape clears the search, as a search box does.
      event.preventDefault();
      close();
    }
  });

  return { close };
}
