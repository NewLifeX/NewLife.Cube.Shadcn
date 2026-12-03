import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('工作台', () => {
  test('卡片可隐藏、保存并在刷新后保持，重置后恢复', async ({ page }) => {
    await login(page, '/home');
    await expect(page.getByText('用户总数')).toBeVisible();

    const card = page.locator('[data-widget]').first();
    await expect(card).toBeVisible();
    const name = await card.getAttribute('data-widget');
    expect(name).toBeTruthy();

    await page.getByRole('button', { name: '编辑布局' }).click();
    await card.getByRole('button', { name: '隐藏' }).click();
    await expect(page.locator(`[data-widget="${name}"]`)).toHaveCount(0);
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();

    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();

    await page.reload();
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.locator(`[data-widget="${name}"]`)).toHaveCount(0);

    // 刷新后隐藏卡片仍可从「已隐藏的卡片」恢复（后端 hiddenWidgets 已纳入视图）
    await page.getByRole('button', { name: '编辑布局' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await page.getByRole('button', { name: /点击恢复/ }).first().click();
    await expect(page.locator(`[data-widget="${name}"]`)).toBeVisible();

    // 恢复默认布局，避免影响后续用例
    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.locator(`[data-widget="${name}"]`)).toBeVisible();
  });
});
