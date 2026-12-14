import { test, expect } from "@playwright/test";
import { seedTheme } from "@brain-bbqs/test-utils/playwright";
import { THEME_KEY } from "../../src/lib/settings";

test.describe("The page frame", () => {
  test("renders the DANDI Validations branding, version, and the dashboard of the mock records", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await expect(page).toHaveTitle("DANDI Validations");
    await expect(page.locator("h1")).toHaveText("DANDI Validations");
    await expect(page.locator(".site-logo")).toBeVisible();
    await expect(page.locator('.site-github-link[href$="/dandi-validations-records"]')).toBeVisible();
    const versionLink = page.locator("#version-indicator");
    await expect(versionLink).toHaveText(/^v\d+\.\d+\.\d+$/);
    await expect(versionLink).toHaveAttribute(
      "href",
      "https://github.com/dandi-validations/dandi-validations-dashboard",
    );
    await expect(page.locator('a.con-brand[href="https://centerforopenneuroscience.org"]')).toBeVisible();
    await expect(page.locator("#dashboard")).toBeVisible();
    await expect(page.locator("#load-card")).toBeHidden();
  });

  // Chromatic's archive keeps each rule's CSSOM text, not the stylesheet: a declaration that text writes out
  // empty (the longhands of a shorthand set from a var() beside one of its longhands) loses its value there.
  test("writes every style rule out whole, as Chromatic's archive reads it", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await expect(page.locator("#dashboard")).toBeVisible();
    const emptied = await page.evaluate(() => {
      const found: string[] = [];
      const walk = (rules: CSSRuleList): void => {
        for (const rule of rules) {
          if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
          // A property, not a custom one: Lightning CSS leaves custom properties empty on purpose.
          else if (rule instanceof CSSStyleRule && /(^|;)\s*[a-z][a-z-]*:\s*;/.test(rule.style.cssText)) {
            found.push(rule.selectorText);
          }
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules);
      return found;
    });
    expect(emptied).toEqual([]);
  });

  test("keeps the header in view as the page scrolls", async ({ page }) => {
    await page.goto("/?test&mock_data");
    await page.mouse.wheel(0, 2000);
    await expect(page.locator(".site-header")).toBeInViewport();
  });

  test("shows the loading card while the records load", async ({ page }) => {
    await page.goto("/?test&freeze_loading");
    await expect(page.locator("#load-card")).toBeVisible();
    await expect(page.locator("#load-status")).toHaveText("Reading the summary of every capsule tag from GitHub…");
    await expect(page.locator("#dashboard")).toBeHidden();
  });

  test("says when the records cannot be loaded, with a retry", async ({ page }) => {
    await page.goto("/?test&load_error");
    await expect(page.locator("#load-error")).toHaveText("Test injection: the records could not be loaded.");
    await expect(page.locator("#retry-load-btn")).toBeVisible();
  });

  test("flips the theme from the header toggle and keeps it across a reload", async ({ page }) => {
    // Start from the light theme so the single toggle click below lands on dark.
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/?test&freeze_loading");
    expect(await page.locator("html").getAttribute("data-theme")).toBe(null);
    await page.locator("#theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("applies a stored theme before first paint", async ({ page }) => {
    await seedTheme(page, "dark", { storageKey: THEME_KEY });
    await page.goto("/?test&freeze_loading");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("opens What's New from the footer and from the #changelog fragment", async ({ page }) => {
    await page.goto("/?test&mock_data");
    const modal = page.locator("#whats-new-modal");
    await page.locator("#whats-new-button").click();
    await expect(modal).toBeVisible();
    await expect(modal.locator(".changelog-version").first()).toBeVisible();
    await expect(page).toHaveURL(/#changelog$/);

    await page.locator("#whats-new-close").click();
    await expect(modal).toBeHidden();
    await expect(page).not.toHaveURL(/#changelog/);

    await page.goto("/?test&mock_data#changelog");
    await expect(modal).toBeVisible();
  });

  test("stacks the footer under the page on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?test&freeze_loading");
    await expect(page.locator(".site-footer")).toHaveCSS("flex-direction", "column");
    await expect(page.locator(".con-brand")).toBeVisible();
  });
});
