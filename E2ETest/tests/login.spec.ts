import { expect, test } from '@playwright/test';
import { ADMIN, login } from './helpers';

test.describe('认证', () => {
  test('登录页展示站点品牌与登录表单', async ({ page }) => {
    await page.goto('/login');
    // 站点品牌在页头展示，登录卡主标题为「登录魔方管理平台」（对齐设计稿登录页布局）
    await expect(page.getByText('新生命用户中心').first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('登录');
    await expect(page.getByRole('textbox', { name: '用户名' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: '密码' })).toBeVisible();
    await expect(page.getByTestId('login-submit')).toBeVisible();
  });

  test('错误密码提示错误且停留在登录页', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
    await page.getByRole('textbox', { name: '密码' }).fill('wrong-password');
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('正确密码登录进入工作台并加载真实聚合数据', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('heading', { name: /早上好|中午好|下午好|晚上好|夜深了/ })).toBeVisible();
    // KPI 卡片来自 Admin/Index/Dashboard
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.getByText('性能监控')).toBeVisible();
    await expect(page.getByTestId('ai-assistant')).toHaveCount(0);
  });

  test('未登录访问受保护页面跳转登录页', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page).toHaveURL(/\/login/);
  });

  test('注册页可打开并展示注册表单', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: '注册账号' })).toBeVisible();
    await expect(page.getByTestId('register-username')).toBeVisible();
  });

  test('忘记密码页可打开', async ({ page }) => {
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: '重置密码' })).toBeVisible();
    await expect(page.getByRole('button', { name: '发送验证码' })).toBeVisible();
  });

  test('服务端要求 MFA 时弹出二步验证并提交验证码', async ({ page }) => {
    await page.route('**/Auth/Login', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: -7, message: 'mfa_required:tok123', data: { mfaToken: 'tok123' } }),
      }),
    );
    let verified = false;
    await page.route('**/Mfa/Verify', (route) => {
      verified = true;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: -1, message: '验证码错误，请重试', data: null }),
      });
    });

    await page.goto('/login');
    await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
    await page.getByRole('textbox', { name: '密码' }).fill(ADMIN.password);
    await page.getByTestId('login-submit').click();

    const dialog = page.getByTestId('mfa-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox').fill('123456');
    await dialog.getByRole('button', { name: '验证并登录' }).click();

    await expect.poll(() => verified).toBe(true);
    await expect(page.getByTestId('login-error')).toContainText('验证码错误');
    await expect(page).toHaveURL(/\/login/);
  });

  test('服务端触发风控时展示图片验证码', async ({ page }) => {
    await page.route('**/Auth/Login', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: -6,
          message: 'Captcha required',
          data: null,
          captchaId: 'cap-1',
          captchaImage: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32"></svg>',
        }),
      }),
    );

    await page.goto('/login');
    await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
    await page.getByRole('textbox', { name: '密码' }).fill(ADMIN.password);
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('captcha-input')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
