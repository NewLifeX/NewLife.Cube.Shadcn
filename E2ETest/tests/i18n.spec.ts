/**
 * 多语言即时切换（《皮肤功能清单》§6.3 J-01）
 *
 * 切换英文后校验 html lang、侧栏菜单与后端元数据列头同步变化。
 */
import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('多语言', () => {
  test('切换英文后 html lang 与菜单/列头同步', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible();
    await expect(page.getByRole('complementary').getByText('系统管理', { exact: true })).toBeVisible();

    await page.getByTestId('language-switch').click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    // 语言切换后整页刷新，等待英文界面呈现
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.getByRole('complementary').getByText('System', { exact: true })).toBeVisible();
    await expect(page.getByRole('complementary').getByText('系统管理', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '名称' })).toHaveCount(0);

    // 恢复中文
    await page.getByTestId('language-switch').click();
    await page.getByRole('menuitem', { name: '简体中文' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible();
  });
});
