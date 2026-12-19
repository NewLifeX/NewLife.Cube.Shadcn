/**
 * 全链路旅程（《皮肤功能清单》§6.4 手工冒烟自动化）
 *
 * 登录 → 工作台 → 主题 → 语言 → 列表 → 搜索 → 新增 → 导出 CSV →
 * 通知 → 个人中心/安全中心 → 退出登录。每一步都校验真实数据或请求。
 */
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, searchField } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

const USER = '/api/Admin/User';
const prefix = `journey-${Date.now()}`;

function dataRows(page: Page) {
  return page.getByTestId('data-table').locator('tbody tr');
}

function totalText(page: Page) {
  return page.getByText(/共 \d+ 条/).first();
}

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByTestId('login-form')).toBeVisible();
  await page.getByRole('textbox', { name: '用户名' }).fill(ADMIN.username);
  await page.getByRole('textbox', { name: '密码' }).fill(ADMIN.password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/home$/);
}

async function createUser(page: Page, name: string) {
  const res = await page.request.post(USER, {
    data: { Name: name, Password: 'admin123', DisplayName: name, Sex: 1, Enable: true, RoleId: 3 },
  });
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as Record<string, unknown>;
}

async function findUsers(page: Page, keyword: string) {
  const res = await page.request.get(USER, { params: { pageIndex: 0, pageSize: 50, q: keyword } });
  const json = await res.json();
  return (json.data ?? []) as Array<Record<string, unknown>>;
}

async function cleanup(page: Page, names: string[], notification?: string) {
  for (const name of names) {
    const rows = await findUsers(page, name).catch(() => []);
    for (const row of rows) if (row.name === name) await page.request.delete(`${USER}/${row.id}`).catch(() => undefined);
  }
  if (!notification) return;
  const found = await (await page.request.get('/api/Admin/NotificationRecord', { params: { pageIndex: 0, pageSize: 50, q: notification } })).json().catch(() => null);
  for (const row of found?.data ?? []) await page.request.post('/Notify/Delete', { data: { Id: row.id } }).catch(() => undefined);
}

