/**
 * 记住我 → 访问令牌自动续期：真实登录、真实刷新接口与令牌轮换。
 */
import { expect, test } from '@playwright/test';
import { ADMIN, login } from './helpers';

const KEY = 'cube-shadcn.tokenRefresh';

test.describe('访问令牌自动续期', () => {
  test('勾选记住我后，失效访问令牌通过刷新令牌恢复并轮换', async ({ page, context }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
    await page.getByRole('textbox', { name: '密码' }).fill(ADMIN.password);
    await page.getByRole('checkbox', { name: '记住我' }).check();
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/home$/);

    const before = await page.evaluate((prefix) => ({
      refresh: localStorage.getItem(`${prefix}.refreshToken`),
      remember: localStorage.getItem(`${prefix}.remember`),
      eligible: localStorage.getItem(`${prefix}.eligible`),
      user: localStorage.getItem(`${prefix}.user`),
    }), KEY);
    expect(before.remember).toBe('true');
    expect(before.eligible).toBe('true');
    expect(before.user).toBe(ADMIN.username);
    expect(before.refresh).toBeTruthy();

    // 模拟访问令牌过期：服务端返回 401，请求层应调用 /Auth/Refresh 后重放原请求
    await context.clearCookies();
    await context.addCookies([{ name: 'token', value: 'expired-token', domain: new URL(page.url()).hostname, path: '/' }]);
    const refreshResponse = page.waitForResponse(
      (response) => response.url().endsWith('/Auth/Refresh') && response.request().method() === 'POST',
    );
    await page.goto('/Admin/User');

    const response = await refreshResponse;
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).code).toBe(0);
    await expect(page).toHaveURL(/\/Admin\/User/);
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('login-form')).toHaveCount(0);

    const afterRefresh = await page.evaluate((prefix) => localStorage.getItem(`${prefix}.refreshToken`), KEY);
    expect(afterRefresh).toBeTruthy();
    expect(afterRefresh).not.toBe(before.refresh);
  });

  test('未勾选记住我时失效令牌回登录页且不继承旧刷新会话', async ({ page, context }) => {
    await login(page);
    const state = await page.evaluate((prefix) => ({
      refresh: localStorage.getItem(`${prefix}.refreshToken`),
      eligible: localStorage.getItem(`${prefix}.eligible`),
    }), KEY);
    expect(state).toEqual({ refresh: null, eligible: null });

    await context.clearCookies();
    await context.addCookies([{ name: 'token', value: 'expired-token', domain: new URL(page.url()).hostname, path: '/' }]);
    await page.goto('/Admin/User');
    await expect(page).toHaveURL(/\/login\?redirect=/);
  });
});
