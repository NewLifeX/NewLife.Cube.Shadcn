import { expect, test } from '@playwright/test';
import { login, openMenu } from './helpers';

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
