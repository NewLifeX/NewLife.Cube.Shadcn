import { expect, test } from '@playwright/test';
import { login, openMenu } from './helpers';

async function rightClickTab(page: import('@playwright/test').Page, title: string) {
  await page.getByTestId('tab').filter({ hasText: title }).first().click({ button: 'right' });
  return page.getByTestId('tab-context-menu');
}

test.describe('菜单与导航', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, '/home');
  });

  test('侧边栏二级菜单可展开并导航', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await expect(page).toHaveURL(/\/Admin\/Role/);
    await expect(page.getByRole('heading', { name: '角色' })).toBeVisible();
    await expect(page.getByTestId('tabs')).toContainText('角色');
  });

  test('侧栏叶子菜单图标按语义区分', async ({ page }) => {
    const aside = page.locator('aside').first();
    await expect(aside.getByText('系统管理', { exact: true })).toBeVisible();
    // 展开两个根菜单，叶子项才会渲染
    await aside.getByRole('button', { name: /系统管理/ }).first().click();
    await aside.getByRole('button', { name: /魔方管理/ }).first().click();

    // 叶子项没有 aria-expanded（只有分组标题才有）
    const icons = await aside.locator('button:not([aria-expanded])').evaluateAll((items) =>
      items.map((el) => {
        const label = (el.textContent || '').trim();
        const cls = el.querySelector('svg')?.getAttribute('class') || '';
        const name = /(?:^|\s)lucide-([a-z0-9-]+)/.exec(cls)?.[1] || '';
        return { label, name: name === 'lucide' ? '' : name };
      }),
    );

    expect(icons.length).toBeGreaterThanOrEqual(10);
    const missing = icons.filter((item) => !item.name).map((item) => item.label);
    expect(missing, `缺少图标的菜单：${missing.join('、')}`).toEqual([]);
    const distinct = new Set(icons.map((item) => item.name)).size;
    expect(distinct).toBeGreaterThanOrEqual(Math.ceil(icons.length / 2));
  });

  test('Ctrl+K 菜单搜索可跳转', async ({ page }) => {
    await page.keyboard.press('Control+k');
    const input = page.getByTestId('menu-search-input');
    await expect(input).toBeVisible();
    await input.fill('用户');
    const results = page.getByTestId('menu-search-results');
    await expect(results.getByRole('button').first()).toContainText('系统管理 › 用户');
    await results.getByRole('button').first().click();
    await expect(page).toHaveURL(/\/Admin\/User/);
    await expect(page.getByRole('heading', { name: '用户' })).toBeVisible();
  });

  test('多标签页支持关闭', async ({ page }) => {
    await openMenu(page, '系统管理', '部门');
    await expect(page.getByTestId('tabs')).toContainText('部门');
    const closers = page.getByTestId('tab-close');
    const before = await closers.count();
    expect(before).toBeGreaterThan(0);
    await closers.last().click();
    await expect(page.getByTestId('tab-close')).toHaveCount(before - 1);
  });

  test('右键固定首页：可刷新和关闭其他，关闭当前与仅剩首页时相应项置灰', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');

    const menu = await rightClickTab(page, '首页');
    await expect(menu.getByRole('menuitem', { name: '刷新当前' })).toBeEnabled();
    await expect(menu.getByRole('menuitem', { name: '关闭', exact: true })).toBeDisabled();
    await expect(menu.getByRole('menuitem', { name: '关闭其他' })).toBeEnabled();
    await expect(menu.getByRole('menuitem', { name: '关闭全部' })).toBeEnabled();

    await menu.getByRole('menuitem', { name: '关闭其他' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('tab')).toHaveCount(1);
    await expect(page.getByTestId('tabs')).toContainText('首页');

    const onlyHome = await rightClickTab(page, '首页');
    await expect(onlyHome.getByRole('menuitem', { name: '关闭', exact: true })).toBeDisabled();
    await expect(onlyHome.getByRole('menuitem', { name: '关闭其他' })).toBeDisabled();
    await expect(onlyHome.getByRole('menuitem', { name: '关闭全部' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tab-context-menu')).toHaveCount(0);
  });

  test('右键非激活标签的关闭其他会保留目标并切换过去', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');

    const menu = await rightClickTab(page, '角色');
    await menu.getByRole('menuitem', { name: '关闭其他' }).click();
    await expect(page).toHaveURL(/\/Admin\/Role/);
    await expect(page.getByTestId('tab')).toHaveCount(2);
    await expect(page.getByTestId('tabs')).toContainText('首页');
    await expect(page.getByTestId('tabs')).toContainText('角色');
  });

  test('右键非激活标签关闭只关闭目标，不改变当前页', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');
    const current = page.url();

    const menu = await rightClickTab(page, '角色');
    await menu.getByRole('menuitem', { name: '关闭', exact: true }).click();
    await expect(page).toHaveURL(current);
    await expect(page.getByTestId('tab')).toHaveCount(2);
    await expect(page.getByTestId('tabs')).not.toContainText('角色');
    await expect(page.getByTestId('tabs')).toContainText('部门');
  });

  test('右键刷新非激活标签：切换目标并重新加载页面数据', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');

    const menu = await rightClickTab(page, '角色');
    const reloaded = page.waitForRequest((request) => request.url().includes('/api/Admin/Role'));
    await menu.getByRole('menuitem', { name: '刷新当前' }).click();
    await reloaded;
    await expect(page).toHaveURL(/\/Admin\/Role/);
    await expect(page.getByTestId('tab').filter({ hasText: '角色' })).toHaveAttribute('aria-selected', 'true');
  });

  test('右键关闭全部只保留首页并回到首页', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');

    const menu = await rightClickTab(page, '部门');
    await menu.getByRole('menuitem', { name: '关闭全部' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('tab')).toHaveCount(1);
    await expect(page.getByTestId('tabs')).toContainText('首页');
  });

  test('聚焦标签后可按 Shift+F10 打开右键菜单', async ({ page }) => {
    const tab = page.getByTestId('tab').filter({ hasText: '首页' }).first();
    await tab.focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.getByTestId('tab-context-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tab-context-menu')).toHaveCount(0);
  });

  test('恢复的旧会话标签标题随菜单就绪自动刷新（含非激活标签）', async ({ page }) => {
    await openMenu(page, '系统管理', '角色');
    await openMenu(page, '系统管理', '部门');
    await page.evaluate(() => {
      const key = 'cube-shadcn-tabs';
      const tabs = JSON.parse(sessionStorage.getItem(key) || '[]') as { title: string }[];
      for (const tab of tabs) tab.title = 'STALE-TITLE';
      sessionStorage.setItem(key, JSON.stringify(tabs));
    });
    await page.reload();
    await expect(page.getByTestId('tabs')).toContainText('角色');
    await expect(page.getByTestId('tabs')).toContainText('部门');
    await expect(page.getByTestId('tabs')).not.toContainText('STALE-TITLE');
  });

  test('深浅主题切换持久化', async ({ page }) => {
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/dark/);
    await page.getByTestId('theme-toggle').click();
    await page.getByRole('menuitem', { name: '深色模式' }).click();
    await expect(html).toHaveClass(/dark/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
    // 恢复浅色
    await page.getByTestId('theme-toggle').click();
    await page.getByRole('menuitem', { name: '浅色模式' }).click();
    await expect(html).not.toHaveClass(/dark/);
  });

  test('界面语言切换为英文', async ({ page }) => {
    await page.getByTestId('language-switch').click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/home/);
    await expect(page.getByRole('button', { name: /Search menus/ })).toBeVisible();
    // 恢复中文，避免影响后续用例（localStorage 按上下文保留）
    await page.getByTestId('language-switch').click();
    await page.getByRole('menuitem', { name: '简体中文' }).click();
  });
});
