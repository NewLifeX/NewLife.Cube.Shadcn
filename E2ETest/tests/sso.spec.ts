import { test, expect } from '@playwright/test';

/**
 * 第三方 SSO 登录统一准入线（A-07）
 *
 * 覆盖：登录页入口跳转、#token 回跳自动登录、未绑定回跳注册预填。
 */
test.describe('第三方 SSO 登录', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function mockOAuth(page: import('@playwright/test').Page) {
    await page.route('**/Auth/LoginConfig*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 0,
          data: {
            login: { password: true, sms: false, mail: false },
            register: { enabled: true, password: true },
            oauth: [{ name: 'NewLife', logo: '/Content/images/logo/NewLife.png', nickName: '新生命用户中心' }],
          },
        }),
      });
    });
  }

  test('登录页展示 SSO 入口并跳转授权地址', async ({ page }) => {
    await mockOAuth(page);
    await page.goto('/login');
    const entry = page.locator('button, a, [role="button"]').filter({ hasText: '新生命用户中心' }).first();
    await expect(entry).toBeVisible({ timeout: 15000 });

    await page.route('**/Sso/Login/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>SSO authorize</body></html>' }),
    );
    const request = page.waitForRequest((req) => req.url().includes('/Sso/Login/NewLife'));
    await entry.click();
    const req = await request;
    expect(req.url()).toContain('source=front-end');
    expect(req.url()).toContain('redirect_uri=');
  });

  test('SSO 回跳 #token 自动登录并清理 URL', async ({ page }) => {
    const response = await page.request.post('/Auth/Login', { data: { username: 'admin', password: 'admin' } });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.code, body.message).toBe(0);
    const token = body.data?.accessToken || body.data?.access_token;
    expect(token).toBeTruthy();

    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(`/#token=${encodeURIComponent(token)}`);
    await page.waitForURL((url) => !url.pathname.startsWith('/login') && !url.hash.includes('token'), {
      timeout: 25000,
    });
    expect(page.url()).not.toContain('#token=');
  });

  test('未绑定 SSO 回跳注册页并预填资料', async ({ page }) => {
    await page.route('**/Auth/OAuthPendingInfo*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 0,
          data: { provider: 'NewLife', username: 'sso-user', email: 'sso@example.com' },
        }),
      });
    });

    for (const path of ['/register?oauthToken=e2e-oauth-token', '/oauth/register?token=e2e-oauth-token']) {
      await page.goto(path);
      const found = await page
        .waitForFunction(
          () => Array.from(document.querySelectorAll('input')).some((input) => input.value === 'sso@example.com'),
          undefined,
          { timeout: 8000 },
        )
        .then(() => true)
        .catch(() => false);
      if (found) return;
    }
    throw new Error('OAuth 回跳注册页未预填邮箱');
  });
});
