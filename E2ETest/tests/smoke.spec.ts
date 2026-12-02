import { expect, test } from '@playwright/test';

test('站点根路径可打开且无脚本异常', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const res = await page.goto('/');
  expect(res?.status(), '根路径应返回 200').toBeLessThan(400);
  await expect(page.locator('body')).toBeVisible();
  expect(errors).toEqual([]);
});