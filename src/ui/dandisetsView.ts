// The Dandisets of the Dandisets tab, as a grid of a tile each (which holds the hundreds a capsule tag
// has on a screen or two) or as the table of their figures, swapped by the switch beside the search: a
// tag of fewer than GRID_FROM Dandisets opens on the table, and a larger one on the grid, until the switch
// picks one. The gear beside them sets their order, in either layout (the table's headers set it too), and
// with the grid how large its tiles are and what their color says. All of it is the tab's state, which
// its URL holds; the switch's pick and the grid's size and coloring are also kept in the browser between
// visits, for a URL that leaves them out.
import { readStorageItem, writeStorageItem } from "@brain-bbqs/utils";
import {
  COLORINGS,
  DEFAULT_SORT,
  LAYOUTS,
  TILE_SIZE,
  clampTileSize,
  layoutFor,
  readGridSettings,
  writeGridSettings,
  type Coloring,
  type GridSettings,
  type Layout,
  type Sort,
} from "../lib/dandisetGrid";
import type { DandisetsTabState } from "../lib/pageState";
import { DANDISETS_KEY } from "../lib/settings";
import type { DandisetLinks } from "./dandisetLinks";
import { createDandisetGrid } from "./dandisetGrid";
import { SORT_COLUMNS, emptyMessage, renderDandisetsTable, shownRows, type DandisetRow } from "./dandisets";
import { clear, el, press } from "./dom";
import { createSettingsMenu } from "./settingsMenu";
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
  /** How the tab is set up, as its URL holds it. */
  readonly state: DandisetsTabState;
  /** The layout and grid settings the browser keeps, which a URL that leaves them out takes. */
  readonly kept: GridSettings;
  /** Sets the tab up as a URL says, redrawing it if that changes it, without calling back. */
  set(state: DandisetsTabState): void;
}

export function createDandisetsView(
  els: DandisetsElements,
  links: DandisetLinks,
  tooltip: Tooltip,
  win: Window = window,
  onChange: (typing: boolean) => void = () => {},
): DandisetsView {
  let kept: GridSettings = load();
  let settings: GridSettings = kept;
  let sort: Sort = DEFAULT_SORT;
  let query = "";
  let rows: readonly DandisetRow[] = [];
  const grid = createDandisetGrid(els.grid, els.gridLegend, links, tooltip);
  createSettingsMenu(els.settingsBtn, els.settingsPanel, win.document);

  function load(): GridSettings {
    return readGridSettings(readStorageItem(DANDISETS_KEY));
  }

  /** Keeps a setting a person changed, and only that one: not those a link set. */
  function keep(next: Partial<GridSettings>): void {
    kept = { ...kept, ...next };
    // A browser that refuses storage keeps the settings for this visit alone.
    writeStorageItem(DANDISETS_KEY, writeGridSettings(kept), () => {});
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
    els.tileSize.min = String(TILE_SIZE.min);
    els.tileSize.max = String(TILE_SIZE.max);
    els.tileSize.step = String(TILE_SIZE.step);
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
    onChange(false);
  }

  function change(next: Partial<GridSettings>): void {
    settings = { ...settings, ...next };
    keep(next);
    renderControls();
    draw();
    onChange(false);
  }

  // ---------------------------------------------------------------------------------------------
  // The switch, the search and the gear
  // ---------------------------------------------------------------------------------------------

  for (const layout of LAYOUTS) els.layout[layout].addEventListener("click", () => change({ layout }));
  for (const coloring of COLORINGS) els.coloring[coloring].addEventListener("click", () => change({ coloring }));
  els.search.addEventListener("input", () => {
    query = els.search.value;
    draw();
    onChange(true);
  });

  // The tiles grow or shrink as the slider moves, without being drawn again; the size is kept once let go.
  els.tileSize.addEventListener("input", () => {
    settings = { ...settings, tileSize: clampTileSize(Number(els.tileSize.value)) };
    els.tileSizeValue.textContent = `${settings.tileSize} px`;
    grid.resize(settings.tileSize);
  });
  els.tileSize.addEventListener("change", () => {
    keep({ tileSize: settings.tileSize });
    onChange(false);
  });

  els.order.addEventListener("change", () => {
    const column = SORT_COLUMNS.find((each) => each.key === els.order.value) ?? SORT_COLUMNS[0];
    orderBy({ key: column.key, descending: column.first });
  });
  for (const direction of ["ascending", "descending"] as const) {
    els.direction[direction].addEventListener("click", () =>
      orderBy({ key: sort.key, descending: direction === "descending" }),
    );
  }

  renderControls();

  return {
    render(next) {
      rows = next;
      // A tag's count picks its layout until the switch is used, so another tag can call for the other.
      renderControls();
      draw();
    },
    get state() {
      return { ...settings, sort, query };
    },
    get kept() {
      return kept;
    },
    set(next) {
      // A search as typed stays as it is where the URL has it without spaces at its ends.
      const nextQuery = query.trim() === next.query.trim() ? query : next.query;
      const same =
        settings.layout === next.layout &&
        settings.tileSize === next.tileSize &&
        settings.coloring === next.coloring &&
        sort.key === next.sort.key &&
        sort.descending === next.sort.descending &&
        query === nextQuery;
      settings = { layout: next.layout, tileSize: next.tileSize, coloring: next.coloring };
      sort = next.sort;
      query = nextQuery;
      els.search.value = query;
      if (same) return;
      renderControls();
      draw();
    },
  };
}
