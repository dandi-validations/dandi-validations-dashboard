import { test, expect } from "@playwright/test";
import { MOCK_TAG } from "../../src/lib/mockData";

// The dashboard on the mock records, driven the way a person would: from tab to tab, through a
// common issue, to a Dandiset's results, and back.
test.describe("the dashboard", () => {
  test("opens on the Dandisets tab, and switches tabs from the header, each a URL of its own", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await expect(page.locator("#tags-card")).toBeVisible();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await expect(page.locator("#kpis")).toBeVisible();
    await expect(page.locator("#tab-dandisets")).toHaveAttribute("aria-current", "page");

    await page.locator("#tab-issues").click();
    await expect(page).toHaveURL(/view=issues/);
    await expect(page.locator("#issues-card")).toBeVisible();
    await expect(page.locator("#issue-filters")).toBeVisible();
    await expect(page.locator("#dandisets-card")).toBeHidden();
    await expect(page.locator("#tags-card")).toBeVisible();

    await page.locator("#tab-grid").click();
    await expect(page.locator("#matrix-card")).toBeVisible();
    await expect(page.locator("#issues-card")).toBeHidden();

    await page.locator("#tab-dandisets").click();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await expect(page.locator("#issue-filters")).toBeHidden();
    await expect(page).toHaveTitle("DANDI Validations");
    await expect(page).not.toHaveURL(/view=/);

    await page.goBack();
    await expect(page.locator("#matrix-card")).toBeVisible();
  });

  test("follows a common issue to a Dandiset's results, filtered to it, and back", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await expect(page.locator("#issues-count")).toHaveText("7 issues");

    const issue = page.locator("#issues-list > li").first();
    await issue.locator("summary").click();
    await issue.locator(".dandiset-link", { hasText: "999001" }).click();

    await expect(page).toHaveURL(/dandiset=999001&issue=NWBI.check_subject_age/);
    await expect(page.locator("#tab-dandisets")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#dandiset-title")).toHaveText("Dandiset 999001");
    await expect(page.locator("#pinned-issue-name")).toHaveText("NWBI.check_subject_age");
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(1);
    await expect(page.locator("#dandiset-detail .file-path").first()).toHaveText("sub-01/sub-01_ses-01_ecephys.nwb");

    await page.locator("#unpin-issue-link").click();
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(4);

    await page.goBack();
    await expect(page.locator("#pinned-issue")).toBeVisible();
    await page.locator("#back-link").click();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await expect(page).not.toHaveURL(/dandiset=/);
  });

  test("picks an issue of a Dandiset into the pane beside the list, in the URL but not the history", async ({
    page,
  }) => {
    await page.goto("/?test&mock_data");
    await page.goto("/?test&mock_data&dandiset=999001");
    const picked = page.locator('#dandiset-issues [aria-current="true"] .pick-name');
    await expect(picked).toHaveText("NWBI.check_subject_age");
    await expect(page).not.toHaveURL(/open=/);

    await page.locator("#dandiset-issues .pick-btn").nth(2).click();
    await expect(page).toHaveURL(/open=NWBI.check_units_resolution_is_set$/);
    await expect(page.locator("#dandiset-detail .detail-name")).toHaveText("NWBI.check_units_resolution_is_set");
    await page.keyboard.press("ArrowDown");
    await expect(picked).toHaveText("NWBI.check_electrodes_location_allen_ccf");

    await page.goBack();
    await expect(page.locator("#dandisets-card")).toBeVisible();
  });

  test("opens a Dandiset from the grid, and lists its assets beside the one picked", async ({ page }) => {
    await page.goto("/?test&mock_data&view=grid");
    await page.locator("#matrix a.cell").first().click();
    await expect(page.locator("#dandiset-view")).toBeVisible();
    await page.locator("#unpin-issue-link").click();
    await page.locator("#group-files-btn").click();
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(24);
    await page.locator("#dandiset-issues .pick-btn").nth(23).click();
    await expect(page.locator("#dandiset-detail .detail-name")).toHaveText("sub-06/sub-06_ses-04_ecephys.nwb");
    // The pane stays in view however far down the list the asset picked is.
    await expect(page.locator("#dandiset-detail .detail-name")).toBeInViewport();
  });

  test("opens a Dandiset's issue under itself on a narrow screen, and folds it again", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?test&mock_data&dandiset=999001");
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(4);
    await expect(page.locator("#dandiset-detail")).toBeHidden();

    const second = page.locator("#dandiset-issues > li").nth(1);
    await second.locator(".pick-btn").click();
    await expect(second.locator("#dandiset-detail .asset-table")).toBeVisible();
    await expect(second.locator(".pick-btn")).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(/open=pynwb.VectorIndex/);

    await second.locator(".pick-btn").click();
    await expect(page.locator("#dandiset-detail")).toBeHidden();
    await expect(page).not.toHaveURL(/open=/);
  });

  test("filters the common issues and the grid together, across their tabs", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await page.locator("#issue-search").fill("allen");
    await expect(page.locator("#issues-list > li")).toHaveCount(1);
    await page.locator("#tab-grid").click();
    await expect(page.locator("#issue-search")).toHaveValue("allen");
    await expect(page.locator("#matrix tbody tr")).toHaveCount(1);
  });

  test("narrows the common issues by qualifiers, and names one it cannot read", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await page.locator("#issue-search").fill("severity:warning dandisets:>=2");
    await expect(page.locator("#issues-list > li")).toHaveCount(2);
    await expect(page.locator("#issue-search-note")).toBeHidden();
    await page.locator("#issue-search").fill("-validator:nwbinspector severity:nope");
    await expect(page.locator("#issues-list > li")).toHaveCount(1);
    await expect(page.locator("#issue-search-note")).toContainText("Ignored severity:nope");
  });

  test("fills the search from its suggestions, and keeps it in the URL", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await page.locator("#issue-search").click();
    await page.locator("#issue-search-suggestions [role=option]", { hasText: "severity:" }).click();
    await expect(page.locator("#issue-search")).toHaveValue("severity:");
    await page.locator("#issue-search-suggestions [role=option]", { hasText: "warning" }).click();
    await expect(page.locator("#issue-search")).toHaveValue("severity:warning ");
    await expect(page.locator("#issue-search-suggestions")).toBeHidden();
    await expect(page.locator("#issues-list > li")).toHaveCount(3);
    await page.keyboard.type("dandisets:");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator("#issue-search")).toHaveValue("severity:warning dandisets:1 ");
    await expect(page).toHaveURL(/[?&]q=severity:warning\+dandisets:1$/);
    await page.reload();
    await expect(page.locator("#issue-search")).toHaveValue("severity:warning dandisets:1");
    await expect(page.locator("#issues-list > li")).toHaveCount(1);
  });

  test("narrows the issues from a tag under one, and widens them from it again", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    const tag = page.locator("#issues-list .issue-tag", { hasText: "pynwb" });
    await tag.click();
    await expect(page.locator("#issue-search")).toHaveValue("validator:pynwb");
    await expect(page.locator("#issues-list > li")).toHaveCount(1);
    await expect(tag).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/[?&]q=validator:pynwb$/);
    await tag.click();
    await expect(page.locator("#issue-search")).toHaveValue("");
    await expect(page.locator("#issues-list > li")).toHaveCount(7);
  });

  test("switches capsule tag from a row of the tags, keeping the tab", async ({ page }) => {
    await page.goto("/?test&mock_data&view=grid");
    await page.locator("#tags-toggle").click();
    await page.locator("#tags-table tbody tr").nth(1).locator("td").nth(1).click();
    await expect(page).toHaveURL(/[?&]tag=d0\.0\.1/);
    await expect(page).toHaveURL(/[?&]view=grid/);
    await expect(page.locator("#tags-table tbody tr").nth(1)).toHaveAttribute("aria-current", "true");
    await page.locator("#tab-dandisets").click();
    await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(2);
  });

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    test(`drops the capsule tags down from the picker's button, and folds them away (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?test&mock_data");
      await expect(page.locator("#tag-versions a.version-link")).toHaveCount(7);
      await expect(page.locator("#tag-versions a.version-link").first()).toHaveAttribute(
        "href",
        "https://github.com/dandi/dandi-cli",
      );
      await expect(page.locator("#tag-records-link")).toHaveText(/^d0\.0\.2/);
      await expect(page.locator("#tags-table")).toBeHidden();
      await expect(page.locator("#dandisets-card")).toBeVisible();

      // A click in the box but off its links and button opens nothing.
      await page.locator(".tag-picker").click({ position: { x: 4, y: 4 } });
      await expect(page.locator("#tags-table")).toBeHidden();
      await page.locator("#tags-toggle").click();
      await expect(page.locator("#tags-table")).toBeVisible();
      await page.locator("#tags-toggle").click();
      await expect(page.locator("#tags-table")).toBeHidden();
      await page.locator("#tags-toggle").click();
      await page.keyboard.press("Escape");
      await expect(page.locator("#tags-table")).toBeHidden();
      await page.locator("#tags-toggle").click();
      await page.locator("#records-status").click();
      await expect(page.locator("#tags-table")).toBeHidden();
      await page.locator("#tags-toggle").click();
      await page.locator("#tags-table tbody tr").nth(1).locator("td").nth(1).click();
      await expect(page.locator("#tag-records-link")).toHaveText(/^d0\.0\.1/);
      await expect(page.locator("#tags-table")).toBeHidden();
    });
  }

  test("reads the records again from Refresh, keeping the view", async ({ page }) => {
    await page.goto("/?test&mock_data&view=grid");
    await expect(page.locator("#records-status")).toHaveText(/^Records read \d{1,2}:\d\d\s?(AM|PM)?\s\S+$/);
    await page.locator("#refresh-btn").click();
    await expect(page.locator("#refresh-btn")).toBeEnabled();
    await expect(page.locator("#refresh-label")).toHaveText("Refresh");
    await expect(page.locator("#matrix-card")).toBeVisible();
    await expect(page.locator("#matrix tbody tr")).toHaveCount(7);
  });

  test("shows every job on the Status tab, with their run times, and narrows them", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await page.locator("#tab-status").click();
    await expect(page).toHaveURL(/view=status/);
    await expect(page).toHaveTitle("Status · DANDI Validations");
    await expect(page.locator("#tags-card")).toBeHidden();
    await expect(page.locator("#records-bar")).toBeHidden();
    await expect(page.locator("#status-view").getByText(/^(Live|Stale)$/)).toHaveCount(0);
    await expect(page.locator("#jobs-status")).toHaveText("6 repositories checked 2 min ago");
    await expect(page.locator("#jobs-kpis .stat-value")).toHaveText([
      "30",
      "2",
      "2",
      "21",
      "4",
      "1",
      "6 min 50 s",
      "18 h 21 min",
    ]);
    await expect(page.locator("#runtimes .runtime-name")).toHaveText(["Succeeded", "Failed", "Cancelled"]);
    await expect(page.locator("#runtimes .runtime-axis").first()).toBeVisible();
    await expect(page.locator("#runtimes .runtime-marker.median")).toHaveCount(3);
    await expect(page.locator("#status-view button", { hasText: "Refresh" })).toHaveCount(0);
    // A block per day, and every Dandiset a square in each, 6 across, by identifier, with no names beside
    // them: the 30 jobs fill 12 cells. Blocks 40 pixels apart name every other day.
    await expect(page.locator("#jobs-grid .job-cell")).toHaveCount(12);
    await expect(page.locator("#jobs-grid .jobs-times span")).toHaveText(["Jan 1"]);
    await expect(page.locator("#jobs-grid .jobs-dandisets")).toHaveCount(0);
    await expect(page.locator('#jobs-grid .job-cell[style*="left: 41px"][style*="top: 1px"]')).toHaveAttribute(
      "aria-label",
      /^Dandiset 999001,/,
    );
    await expect(page.locator("#status-view").getByText("Sort Dandisets:")).toHaveCount(0);
    await expect(page.locator("#jobs-more-btn")).toBeHidden();
    const running = page.locator('#jobs-grid .job-cell[aria-label^="Dandiset 999001, run 5, Jan 2"]');
    await expect(running).toHaveClass("job-cell job-running");

    // The tooltip hides on a scroll, so the square is scrolled to, and the scroll let settle, before the hover.
    await running.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await running.hover();
    await expect(page.locator("#tooltip")).toBeVisible();
    await expect(page.locator("#tooltip .tooltip-title")).toHaveText("Dandiset 999001, run 5 · Jan 2");
    // A click keeps it open, with a link to the run, which formed a capsule of the newest tag.
    const formed = page.locator('#jobs-grid .job-cell[aria-label^="Dandiset 999002, run 4, Jan 1"]');
    await formed.click();
    await expect(page.locator("#tooltip")).toHaveClass(/pinned/);
    await expect(page.locator("#tooltip")).toContainText(MOCK_TAG);
    await expect(page.locator("#tooltip .tooltip-hint")).toBeHidden();
    await expect(page.locator("#tooltip .tooltip-note a")).toHaveAttribute("href", /999002\/actions\/runs\/9000019$/);
    await page.keyboard.press("Escape");
    await expect(page.locator("#tooltip")).toBeHidden();
    // The gear's slider sizes the squares, and the size outlasts a reload.
    await expect(running).toHaveCSS("height", "5px");
    await page.locator("#jobs-settings-btn").click();
    await expect(page.locator("#jobs-settings-panel")).toBeVisible();
    await expect(page.locator("#jobs-cell-size")).toHaveValue("6");
    await expect(page.locator("#jobs-cell-size-value")).toHaveText("6 px");
    await page.locator("#jobs-cell-size").fill("12");
    await expect(running).toHaveCSS("height", "11px");
    await page.keyboard.press("Escape");
    await expect(page.locator("#jobs-settings-panel")).toBeHidden();
    await expect(page.locator("#jobs-settings-btn")).toBeFocused();
    await page.reload();
    await expect(running).toHaveCSS("height", "11px");
    await expect(page.locator("#jobs-cell-size")).toHaveValue("12");

    await page.locator("#jobs-day-btn").click();
    await expect(page.locator("#jobs-kpis .stat-value").first()).toHaveText("26");
    await page.locator("#jobs-all-btn").click();
    await expect(page.locator("#jobs-kpis .stat-value").first()).toHaveText("30");
    await page.locator("#jobs-day-btn").click();
    await page.locator("#jobs-search").fill("999005");
    await expect(page.locator("#jobs-grid .job-cell")).toHaveCount(4);
    await expect(page.locator("#runtimes .runtime-name")).toHaveText(["Failed"]);

    await page.locator("#tab-dandisets").click();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await page.goBack();
    await expect(page.locator("#status-view")).toBeVisible();
    await expect(page.locator("#jobs-grid .job-cell")).toHaveCount(4);
  });

  test("shows the Dandisets as a grid, set up from the gear, or as their table, and keeps the choice", async ({
    page,
  }) => {
    await page.goto("/?test&mock_data");
    // Six Dandisets open on the table, until the switch picks the grid.
    await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(6);
    await expect(page.locator("#layout-table-btn")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#layout-grid-btn").click();
    const tiles = page.locator("#dandisets-grid .dandiset-tile");
    await expect(tiles).toHaveCount(6);
    await expect(page.locator("#dandisets-table")).toBeHidden();
    await expect(page.locator("#grid-legend .legend-item")).toHaveText(["Error4", "Warning1", "No results1"]);
    await expect(tiles.first()).toHaveCSS("width", "20px");
    await expect(tiles.first().locator(".tile-label")).toBeHidden();

    // The gear's settings drop down over the page, and fold away on a click elsewhere.
    await page.locator("#grid-settings-btn").click();
    await expect(page.locator("#grid-settings-panel")).toBeVisible();
    await page.locator("#tile-size").fill("48");
    await expect(page.locator("#tile-size-value")).toHaveText("48 px");
    await expect(tiles.first()).toHaveCSS("width", "48px");
    await expect(tiles.first().locator(".tile-label")).toHaveText("999001");
    await page.locator("#coloring-status-btn").click();
    await expect(page.locator("#grid-legend .legend-item")).toHaveText(["Failed1", "Successful5"]);
    await page.locator("#grid-order").selectOption("issues");
    await expect(tiles.last()).toHaveText("999005");
    await page.locator("#dandisets-title").click();
    await expect(page.locator("#grid-settings-panel")).toBeHidden();

    // Each tile names its Dandiset on hover, and opens it.
    await tiles.first().hover();
    await expect(page.locator("#tooltip .tooltip-title")).toHaveText("Dandiset 999001");
    await tiles.nth(4).click();
    await expect(page).toHaveURL(/dandiset=999004/);
    await page.goBack();
    await expect(tiles).toHaveCount(6);

    await page.locator("#layout-table-btn").click();
    await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(6);
    await expect(page.locator("#dandisets-grid")).toBeHidden();
    // The gear stays with the table, for the order they share.
    await page.locator("#grid-settings-btn").click();
    await expect(page.locator("#grid-order")).toBeVisible();
    await expect(page.locator("#tile-size")).toBeHidden();
    await page.locator("#grid-order").selectOption("memory");
    await expect(page.locator('#dandisets-table th[aria-sort="descending"]')).toHaveText(/Peak memory/);
    await page.keyboard.press("Escape");

    // The next visit opens as this one left the tab.
    await page.reload();
    await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(6);
    await page.locator("#layout-grid-btn").click();
    await expect(tiles.first()).toHaveCSS("width", "48px");
    await expect(page.locator("#coloring-status-btn")).toHaveAttribute("aria-pressed", "true");
  });

  test("shows the records' counts for a Dandiset whose results are not public", async ({ page }) => {
    await page.goto("/?test&mock_data&dandiset=999006");
    await expect(page.locator("#results-status")).toContainText("not public on GitHub");
    await expect(page.locator("#group-files-btn")).toBeDisabled();
  });
});
