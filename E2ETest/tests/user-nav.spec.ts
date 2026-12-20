import { expect, test, type Page } from '@playwright/test';
import { apiCreate, apiDelete, login, uniqueName } from './helpers';

const nav = (page: Page) => page.getByTestId('user-nav');

/** 打开/关闭多租户设置；返回还原函数（设置原本已是目标值时返回 noop） */
async function setEnableTenant(page: Page, value: boolean): Promise<() => Promise<void>> {
  const res = await page.request.get('/api/Admin/Cube');
  expect(res.ok()).toBeTruthy();
  const json = await res.json();
  const before = json?.data?.enableTenant === true;
  if (before === value) return async () => {};
  const data = { ...json.data, enableTenant: value };
  const put = await page.request.put('/api/Admin/Cube', { data });
  expect(put.ok(), `PUT /api/Admin/Cube enableTenant=${value}`).toBeTruthy();
  return async () => {
    await page.request.put('/api/Admin/Cube', { data: { ...data, enableTenant: before } });
  };
}

test.describe('用户导航 UserNav（真实用户中心）', () => {
  test('管理员查看用户：六项导航保持目标 id，刷新仍可用，资料详情可加载', async ({ page }) => {
    await login(page);
    await expect(nav(page)).toHaveCount(0);

    await page.goto('/Admin/User/Detail?Id=1');
    await expect(page.getByTestId('user-detail-card')).toBeVisible({ timeout: 20000 });
    await expect(nav(page)).toBeVisible();
    await expect(nav(page)).toHaveAttribute('data-context', 'admin');
    await expect(nav(page)).toHaveAttribute('data-active-key', 'detail');
    await expect(nav(page).locator('.cube-user-nav__item')).toHaveText(['资料详情', '关联账号', '令牌', 'OAuth 日志', '操作日志', '通知记录']);
    await expect(nav(page).locator('.cube-user-nav__target-name')).toHaveText('用户 #1');
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText('资料详情');
    // 字段标签来自后端 /meta
    await expect(page.getByTestId('user-detail-card')).toContainText('编号');
    await expect(page.getByTestId('user-detail-card')).toContainText('名称');
    await expect(page.getByTestId('user-detail-target')).toHaveText('用户 #1');

    const steps: Array<[string, string, string]> = [
      ['关联账号', '/Admin/UserConnect?userId=1', 'data-table'],
      ['令牌', '/Admin/UserToken?userId=1', 'data-table'],
      ['OAuth 日志', '/Admin/OAuthLog?userId=1', 'data-table'],
      ['操作日志', '/Admin/Log?userId=1', 'audit-log-page'],
      ['通知记录', '/Admin/NotificationRecord?userId=1&channel=InApp', 'data-table'],
    ];
    for (const [label, expected, readyTestId] of steps) {
      await nav(page).locator('a').filter({ hasText: label }).click();
      await page.waitForURL((url) => url.pathname + url.search === expected, { timeout: 15000 });
      await expect(nav(page)).toBeVisible();
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText(label);
      await expect(nav(page).locator('.cube-user-nav__item.is-active')).toHaveCount(1);
      await expect(page.getByTestId(readyTestId)).toBeVisible({ timeout: 15000 });
      if (label === '操作日志') {
        // 直接刷新审计日志（自定义页）也不能停在“正在加载页面与元数据…”
        await page.reload();
        await expect(page.getByTestId('audit-log-page')).toBeVisible({ timeout: 15000 });
        await expect(nav(page)).toBeVisible({ timeout: 15000 });
        await expect(nav(page).locator('[aria-current="page"]')).toHaveText('操作日志');
      }
    }

    // 刷新后目标 id 与激活态保持
    await page.reload();
    await expect(page).toHaveURL(/\/Admin\/NotificationRecord\?userId=1&channel=InApp$/);
    await expect(nav(page)).toBeVisible({ timeout: 20000 });
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText('通知记录');
    await expect(nav(page).locator('.cube-user-nav__target-name')).toHaveText('用户 #1');

    // 回到资料详情（含路径式 id 兼容）
    await nav(page).locator('a').filter({ hasText: '资料详情' }).click();
    await page.waitForURL((url) => url.pathname + url.search === '/Admin/User/Detail?Id=1');
    await expect(page.getByTestId('user-detail-card')).toBeVisible();
    await page.goto('/Admin/User/Detail/1');
    await expect(page.getByTestId('user-detail-card')).toBeVisible();
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText('资料详情');

    // Edit 激活资料详情
    await page.goto('/Admin/User/Edit?Id=1');
    await expect(nav(page)).toBeVisible();
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText('资料详情');

    // 用户列表 / 无关页面不显示
    await page.goto('/Admin/User');
    await expect(nav(page)).toHaveCount(0);
    await page.goto('/home');
    await expect(nav(page)).toHaveCount(0);
  });

  test('本人账户：资料 → 账号安全 → 我的租户，激活态正确且页面可用', async ({ page }) => {
    await login(page);
    const restore = await setEnableTenant(page, true);
    try {
      await page.goto('/profile');
      await expect(nav(page)).toBeVisible({ timeout: 20000 });
      await expect(nav(page)).toHaveAttribute('data-context', 'self');
      await expect(nav(page).locator('.cube-user-nav__item')).toHaveText(['资料', '账号安全', '我的租户']);
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText('资料');
      await expect(nav(page).locator('.cube-user-nav__target')).toHaveCount(0);

      await nav(page).locator('a').filter({ hasText: '账号安全' }).click();
      await page.waitForURL('**/profile/security');
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText('账号安全');
      await expect(page.getByRole('heading', { name: '修改密码' })).toBeVisible();

      await nav(page).locator('a').filter({ hasText: '我的租户' }).click();
      await page.waitForURL('**/profile/tenants');
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText('我的租户');
      await expect(page.getByTestId('tenant-page')).toBeVisible();
      await expect(nav(page).locator('.cube-user-nav__item')).toHaveText(['资料', '账号安全', '我的租户']);

      // 刷新后本人上下文仍在
      await page.reload();
      await expect(nav(page)).toBeVisible({ timeout: 20000 });
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText('我的租户');
    } finally {
      await restore();
    }
  });

  test('非管理员无法通过 ?userId= 查看他人上下文；无关页面不显示', async ({ page, browser }) => {
    await login(page);
    const name = uniqueName('e2e6_unav');
    const password = 'admin123';
    const low = await apiCreate(page, '/api/Admin/User', {
      Name: name,
      Password: password,
      DisplayName: 'E2E无权限',
      Sex: 1,
      Enable: true,
      RoleId: 3,
    });
    // 新上下文沿用当前测试的实际 origin，避免硬编码端口与实际 webServer/E2E_BASE_URL 不一致
    const ctx = await browser.newContext({
      baseURL: new URL(page.url()).origin,
      locale: 'zh-CN',
      storageState: { cookies: [], origins: [] },
    });
    try {
      const lowPage = await ctx.newPage();
      await lowPage.goto('/login');
      await lowPage.getByRole('textbox', { name: '用户名' }).fill(name);
      await lowPage.getByRole('textbox', { name: '密码' }).fill(password);
      await lowPage.getByTestId('login-submit').click();
      await lowPage.waitForURL((url) => !url.pathname.startsWith('/login'));

      await expect(nav(lowPage)).toHaveCount(0);

      for (const path of [
        '/Admin/User/Detail?Id=1',
        '/Admin/UserConnect?userId=1',
        '/Admin/UserToken?userId=1',
        '/Admin/OAuthLog?userId=1',
        '/Admin/Log?userId=1',
        '/Admin/NotificationRecord?userId=1&channel=InApp',
      ]) {
        await lowPage.goto(path);
        if (path.startsWith('/Admin/User/Detail')) {
          await expect(lowPage.getByTestId('user-detail-forbidden')).toBeVisible({ timeout: 15000 });
        } else {
          await lowPage.waitForTimeout(700);
        }
        await expect(nav(lowPage), path).toHaveCount(0);
      }
      await expect(lowPage.locator('.cube-user-nav')).toHaveCount(0);

      // 本人账户仍只显示自己的资料 / 安全，不出现管理员项
      await lowPage.goto('/profile');
      await expect(nav(lowPage)).toBeVisible({ timeout: 15000 });
      await expect(nav(lowPage)).toHaveAttribute('data-context', 'self');
      const selfTexts = (await nav(lowPage).locator('.cube-user-nav__item').allInnerTexts()).map((text) => text.trim());
      for (const adminLabel of ['资料详情', '关联账号', '令牌', 'OAuth 日志', '操作日志', '通知记录']) {
        expect(selfTexts).not.toContain(adminLabel);
      }
    } finally {
      await ctx.close();
      await apiDelete(page, `/api/Admin/User/${low.id}`);
    }
  });

  test.describe('手机宽度', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('导航仅在条内横滚，页面无横向溢出，键盘可操作', async ({ page }) => {
      await login(page);
      await page.goto('/Admin/User/Detail?Id=1');
      await expect(nav(page)).toBeVisible({ timeout: 20000 });
      await expect(nav(page).locator('.cube-user-nav__item')).toHaveCount(6);

      const metrics = await page.evaluate(() => {
        const track = document.querySelector('[data-testid="user-nav"] .cube-user-nav__track') as HTMLElement | null;
        const items = Array.from(document.querySelectorAll('[data-testid="user-nav"] .cube-user-nav__item')) as HTMLElement[];
        return {
          docScrollW: document.documentElement.scrollWidth,
          docClientW: document.documentElement.clientWidth,
          bodyScrollW: document.body.scrollWidth,
          trackScrollW: track?.scrollWidth ?? 0,
          trackClientW: track?.clientWidth ?? 0,
          minItemHeight: Math.min(...items.map((el) => el.getBoundingClientRect().height)),
        };
      });
      expect(metrics.docScrollW, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.docClientW);
      expect(metrics.bodyScrollW).toBeLessThanOrEqual(metrics.docClientW);
      expect(metrics.trackScrollW).toBeGreaterThan(metrics.trackClientW);
      expect(metrics.minItemHeight).toBeGreaterThanOrEqual(40);

      // 横向滚动确实可用，并触发右侧渐隐状态切换
      await page.evaluate(() => {
        const track = document.querySelector('[data-testid="user-nav"] .cube-user-nav__track') as HTMLElement;
        track.scrollLeft = track.scrollWidth;
        track.dispatchEvent(new Event('scroll'));
      });
      expect(await nav(page).evaluate((el) => el.classList.contains('has-right'))).toBe(false);

      // 键盘：Tab 聚焦到第二项，焦点可见；Enter 可激活
      const first = nav(page).locator('a').first();
      await first.focus();
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-usernav-key') ?? null);
      expect(focused).toBe('connects');
      const outline = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return '';
        const cs = getComputedStyle(el);
        return `${cs.outlineStyle}|${cs.outlineWidth}`;
      });
      expect(outline.split('|')[0]).not.toBe('none');
      expect(parseFloat(outline.split('|')[1] || '0')).toBeGreaterThan(0);

      await page.keyboard.press('Enter');
      await page.waitForURL((url) => url.pathname + url.search === '/Admin/UserConnect?userId=1');
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText('关联账号');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });
});
