import { test, expect } from "@playwright/test";

// The dashboard on the mock records, driven the way a person would: from tab to tab, through a
// common issue, to a Dandiset's results, and back.
test.describe("the dashboard", () => {
  test("switches tabs from the header, each a URL of its own", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await expect(page.locator("#tags-card")).toBeVisible();
    await expect(page.locator("#tab-overview")).toHaveAttribute("aria-current", "page");

    await page.locator("#tab-issues").click();
    await expect(page).toHaveURL(/view=issues/);
    await expect(page.locator("#issues-card")).toBeVisible();
    await expect(page.locator("#issue-filters")).toBeVisible();
    await expect(page.locator("#tags-card")).toBeHidden();

    await page.locator("#tab-grid").click();
    await expect(page.locator("#matrix-card")).toBeVisible();
    await expect(page.locator("#issues-card")).toBeHidden();

    await page.locator("#tab-dandisets").click();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await expect(page.locator("#issue-filters")).toBeHidden();
    await expect(page).toHaveTitle("Dandisets · DANDI Validations");

    await page.goBack();
    await expect(page.locator("#matrix-card")).toBeVisible();
  });

  test("follows a common issue to a Dandiset's results, filtered to it, and back", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await expect(page.locator("#issues-count")).toHaveText("7 issues");

    const issue = page.locator("#issues-list details").first();
    await issue.locator("summary").click();
    await issue.locator(".dandiset-link", { hasText: "999001" }).click();

    await expect(page).toHaveURL(/dandiset=999001&issue=NWBI.check_subject_age/);
    await expect(page.locator("#tab-dandisets")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#dandiset-title")).toHaveText("Dandiset 999001");
    await expect(page.locator("#pinned-issue-name")).toHaveText("NWBI.check_subject_age");
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(1);
    await expect(page.locator("#dandiset-issues .file-path").first()).toHaveText("sub-01/sub-01_ses-01_ecephys.nwb");

    await page.locator("#unpin-issue-link").click();
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(4);

    await page.goBack();
    await expect(page.locator("#pinned-issue")).toBeVisible();
    await page.locator("#back-link").click();
    await expect(page.locator("#dandisets-card")).toBeVisible();
    await expect(page).not.toHaveURL(/dandiset=/);
  });

  test("opens a Dandiset from the grid and groups its results by file", async ({ page }) => {
    await page.goto("/?test&mock_data&view=grid");
    await page.locator("#matrix a.cell").first().click();
    await expect(page.locator("#dandiset-view")).toBeVisible();
    await page.locator("#unpin-issue-link").click();
    await page.locator("#group-files-btn").click();
    await expect(page.locator("#dandiset-issues > li")).toHaveCount(24);
  });

  test("filters the common issues and the grid together, across their tabs", async ({ page }) => {
    await page.goto("/?test&mock_data&view=issues");
    await page.locator("#issue-search").fill("allen");
    await expect(page.locator("#issues-list > li")).toHaveCount(1);
    await page.locator("#tab-grid").click();
    await expect(page.locator("#issue-search")).toHaveValue("allen");
    await expect(page.locator("#matrix tbody tr")).toHaveCount(1);
  });

  test("switches capsule tag from the picker, keeping the tag and the tab in the URL", async ({ page }) => {
    await page.goto("/?test&mock_data&view=dandisets");
    await page.locator("#tag-select").selectOption({ index: 1 });
    await expect(page).toHaveURL(/[?&]tag=d0\.0\.1/);
    await expect(page).toHaveURL(/[?&]view=dandisets/);
    await expect(page.locator("#dandisets-table tbody tr")).toHaveCount(2);
  });

  test("shows the records' counts for a Dandiset whose results are not public", async ({ page }) => {
    await page.goto("/?test&mock_data&dandiset=999006");
    await expect(page.locator("#results-status")).toContainText("not public on GitHub");
    await expect(page.locator("#group-files-btn")).toBeDisabled();
  });
});
