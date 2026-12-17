import { test, expect } from "@playwright/test";
test("dashboard, navigation, search and compare", async ({ page: p }) => {
  p.on("pageerror", (e) => console.error(e));
  await p.goto("/");
  await expect(p.locator(".cover button")).toHaveCount(16);
  await p.screenshot({ path: "test-results/dashboard.png" });
  await p.locator(".cover button").nth(6).click();
  await expect(p.locator("tbody tr").first()).toBeVisible();
  await p.locator(".search input").fill('"server side request forgery"');
  await expect(p.locator("mark").first()).toBeVisible();
  for (let i = 0; i < 2; i++) await p.locator("tbody input").nth(i).check();
  await p.locator(".bulk button").first().click();
  await expect(p.locator("article")).toHaveCount(2);
  await p.getByText("Sync scrolling").click();
  await p.locator(".compare select").first().selectOption("1");
  await expect(p.locator(".toast")).toBeVisible();
});
test("review, find, persist and download", async ({ page: p }) => {
  await p.goto("/#4/225");
  await expect(p.locator("article h1").first()).toBeVisible();
  await p.getByPlaceholder("Find in document").fill("SSRF");
  await expect(p.locator("mark").first()).toBeVisible();
  await p.locator(".details select").first().selectOption("2");
  await expect(p.locator(".toast")).toBeVisible();
  await p.reload();
  await expect(p.locator(".details select").first()).toHaveValue("2");
  await p.getByText("Export", { exact: true }).click();
  const pending = p.waitForEvent("download");
  await p.getByText("ZIP", { exact: true }).click();
  expect((await pending).suggestedFilename()).toMatch(/zip$/);
});
test("sanitized markdown and isolated diagram", async ({ page: p }) => {
  p.on("console", (m) => {
    if (m.type() == "error") console.error(m.text().slice(0, 200));
  });
  await p.goto("/#1");
  await p.getByText("Reader test", { exact: true }).click();
  await expect(p.locator("article iframe")).toBeVisible();
  await expect(
    p.locator('article script,article img[src^="http"]'),
  ).toHaveCount(0);
  await expect(p.frameLocator("iframe").locator("img")).toBeVisible({
    timeout: 18000,
  });
});
test("mobile topic explorer", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/");
  await p.locator("header button").first().click();
  await p.getByTitle("Topic explorer").click();
  await expect(p.locator(".cover button")).toHaveCount(16);
  await p.screenshot({ path: "test-results/mobile.png" });
});
test("offline image and bulk curation", async ({ page: p }) => {
  await p.goto("/#6/106");
  const img = p.locator("article img").first();
  await img.scrollIntoViewIfNeeded();
  await expect
    .poll(() => img.evaluate((i) => i.naturalWidth))
    .toBeGreaterThan(0);
  await p.getByTitle("Resource library").click();
  await p.locator("tbody input").nth(1).check();
  await p.locator("tbody input").nth(2).check();
  await p.getByLabel("Bulk review").selectOption("8");
  await expect(p.locator("tbody tr").nth(1)).toContainText("Excluded");
});
