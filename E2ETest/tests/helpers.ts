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

/** 生成带唯一后缀的测试数据名称，避免与真实数据冲突 */
export function uniqueName(prefix = 'e2e6') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 通过 API 创建数据，要求返回 code=0 */
export async function apiCreate(page: Page, path: string, data: Record<string, unknown>) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), `POST ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `POST ${path}: ${JSON.stringify(json)}`).toBe(0);
  return json.data as Record<string, unknown>;
}

/** 通过 API 删除数据（容忍已不存在） */
export async function apiDelete(page: Page, path: string) {
  const res = await page.request.delete(path);
  return res.ok();
}

/** 按关键字查询接口数据 */
export async function apiFind(page: Page, path: string, keyword: string) {
  const res = await page.request.get(path, { params: { pageIndex: 0, pageSize: 100, q: keyword } });
  expect(res.ok(), `GET ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `GET ${path}: ${JSON.stringify(json)}`).toBe(0);
  return (json.data ?? []) as Record<string, unknown>[];
}

/** 数据行（排除空状态行） */
export function tableRows(page: Page) {
  return page.getByTestId('data-table').locator('tbody tr').filter({ has: page.locator('td') });
}

/** 真实数据行（空状态提示也占一行，计数时排除） */
export function dataRows(page: Page) {
  return tableRows(page).filter({ hasNotText: '没有匹配的记录' }).filter({ hasNotText: '暂无数据' });
}

/**
 * 搜索区字段容器（Label + 控件）
 *
 * @param page 页面
 * @param label 字段显示名（精确匹配标签文本）
 */
export function searchField(page: Page, label: string) {
  return page
    .getByTestId('search-bar')
    .locator('div.min-w-0')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();
}

/** 打开列表页「高级」菜单（导入导出的唯一入口） */
export async function openAdvancedMenu(page: Page) {
  await page.getByTestId('advanced-menu-trigger').click();
  await expect(page.getByRole('menu')).toBeVisible();
}

/** 表单项容器（FormPanel 按 data-field 输出） */
export function formField(dialog: ReturnType<Page['getByTestId']>, label: string) {
  return dialog.locator('[data-field]').filter({ hasText: new RegExp(`^${label}`) }).first();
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
