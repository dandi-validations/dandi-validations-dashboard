import { test, expect } from "@chromatic-com/playwright";
import { expectNoHorizontalOverflow, forEachViewport } from "@brain-bbqs/test-utils/playwright";

// forEachViewport registers each state once per viewport, sized and named in the title, since
// Chromatic keys a capture by the test's title alone. Every state runs on a `?test` injection, so
// no capture depends on what GitHub serves that day.

forEachViewport(test, "Main page - loading", async ({ page }) => {
  await page.goto("/?test&freeze_loading");
  await expect(page.locator("#load-card")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - load error", async ({ page }) => {
  await page.goto("/?test&load_error");
  await expect(page.locator("#load-error")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - common issues", async ({ page }) => {
  await page.goto("/?test&mock_data&view=issues");
  await expect(page.locator("#issues-list > li")).toHaveCount(7);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - common issues searched with qualifiers", async ({ page }) => {
  await page.goto(
    "/?test&mock_data&view=issues&q=severity:warning,error+dandisets:>=2+results:lots+validator:nwbinspector",
  );
  await expect(page.locator("#issues-list > li")).toHaveCount(3);
  await expect(page.locator("#issues-list .issue-tag[aria-pressed='true']")).toHaveCount(6);
  await expect(page.locator("#issue-severity-filter .chip[aria-pressed='true']")).toHaveCount(2);
  await expect(page.locator("#issue-search-note")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - common issues search suggestions", async ({ page }) => {
  await page.goto("/?test&mock_data&view=issues&q=dandisets:>1");
  await page.locator("#issue-search").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" validator:");
  await expect(page.locator("#issue-search-suggestions [role=option]")).toHaveCount(2);
  await page.keyboard.press("ArrowDown");
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - issue grid", async ({ page }) => {
  await page.goto("/?test&mock_data&view=grid");
  await expect(page.locator("#matrix tbody tr")).toHaveCount(7);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - Dandisets", async ({ page }) => {
  await page.goto("/?test&mock_data");
  await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(6);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - Dandisets grid", async ({ page }) => {
  await page.goto("/?test&mock_data");
  await page.locator("#layout-grid-btn").click();
  await expect(page.locator("#dandisets-grid .dandiset-tile")).toHaveCount(6);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - Dandisets grid settings", async ({ page }) => {
  await page.goto("/?test&mock_data");
  await page.locator("#layout-grid-btn").click();
  await page.locator("#grid-settings-btn").click();
  await page.locator("#tile-size").fill("48");
  await expect(page.locator("#dandisets-grid .tile-label").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Main page - all capsule tags", async ({ page }) => {
  await page.goto("/?test&mock_data");
  await page.locator("#tags-toggle").click();
  await expect(page.locator("#tags-table tbody tr")).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
});

// Named by the URL, the issue is in the pane beside the list, or open under itself where that is too narrow.
forEachViewport(test, "Dandiset - results by issue", async ({ page }) => {
  await page.goto("/?test&mock_data&dandiset=999001&issue=pynwb.VectorIndex/description: argument missing");
  await expect(page.locator("#dandiset-detail .asset-table tbody tr")).toHaveCount(18);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Dandiset - results by asset", async ({ page }) => {
  await page.goto("/?test&mock_data&dandiset=999001");
  await page.locator("#group-files-btn").click();
  await expect(page.locator("#dandiset-issues > li")).toHaveCount(24);
  // The first asset is already in a pane beside the list; where the pane opens under its item, this opens it.
  if (await page.locator("#dandiset-detail").isHidden())
    await page.locator("#dandiset-issues .pick-btn").first().click();
  await expect(page.locator("#dandiset-detail .result-list > li")).toHaveCount(8);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Dandiset - results not public", async ({ page }) => {
  await page.goto("/?test&mock_data&dandiset=999006");
  await expect(page.locator("#results-status.unpublished")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Dandiset - failed capsule", async ({ page }) => {
  await page.goto("/?test&mock_data&dandiset=999005");
  await expect(page.locator("#dandiset-note")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Status - jobs", async ({ page }) => {
  await page.goto("/?test&mock_data&view=status");
  await expect(page.locator("#jobs-grid .job-cell")).toHaveCount(12);
  await expectNoHorizontalOverflow(page);
});

forEachViewport(test, "Status - grid settings", async ({ page }) => {
  await page.goto("/?test&mock_data&view=status");
  await expect(page.locator("#jobs-grid .job-cell")).toHaveCount(12);
  await page.locator("#jobs-settings-btn").click();
  await page.locator("#jobs-cell-size").fill("12");
  await expect(page.locator("#jobs-cell-size-value")).toHaveText("12 px");
  await expectNoHorizontalOverflow(page);
});
