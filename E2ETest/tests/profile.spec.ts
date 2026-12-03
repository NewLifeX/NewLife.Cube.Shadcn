import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('账号中心', () => {
  test('个人中心展示资料与第三方绑定', async ({ page }) => {
    await login(page, '/home');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: '基本资料' })).toBeVisible();
    await expect(page.getByRole('button', { name: '安全中心' })).toBeVisible();
    await expect(page.getByText('第三方绑定')).toBeVisible();
    // 昵称输入框回填当前用户资料
    await expect(page.getByRole('textbox').first()).toHaveValue('管理员');
  });

  test('安全中心提供改密、MFA 与注销入口', async ({ page }) => {
    await login(page, '/home');
    await page.goto('/profile/security');
    await expect(page.getByRole('heading', { name: '修改密码' })).toBeVisible();
    await expect(page.getByText('二步验证（MFA）')).toBeVisible();
    await expect(page.getByRole('heading', { name: '注销账号' })).toBeVisible();

    // 注销需二次确认，取消后仍停留在当前页
    await page.getByRole('button', { name: '注销账号' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
