import { test, expect, type Page } from "@playwright/test";

// Every view as a person leaves it, carried by its URL alone: set up by hand, then reloaded (or opened in
// another browser) and found as it was.

/** The page reloaded from its own URL alone, as a link to it opens it. */
async function reopen(page: Page): Promise<void> {
  const url = page.url();
  await page.goto("about:blank");
  await page.goto(url);
}

test.describe("a shareable URL", () => {
  test("keeps the common issues' filters, order and the issues open", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await page.locator("#issue-severity-filter .chip", { hasText: "Error" }).click();
    await page.locator("#issue-validator-filter .chip", { hasText: "nwbinspector" }).click();
    await page.locator("#issue-sort-results-btn").click();
    await page.locator("#issue-sort-ascending-btn").click();
    await page.locator("#issues-list > li").first().locator("summary").click();
    await expect(page).toHaveURL(/[?&]q=severity:error\+validator:nwbinspector&sort=results&open=/);
    const first = await page.locator("#issues-list .issue-name").first().textContent();

    await reopen(page);
    await expect(page.locator("#issue-sort-ascending-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#issue-sort-results-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#issue-search")).toHaveValue("severity:error validator:nwbinspector");
    await expect(page.locator("#issue-severity-filter .chip", { hasText: "Error" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("#issue-validator-filter .chip", { hasText: "nwbinspector" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("#issues-list .issue-name").first()).toHaveText(first ?? "");
    await expect(page.locator("#issues-list > li").first().locator(".issue-body")).toBeVisible();
  });

  test("keeps the Dandisets' layout, grid, order and search, without taking a link's settings as this browser's", async ({
    page,
    context,
  }) => {
    await page.goto("/?test&mock_data");
    await page.locator("#layout-grid-btn").click();
    await page.locator("#grid-settings-btn").click();
    await page.locator("#coloring-status-btn").click();
    await page.locator("#tile-size").fill("48");
    await page.locator("#grid-order").selectOption("memory");
    await page.locator("#dandiset-search").fill("9990");
    await expect(page).toHaveURL(/[?&]layout=grid&tile=48&color=status&sort=-memory&find=9990$/);

    // In a browser that kept none of it, the link alone sets it all up.
    const other = await context.browser()!.newPage();
    await other.goto(page.url());
    await expect(other.locator("#layout-grid-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(other.locator("#coloring-status-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(other.locator("#dandisets-grid")).toHaveClass(/labelled/);
    await expect(other.locator("#dandiset-search")).toHaveValue("9990");
    await expect(other.locator("#dandisets-grid .tile-label").first()).toHaveText("999005");
    // ...and keeps none of it: the same tab without the link opens as that browser would.
    await other.goto("/?test&mock_data");
    await expect(other.locator("#layout-table-btn")).toHaveAttribute("aria-pressed", "true");
    await other.close();
  });

  test("keeps a Dandiset's grouping, filters and the asset picked", async ({ page }) => {
    await page.goto("/?test&mock_data&dandiset=999001");
    await expect(page.locator("#results-status")).toHaveClass(/loaded/);
    await page.locator("#group-files-btn").click();
    await page.locator("#result-search").fill("ecephys");
    await page.locator("#result-validator-filter .chip", { hasText: "pynwb" }).click();
    await page.locator("#dandiset-issues .pick-btn").nth(1).click();
    await expect(page).toHaveURL(
      /[?&]group=file&q=ecephys&validator=nwbinspector&open=sub-01\/sub-01_ses-02_ecephys.nwb$/,
    );

    await reopen(page);
    await expect(page.locator("#group-files-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#result-search")).toHaveValue("ecephys");
    await expect(page.locator("#result-validator-filter .chip", { hasText: "pynwb" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.locator('#dandiset-issues [aria-current="true"] .pick-name')).toHaveText(
      "sub-01/sub-01_ses-02_ecephys.nwb",
    );
    await expect(page.locator("#dandiset-detail .result-list")).toBeVisible();
  });

  test("keeps the issue a Dandiset has picked, and what its assets are filtered to", async ({ page }) => {
    await page.goto("/?test&mock_data&dandiset=999001");
    await expect(page.locator("#results-status")).toHaveClass(/loaded/);
    await page.locator("#dandiset-issues .pick-btn").nth(2).click();
    await page.locator("#dandiset-detail .asset-filter").fill("sub-03");
    await expect(page).toHaveURL(/[?&]open=NWBI.check_units_resolution_is_set&find=sub-03$/);

    await reopen(page);
    await expect(page.locator("#dandiset-detail .detail-name")).toHaveText("NWBI.check_units_resolution_is_set");
    await expect(page.locator("#dandiset-detail .asset-filter")).toHaveValue("sub-03");
    await expect(page.locator("#dandiset-detail .asset-table tbody tr")).toHaveCount(4);
  });

  test("keeps the Status tab's range, search, states and cell size", async ({ page }) => {
    await page.goto("/?test&mock_data&view=status");
    await page.locator("#jobs-week-btn").click();
    await page.locator("#jobs-state-filter .chip", { hasText: "Succeeded" }).click();
    await page.locator("#jobs-search").fill("999005");
    await page.locator("#jobs-settings-btn").click();
    await page.locator("#jobs-cell-size").fill("12");
    await expect(page).toHaveURL(
      /[?&]view=status&range=week&find=999005&state=running,queued,failed,cancelled&cell=12$/,
    );

    await reopen(page);
    await expect(page.locator("#jobs-week-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#jobs-state-filter .chip", { hasText: "Succeeded" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.locator("#jobs-search")).toHaveValue("999005");
    await expect(page.locator("#jobs-cell-size")).toHaveValue("12");
  });

  test("leads each tab to its view as it was left, and Back through the views followed", async ({ page }) => {
    await page.goto("/?test&mock_data&view=grid");
    await page.locator("#matrix-sort-results-btn").click();
    await page.locator("#tab-dandisets").click();
    await page.locator("#layout-grid-btn").click();
    await page.locator("#tab-grid").click();
    await expect(page).toHaveURL(/[?&]view=grid&sort=results$/);
    await expect(page.locator("#matrix-sort-results-btn")).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await expect(page).toHaveURL(/[?&]layout=grid$/);
    await expect(page.locator("#layout-grid-btn")).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await expect(page).toHaveURL(/[?&]view=grid&sort=results$/);
  });
});
