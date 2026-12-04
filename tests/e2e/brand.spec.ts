/**
 * @module tests/e2e/brand
 * The public wordmark and favicon use the same SnapTriage mark.
 */
import { expect, test } from "@playwright/test";

test("shares the header mark with the favicon and follows the app theme", async ({ page }) => {
  await page.goto("/");

  const home = page.getByRole("banner").getByRole("link", { name: "SnapTriage home" });
  await expect(home).toBeVisible();
  await expect(home).toHaveAttribute("href", "/");

  const mark = home.locator("svg");
  await expect(mark).toHaveAttribute("aria-hidden", "true");
  const path = mark.locator("path");
  const favicon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(favicon).toHaveAttribute("href", "/assets/favicon.svg");

  const asset = await page.request.get("/assets/favicon.svg");
  expect(asset.ok()).toBe(true);
  expect(await asset.text()).toContain(`d="${await path.getAttribute("d")}"`);

  const root = page.locator("html");
  await expect(root).toHaveClass(/\bdark\b/);
  const darkInk = await path.evaluate((element) => getComputedStyle(element).stroke);

  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(root).not.toHaveClass(/\bdark\b/);
  await expect
    .poll(() => path.evaluate((element) => getComputedStyle(element).stroke))
    .not.toBe(darkInk);
});
