// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SuggestionGroup } from "../../src/lib/issueSuggestions";
import { createIssueSearch } from "../../src/ui/issueSearch";

const GROUPS: SuggestionGroup[] = [
  {
    label: "Severities",
    suggestions: [
      { text: "severity:error", key: "severity", value: "error", hint: "4 issues", complete: true },
      { text: "severity:warning", key: "severity", value: "warning", hint: "1 issue", complete: true },
    ],
  },
  {
    label: "Qualifiers",
    suggestions: [{ text: "validator:", key: "validator", value: "", hint: "From a validator", complete: false }],
  },
];

let input: HTMLInputElement;
let list: HTMLUListElement;
let typed: string[];
const suggest = vi.fn((query: string) => (query.endsWith("zzz") ? [] : GROUPS));

const options = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>("[role=option]")];
const key = (name: string): void => {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: name, cancelable: true }));
};

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = '<input id="search"><ul id="suggestions" hidden></ul>';
  input = document.querySelector("input")!;
  list = document.querySelector("ul")!;
  typed = [];
  input.addEventListener("input", () => typed.push(input.value));
  suggest.mockClear();
  createIssueSearch({ input, list }, suggest);
});

describe("the issue search's dropdown", () => {
  it("opens on focus with its groups, each option's term and hint", () => {
    input.dispatchEvent(new Event("focus"));
    expect(list.hidden).toBe(false);
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect([...list.querySelectorAll(".search-group-label")].map((label) => label.textContent)).toEqual([
      "Severities",
      "Qualifiers",
    ]);
    expect(options().map((option) => option.textContent)).toEqual([
      "severity:error4 issues",
      "severity:warning1 issue",
      "validator:From a validator",
    ]);
    expect(options()[2].classList.contains("search-option-qualifier")).toBe(true);
    expect(options()[0].querySelector(".search-option-value")?.textContent).toBe("error");
  });

  it("closes when nothing is suggested, on blur, and on Escape", () => {
    input.value = "zzz";
    input.dispatchEvent(new Event("input"));
    expect(list.hidden).toBe(true);
    input.value = "";
    input.dispatchEvent(new Event("click"));
    expect(list.hidden).toBe(false);
    input.dispatchEvent(new Event("blur"));
    expect(list.hidden).toBe(true);
    expect(list.childElementCount).toBe(0);
    input.dispatchEvent(new Event("focus"));
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    input.dispatchEvent(escape);
    expect(list.hidden).toBe(true);
    expect(escape.defaultPrevented).toBe(true);
    // Closed, Escape is the search box's own again.
    const again = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    input.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(false);
  });

  it("puts a clicked value in place of the term typed, applies it and closes", () => {
    input.value = "x severity:e";
    input.setSelectionRange(12, 12);
    input.dispatchEvent(new Event("input"));
    options()[0].click();
    expect(input.value).toBe("x severity:error ");
    expect(input.selectionStart).toBe(17);
    expect(typed.at(-1)).toBe("x severity:error ");
    expect(list.hidden).toBe(true);
  });

  it("moves through the options with the arrow keys, wrapping, and picks one on Enter", () => {
    key("ArrowDown");
    expect(list.hidden).toBe(false);
    expect(options().some((option) => option.getAttribute("aria-selected") === "true")).toBe(false);
    key("ArrowDown");
    key("ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe("suggestions-1");
    key("ArrowUp");
    key("ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBe("suggestions-2");
    key("ArrowDown");
    expect(options()[0].getAttribute("aria-selected")).toBe("true");
    key("Enter");
    expect(input.value).toBe("severity:error ");
  });

  it("keeps the list open on a qualifier's key, for its values", () => {
    input.dispatchEvent(new Event("focus"));
    options()[1].dispatchEvent(new MouseEvent("mousemove"));
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
    options()[2].click();
    expect(input.value).toBe("validator:");
    expect(list.hidden).toBe(false);
    expect(suggest).toHaveBeenLastCalledWith("validator:", 10);
  });

  it("ends the list with a hint, when one is given, which the arrow keys pass over", () => {
    document.body.innerHTML = '<input id="search"><ul id="suggestions" hidden></ul>';
    input = document.querySelector("input")!;
    list = document.querySelector("ul")!;
    const tip = vi.fn((query: string) => (query === "" ? ["Put ", { code: "-" }, " in front."] : null));
    createIssueSearch({ input, list }, suggest, tip);
    input.dispatchEvent(new Event("focus"));
    const hint = list.lastElementChild!;
    expect(hint.className).toBe("search-tip");
    expect(hint.getAttribute("role")).toBe("presentation");
    expect(hint.textContent).toBe("Put - in front.");
    expect(hint.querySelector("code")?.textContent).toBe("-");
    expect(tip).toHaveBeenLastCalledWith("", 0);
    key("ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBe("suggestions-2");
    input.value = "x";
    input.dispatchEvent(new Event("input"));
    expect(list.querySelector(".search-tip")).toBe(null);
  });

  it("gives no hint unless asked to", () => {
    input.dispatchEvent(new Event("focus"));
    expect(list.querySelector(".search-tip")).toBe(null);
  });

  it("keeps the focus in the search when the list is pressed, and follows the caret", () => {
    input.dispatchEvent(new Event("focus"));
    const press = new MouseEvent("mousedown", { cancelable: true });
    list.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    suggest.mockClear();
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
    expect(suggest).toHaveBeenCalledTimes(1);
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "a" }));
    expect(suggest).toHaveBeenCalledTimes(1);
  });
});
