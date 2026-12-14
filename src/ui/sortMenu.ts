// The gear's sort, after GitHub Projects' sort menu: every column of the Dandisets table a row, where a
// click on a column sorts by it after any already sorted, a click on a sorted one drops it, and the
// direction button beside a sorted one turns it around. "No sorting" drops them all, leaving the Dandisets
// in the order of their IDs. Each sorted column is numbered by its place in the order, as the table's
// headers number it. The menu alone sets the sort: the headers only show it.
import { SORT_COLUMNS, reverseSort, toggleSort, type Sort } from "./dandisets";
import { el } from "./dom";

export interface SortMenu {
  /** Shows `sorts` on the menu, whose buttons stay the same (and so keep the focus) from one order to the next. */
  render(sorts: readonly Sort[]): void;
}

export function createSortMenu(
  list: HTMLUListElement,
  noSort: HTMLButtonElement,
  onSort: (sorts: Sort[]) => void,
): SortMenu {
  let current: readonly Sort[] = [];
  const items = SORT_COLUMNS.map((column) => {
    const place = el("span", "sort-place");
    const field = el("button", "sort-field", place, column.label);
    field.type = "button";
    field.addEventListener("click", () => onSort(toggleSort(current, column)));
    const direction = el("button", "sort-direction");
    direction.type = "button";
    direction.addEventListener("click", () => onSort(reverseSort(current, column.key)));
    list.append(el("li", "sort-item", field, direction));
    return { column, place, field, direction };
  });
  noSort.addEventListener("click", () => onSort([]));

  return {
    render(sorts) {
      current = sorts;
      for (const { column, place, field, direction } of items) {
        const index = sorts.findIndex((sort) => sort.key === column.key);
        const sort = index < 0 ? null : sorts[index];
        field.setAttribute("aria-pressed", String(sort !== null));
        place.textContent = sort ? String(index + 1) : "";
        direction.hidden = sort === null;
        if (!sort) continue;
        const way = sort.descending ? "descending" : "ascending";
        direction.textContent = sort.descending ? "↓ Descending" : "↑ Ascending";
        direction.setAttribute("aria-label", `${column.label} ${way}`);
      }
    },
  };
}
