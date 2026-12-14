// The Dandisets of the Dandisets tab, as a grid of a tile each (which holds the hundreds a capsule tag
// has on a screen or two) or as the table of their figures, swapped by the switch beside the search: a
// tag of fewer than GRID_FROM Dandisets opens on the table, and a larger one on the grid, until the switch
// picks one. The gear beside them sets their order, in either layout (the table's headers set it too), and
// with the grid how large its tiles are and what their color says. The switch's pick and the grid's size
// and coloring are kept in the browser between visits; the search and the order are not, as the table's
// never were.
import {
  COLORINGS,
  LAYOUTS,
  clampTileSize,
  layoutFor,
  readGridSettings,
  writeGridSettings,
  type Coloring,
  type GridSettings,
  type Layout,
} from "../lib/dandisetGrid";
import { DANDISETS_KEY } from "../lib/settings";
import type { DandisetLinks } from "./commonIssues";
import { createDandisetGrid } from "./dandisetGrid";
import { SORT_COLUMNS, emptyMessage, renderDandisetsTable, shownRows, type DandisetRow, type Sort } from "./dandisets";
import { clear, el } from "./dom";
import type { Tooltip } from "./tooltip";

type Direction = "ascending" | "descending";

export interface DandisetsElements {
  layout: Record<Layout, HTMLButtonElement>;
  search: HTMLInputElement;
  settingsBtn: HTMLButtonElement;
  settingsPanel: HTMLDivElement;
  /** The settings of the grid's tiles, which the table has no use for. */
  tileSettings: HTMLDivElement;
  tileSize: HTMLInputElement;
  tileSizeValue: HTMLOutputElement;
  coloring: Record<Coloring, HTMLButtonElement>;
  order: HTMLSelectElement;
  direction: Record<Direction, HTMLButtonElement>;
  gridLegend: HTMLDivElement;
  grid: HTMLUListElement;
  severityLegend: HTMLDivElement;
  tableScroll: HTMLDivElement;
  table: HTMLTableElement;
  empty: HTMLParagraphElement;
}

export interface DandisetsView {
  /** Draws these Dandisets, every one of the tag's, as the switch, the search and the gear say. */
  render(rows: readonly DandisetRow[]): void;
}

function press<K extends string>(buttons: Record<K, HTMLButtonElement>, chosen: K): void {
  for (const [name, button] of Object.entries(buttons) as [K, HTMLButtonElement][]) {
    button.setAttribute("aria-pressed", String(name === chosen));
  }
}

export function createDandisetsView(
  els: DandisetsElements,
  links: DandisetLinks,
  tooltip: Tooltip,
  win: Window = window,
): DandisetsView {
  let settings: GridSettings = load();
  let sort: Sort = { key: "dandiset", descending: false };
  let query = "";
  let rows: readonly DandisetRow[] = [];
  let settingsOpen = false;
  const grid = createDandisetGrid(els.grid, els.gridLegend, links, tooltip);

  function load(): GridSettings {
    try {
      return readGridSettings(win.localStorage.getItem(DANDISETS_KEY));
    } catch {
      return readGridSettings(null);
    }
  }

  function save(): void {
    try {
      win.localStorage.setItem(DANDISETS_KEY, writeGridSettings(settings));
    } catch {
      // A browser that refuses storage keeps the settings for this visit alone.
    }
  }

  for (const column of SORT_COLUMNS) {
    const option = el("option", null, column.label);
    option.value = column.key;
    els.order.append(option);
  }

  /** The layout shown: the switch's pick, or else the one the tag's count calls for. */
  function layout(): Layout {
    return layoutFor(settings.layout, rows.length);
  }

  function renderControls(): void {
    press(els.layout, layout());
    press(els.coloring, settings.coloring);
    press(els.direction, sort.descending ? "descending" : "ascending");
    els.order.value = sort.key;
    els.tileSize.value = String(settings.tileSize);
    els.tileSizeValue.textContent = `${settings.tileSize} px`;
    // The gear stays with both layouts, as the order it sets is the table's too (and its headers set it as
    // well); the tiles' size and coloring are offered only with the tiles.
    els.tileSettings.hidden = layout() !== "grid";
  }

  function draw(): void {
    const shown = shownRows(rows, query, sort);
    const isGrid = layout() === "grid";
    els.empty.hidden = shown.length > 0;
    els.empty.textContent = emptyMessage(rows.length);
    els.grid.hidden = !isGrid || shown.length === 0;
    els.gridLegend.hidden = !isGrid || shown.length === 0;
    els.tableScroll.hidden = isGrid;
    els.severityLegend.hidden = isGrid;
    tooltip.hide();
    // Only the layout shown holds the Dandisets: hundreds of hidden rows or tiles would only weigh the page.
    if (isGrid) {
      clear(els.table);
      grid.render(shown, settings.coloring);
      grid.resize(settings.tileSize);
    } else {
      grid.render([], settings.coloring);
      renderDandisetsTable(els.table, shown, sort, orderBy, links, tooltip);
    }
  }

  function orderBy(next: Sort): void {
    sort = next;
    renderControls();
    draw();
  }

  function change(next: Partial<GridSettings>): void {
    settings = { ...settings, ...next };
    save();
    renderControls();
    draw();
  }

  // ---------------------------------------------------------------------------------------------
  // The switch, the search and the gear
  // ---------------------------------------------------------------------------------------------

  for (const layout of LAYOUTS) els.layout[layout].addEventListener("click", () => change({ layout }));
  for (const coloring of COLORINGS) els.coloring[coloring].addEventListener("click", () => change({ coloring }));
  els.search.addEventListener("input", () => {
    query = els.search.value;
    draw();
  });

  // The tiles grow or shrink as the slider moves, without being drawn again; the size is kept once let go.
  els.tileSize.addEventListener("input", () => {
    settings = { ...settings, tileSize: clampTileSize(Number(els.tileSize.value)) };
    els.tileSizeValue.textContent = `${settings.tileSize} px`;
    grid.resize(settings.tileSize);
  });
  els.tileSize.addEventListener("change", save);

  els.order.addEventListener("change", () => {
    const column = SORT_COLUMNS.find((each) => each.key === els.order.value) ?? SORT_COLUMNS[0];
    orderBy({ key: column.key, descending: column.first });
  });
  for (const direction of ["ascending", "descending"] as const) {
    els.direction[direction].addEventListener("click", () =>
      orderBy({ key: sort.key, descending: direction === "descending" }),
    );
  }

  function openSettings(open: boolean): void {
    settingsOpen = open;
    els.settingsPanel.hidden = !open;
    els.settingsBtn.setAttribute("aria-expanded", String(open));
  }
  els.settingsBtn.addEventListener("click", () => openSettings(!settingsOpen));
  // As a menu does, the settings fold away on a click anywhere else, or on Escape.
  win.document.addEventListener("click", (event) => {
    if (!settingsOpen || !(event.target instanceof Node)) return;
    if (!els.settingsPanel.contains(event.target) && !els.settingsBtn.contains(event.target)) openSettings(false);
  });
  win.document.addEventListener("keydown", (event) => {
    if (!settingsOpen || event.key !== "Escape") return;
    openSettings(false);
    els.settingsBtn.focus();
  });

  openSettings(false);
  renderControls();

  return {
    render(next) {
      rows = next;
      // A tag's count picks its layout until the switch is used, so another tag can call for the other.
      renderControls();
      draw();
    },
  };
}
