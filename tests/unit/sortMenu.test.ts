// @vitest-environment jsdom
// The gear's sort menu against hand-built elements: what each click asks for, and what it shows of an order.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sort } from "../../src/ui/dandisets";
import { el } from "../../src/ui/dom";
import { createSortMenu } from "../../src/ui/sortMenu";

const ISSUES: Sort = { key: "issues", descending: true };
const STATUS: Sort = { key: "status", descending: false };

function setup(sorts: Sort[]) {
  const list = el("ul");
  const noSort = el("button");
  document.body.append(list, noSort);
  const onSort = vi.fn<(sorts: Sort[]) => void>();
  const menu = createSortMenu(list, noSort, onSort);
  menu.render(sorts);
  const item = (key: number) => list.children[key];
  const field = (key: number) => item(key).querySelector<HTMLButtonElement>(".sort-field")!;
  const direction = (key: number) => item(key).querySelector<HTMLButtonElement>(".sort-direction")!;
  return { list, noSort, onSort, menu, field, direction };
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe("the sort menu", () => {
  it("numbers the sorted columns by their places, each with its direction, and hides the others' directions", () => {
    const { list, field, direction } = setup([ISSUES, STATUS]);
    expect(list.children.length).toBe(7);
    // Status is the second column of the table, and the second of the order.
    expect(field(1).textContent).toBe("2Status");
    expect(field(1).getAttribute("aria-pressed")).toBe("true");
    expect(direction(1).textContent).toBe("↑ Ascending");
    expect(direction(1).getAttribute("aria-label")).toBe("Status ascending");
    expect(field(3).textContent).toBe("1Results by severity");
    expect(direction(3).textContent).toBe("↓ Descending");
    expect(field(0).textContent).toBe("Dandiset");
    expect(field(0).getAttribute("aria-pressed")).toBe("false");
    expect(direction(0).hidden).toBe(true);
  });

  it("asks to add a column, drop one, turn one around, or drop them all", () => {
    const { noSort, onSort, field, direction } = setup([ISSUES, STATUS]);
    field(2).click();
    expect(onSort).toHaveBeenLastCalledWith([ISSUES, STATUS, { key: "assets", descending: true }]);
    field(3).click();
    expect(onSort).toHaveBeenLastCalledWith([STATUS]);
    direction(1).click();
    expect(onSort).toHaveBeenLastCalledWith([ISSUES, { key: "status", descending: true }]);
    noSort.click();
    expect(onSort).toHaveBeenLastCalledWith([]);
  });

  it("redraws an order on the same buttons", () => {
    const { menu, field, direction } = setup([ISSUES]);
    const before = field(1);
    menu.render([STATUS]);
    expect(field(1)).toBe(before);
    expect(field(1).textContent).toBe("1Status");
    expect(direction(3).hidden).toBe(true);
  });
});
