/**
 * 角色菜单差异（《皮肤功能清单》§6.3）
 *
 * 通过 API 创建受限账号，验证看不到未授权菜单且直接访问实体页被 403 拦截。
 */
import { expect, test } from '@playwright/test';
import { apiCreate, apiDelete, login, uniqueName } from './helpers';

test.describe('角色与权限', () => {
  test('受限账号菜单受限且直接访问实体页被拒', async ({ page, browser }) => {
    await login(page);
    const name = uniqueName('e2e6_low');
    const user = await apiCreate(page, '/api/Admin/User', {
      Name: name,
      Password: 'admin123',
      DisplayName: 'E2E受限账号',
      Sex: 1,
      Enable: true,
      RoleId: 3, // 普通用户
    });

    const context = await browser.newContext();
    try {
      const low = await context.newPage();
      await low.goto('/login');
      await low.getByRole('textbox', { name: '用户名' }).fill(name);
      await low.getByRole('textbox', { name: '密码' }).fill('admin123');
      await low.getByTestId('login-submit').click();
      await low.waitForURL((url) => !url.pathname.startsWith('/login'));

      const nav = low.getByRole('complementary');
      await expect(nav.getByText('用户', { exact: true })).toHaveCount(0);
      await expect(nav.getByText('角色', { exact: true })).toHaveCount(0);

      // 直接访问用户管理：无查看权限，页面给出 403 文案且不渲染表格
      await low.goto('/Admin/User');
      await expect(low.getByText('没有权限访问该页面')).toBeVisible();
      await expect(low.getByTestId('data-table')).toHaveCount(0);
      await expect(low.getByTestId('add-button')).toHaveCount(0);
    } finally {
      await context.close();
      await apiDelete(page, `/api/Admin/User/${user.id}`);
    }
  });
});
