// The Dandisets of the Dandisets tab, as a grid of a tile each (which holds the hundreds a capsule tag
// has on a screen or two) or as the table of their figures, swapped by the switch beside the search: a
// tag of fewer than GRID_FROM Dandisets opens on the table, and a larger one on the grid, until the switch
// picks one. The gear beside them sorts them by one column or several, in either layout, and with the grid
// sets how large its tiles are and what their color says.
// The switch's pick and the grid's size and coloring are kept in the browser between visits; the search and
// the sort are not, as the table's never were.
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
import { emptyMessage, renderDandisetsTable, shownRows, type DandisetRow, type Sort } from "./dandisets";
import { clear } from "./dom";
import { createSettingsMenu } from "./settingsMenu";
import { createSortMenu } from "./sortMenu";
import type { Tooltip } from "./tooltip";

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
  sortList: HTMLUListElement;
  noSort: HTMLButtonElement;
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
  // Nothing sorted, as in GitHub Projects, leaves the Dandisets in the order of their IDs; a column the sort
  // menu adds then takes effect at once, rather than after the IDs, which never tie.
  let sorts: Sort[] = [];
  let query = "";
  let rows: readonly DandisetRow[] = [];
  const grid = createDandisetGrid(els.grid, els.gridLegend, links, tooltip);
  createSettingsMenu(els.settingsBtn, els.settingsPanel, win.document);
  const sortMenu = createSortMenu(els.sortList, els.noSort, orderBy);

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

  /** The layout shown: the switch's pick, or else the one the tag's count calls for. */
  function layout(): Layout {
    return layoutFor(settings.layout, rows.length);
  }

  function renderControls(): void {
    press(els.layout, layout());
    press(els.coloring, settings.coloring);
    sortMenu.render(sorts);
    els.tileSize.value = String(settings.tileSize);
    els.tileSizeValue.textContent = `${settings.tileSize} px`;
    // The gear stays with both layouts, as the sort it sets is the table's too; the tiles' size and coloring
    // are offered only with the tiles.
    els.tileSettings.hidden = layout() !== "grid";
  }

  function draw(): void {
    const shown = shownRows(rows, query, sorts);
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
      renderDandisetsTable(els.table, shown, sorts, links, tooltip);
    }
  }

  function orderBy(next: Sort[]): void {
    sorts = next;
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
