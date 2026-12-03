import { expect, type Page, type Route } from '@playwright/test';

/** 默认管理员账号（UserCenter SQLite 初始化） */
export const ADMIN = { username: 'admin', password: 'admin' };

/**
 * 通过登录页登录，等待工作台加载完成
 *
 * @param page Playwright 页面
 * @param target 登录后目标路径（默认首页）
 */
export async function login(page: Page, target = '/home') {
  await page.goto('/login');
  await expect(page.getByTestId('login-form')).toBeVisible();
  await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
  await page.getByRole('textbox', { name: '密码' }).fill(ADMIN.password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(new RegExp(target.replace('/', '\\/') + '$'));
  await expect(page.locator('header')).toBeVisible();
}

/** 打开菜单（两级） */
export async function openMenu(page: Page, parent: string, child?: string) {
  const nav = page.getByRole('complementary');
  const childButton = child ? nav.getByRole('button', { name: child, exact: true }) : null;
  // 当前路径可能已自动展开分组；仅当子项不可见时才点击父级，避免误收起
  if (!childButton || !(await childButton.isVisible().catch(() => false))) {
    await nav.getByRole('button', { name: parent }).click();
  }
  if (childButton) await childButton.click();
}

/**
 * 注入启用 AI 的站点配置，并拦截 AI 对话 SSE
 *
 * @returns 释放拦截器（测试结束自动清理，无需显式调用）
 */
export async function mockAi(page: Page, sse: string) {
  await page.route('**/Cube/Site*', async (route: Route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data = {
      ...(json.data ?? {}),
      features: {
        ...(json.data?.features ?? {}),
        ai: { enabled: true, primaryColor: '#2ecc71', secondaryColor: '#1e8e3e' },
      },
    };
    await route.fulfill({ response, json });
  });

  await page.route('**/Cube/GetAiConfig*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, data: { AISwitch: true, AIPrimaryColor: '#2ecc71', AISecondaryColor: '#1e8e3e' } }),
    }),
  );

  await page.route('**/Ai/AiChat*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: sse,
    }),
  );
}