test('《皮肤功能清单》§6.4 手工冒烟全链路', async ({ page }) => {
  const created: string[] = [];
  const notificationTitle = `${prefix}-notify`;
  let notificationSent = false;

  try {
    await test.step('1. 登录 admin/admin 进入工作台，KPI 为真实数值', async () => {
      await login(page);
      const kpiLabel = page.getByText('用户总数', { exact: true }).first();
      await expect(kpiLabel).toBeVisible();
      const card = page.locator('div.rounded-lg.border').filter({ has: kpiLabel }).first();
      const value = (await card.locator('p.text-3xl').innerText()).trim();
      expect(value, `用户总数应为数值，实际「${value}」`).toMatch(/^\d[\d,.]*%?$/);
      expect(Number(value.replace(/[,%]/g, ''))).toBeGreaterThan(0);

      const dash = await (await page.request.get('/api/Admin/Index/Dashboard')).json();
      expect(dash.code, JSON.stringify(dash)).toBe(0);
      expect((dash.data?.kpis ?? []).some((item: Record<string, unknown>) => item.name === 'UserCount' || item.label === '用户总数')).toBe(true);
    });

    await test.step('2. 深色主题切换改写根节点 class，再切回浅色', async () => {
      const html = page.locator('html');
      await expect(html).not.toHaveClass(/dark/);
      await page.getByTestId('theme-toggle').click();
      await page.getByRole('menuitem', { name: '深色模式' }).click();
      await expect(html).toHaveClass(/dark/);

      await page.getByTestId('theme-toggle').click();
      await page.getByRole('menuitem', { name: '浅色模式' }).click();
      await expect(html).not.toHaveClass(/dark/);
    });

    await test.step('3. 英文切换同步 html lang、侧栏与列头，再切回中文', async () => {
      await page.goto('/Admin/User');
      await expect(page.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible();
      await expect(page.getByRole('complementary').getByText('系统管理', { exact: true })).toBeVisible();

      await page.getByTestId('language-switch').click();
      await page.getByRole('menuitem', { name: 'English' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
      await expect(page.getByRole('complementary').getByText('System', { exact: true })).toBeVisible();
      await expect(page.getByRole('complementary').getByText('系统管理', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible();

      await page.getByTestId('language-switch').click();
      await page.getByRole('menuitem', { name: '简体中文' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(page.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible();
    });

    await test.step('4. 用户列表展示数据行与总数', async () => {
      await page.goto('/Admin/User');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await expect(totalText(page)).toBeVisible();
      expect(await dataRows(page).count()).toBeGreaterThan(0);
      const before = Number((await totalText(page).innerText()).replace(/\D/g, ''));
      expect(before).toBeGreaterThan(0);
    });

    await test.step('5. 使用新搜索字段按启用状态过滤，结果收窄后可重置', async () => {
      const first = await createUser(page, `${prefix}-a`);
      const second = await createUser(page, `${prefix}-b`);
      created.push(`${prefix}-a`, `${prefix}-b`);
      expect(first.id).toBeTruthy();
      expect(second.id).toBeTruthy();

      await page.goto('/Admin/User');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await expect.poll(async () => Number((await totalText(page).innerText()).replace(/\D/g, '')), { timeout: 15_000 }).toBeGreaterThan(2);

      // 新元数据不再下发关键字搜索：新建用户按 Id 倒序出现在第一页
      await expect(dataRows(page).filter({ hasText: `${prefix}-a` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-b` })).toHaveCount(1);

      const field = searchField(page, '启用');
      await field.getByRole('combobox').click();
      await page.getByRole('option', { name: '否', exact: true }).click();
      const requestPromise = page.waitForRequest((req) => {
        if (!req.url().includes('/api/Admin/User?')) return false;
        try {
          return /[?&]enable=/i.test(req.url());
        } catch {
          return false;
        }
      });
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
      const request = await requestPromise;
      const enableParam = [...new URL(request.url()).searchParams.entries()].find(([key]) => key.toLowerCase() === 'enable')?.[1];
      expect(enableParam?.toLowerCase()).toBe('false');
      // 新建用户是启用状态，不在停用结果中
      await expect(dataRows(page).filter({ hasText: `${prefix}-a` })).toHaveCount(0);
      await page.getByTestId('search-bar').getByRole('button', { name: '重置' }).click();
      await expect(dataRows(page).filter({ hasText: `${prefix}-a` })).toHaveCount(1);
    });

    await test.step('6. 只填必填新增用户，列表与接口均可查到', async () => {
      const name = `${prefix}-ui`;
      created.push(name);
      await page.getByTestId('add-button').click();
      const dialog = page.getByTestId('form-dialog');
      await expect(dialog).toBeVisible();
      await dialog.locator('[data-field="Name"] input').fill(name);
      await dialog.locator('[data-field="Password"] input').fill('admin123');
      await dialog.locator('[data-field="Sex"] button[role="combobox"]').click();
      await page.getByRole('option', { name: '男', exact: true }).click();
      await page.getByTestId('form-submit').click();
      await expect(dialog).toHaveCount(0, { timeout: 15_000 });

      await expect(dataRows(page).filter({ hasText: name })).toHaveCount(1);
      const rows = await findUsers(page, name);
      expect(rows.some((row) => row.name === name)).toBe(true);
    });

    await test.step('7. 导出 CSV 产生真实下载且文件名为 .csv', async () => {
      await page.getByRole('button', { name: '导出' }).click();
      const requestPromise = page.waitForRequest((req) => req.url().includes('/export'), { timeout: 20_000 });
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByRole('menuitem', { name: '导出 CSV' }).click();
      const [request, download] = await Promise.all([requestPromise, downloadPromise]);

      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
      const url = new URL(request.url());
      expect(url.pathname).toBe('/api/Admin/User/export');
      expect(url.searchParams.get('format')).toBe('Csv');
      expect(url.searchParams.get('q')).toBeNull();
    });

    await test.step('8. 通知铃铛展示未读数并可打开下拉', async () => {
      const send = await page.request.post('/api/Admin/NotificationSend/Send', {
        data: { ToAdmins: true, Title: notificationTitle, Content: 'E2E 旅程通知', Category: 'System', Level: 'Info', Channels: ['InApp'] },
      });
      expect((await send.json()).code).toBe(0);
      notificationSent = true;

      let unread = 0;
      await expect
        .poll(async () => {
          const json = await (await page.request.get('/Notify/Count')).json();
          unread = json.data?.count ?? 0;
          return unread;
        }, { timeout: 10_000 })
        .toBeGreaterThan(0);

      await page.goto('/home');
      const bell = page.getByTestId('notify-bell');
      await expect(bell).toContainText(String(unread));
      await bell.click();
      await expect(page.getByText(notificationTitle).first()).toBeVisible();
    });

    await test.step('9. 个人中心与安全中心可打开且关键区块可见', async () => {
      await page.goto('/profile');
      await expect(page.getByRole('heading', { name: '基本资料' })).toBeVisible();
      await expect(page.getByText('第三方绑定')).toBeVisible();
      await expect(page.getByRole('button', { name: '安全中心' })).toBeVisible();

      await page.goto('/profile/security');
      await expect(page.getByRole('heading', { name: '修改密码' })).toBeVisible();
      await expect(page.getByText('二步验证（MFA）')).toBeVisible();
      await expect(page.getByRole('heading', { name: '注销账号' })).toBeVisible();
    });
  } finally {
    await cleanup(page, created, notificationSent ? notificationTitle : undefined);
  }

  await test.step('10. 退出登录回到登录页，受保护页再次访问被重定向', async () => {
    await page.getByTestId('user-menu').click();
    await page.getByTestId('logout').click();
    await page.waitForURL(/\/login/);
    await expect(page.getByTestId('login-form')).toBeVisible();

    await page.goto('/Admin/User');
    await page.waitForURL(/\/login/);
    await expect(page.getByTestId('login-submit')).toBeVisible();
  });
});
