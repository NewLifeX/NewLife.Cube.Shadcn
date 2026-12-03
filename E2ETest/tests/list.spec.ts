import { expect, test } from '@playwright/test';
import { login, openMenu } from './helpers';

test.describe('实体列表与表单', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, '/home');
    await openMenu(page, '系统管理', '用户');
    await expect(page).toHaveURL(/\/Admin\/User/);
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('列表展示真实数据与分页统计', async ({ page }) => {
    await expect(page.getByRole('cell', { name: 'admin', exact: true })).toBeVisible();
    await expect(page.getByText(/共 \d+ 条/)).toBeVisible();
    await expect(page.getByTestId('add-button')).toBeVisible();
  });

  test('关键字搜索缩小结果', async ({ page }) => {
    await page.getByTestId('search-bar').getByRole('textbox').first().fill('admin');
    await page.getByTestId('search-bar').getByRole('button', { name: '搜索' }).click();
    await expect(page.getByRole('cell', { name: 'admin', exact: true })).toBeVisible();
    await expect(page.getByText(/共 1 条/)).toBeVisible();
  });

  test('新增表单必填校验阻止提交', async ({ page }) => {
    await page.getByTestId('add-button').click();
    await expect(page.getByTestId('form-dialog')).toBeVisible();
    await page.getByTestId('form-submit').click();
    await expect(page.getByTestId('form-error')).toContainText('不能为空');
    await expect(page.getByTestId('form-dialog')).toBeVisible();
  });

  test('列设置支持隐藏列并在刷新后保持', async ({ page }) => {
    const header = page.getByRole('columnheader', { name: '昵称' });
    await expect(header).toBeVisible();

    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('checkbox', { name: '昵称' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('columnheader', { name: '昵称' })).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '昵称' })).toHaveCount(0);

    // 清理：恢复默认，避免影响其它用例
    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('dialog').getByRole('button', { name: '恢复默认' }).click();
    await expect(page.getByRole('columnheader', { name: '昵称' })).toBeVisible();
  });

  test('表格/图表视图可切换', async ({ page }) => {
    await page.getByRole('button', { name: '图表', exact: true }).click();
    await expect(page.getByTestId('data-table')).toHaveCount(0);
    await page.getByRole('button', { name: '表格', exact: true }).click();
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('树形实体按父子层级渲染并可折叠', async ({ page }) => {
    await openMenu(page, '系统管理', '菜单');
    await expect(page).toHaveURL(/\/Admin\/Menu/);
    await expect(page.getByTestId('data-table')).toBeVisible();
    const toggles = page.getByTestId('tree-toggle');
    await expect(toggles.first()).toBeVisible();
    const before = await toggles.count();
    expect(before).toBeGreaterThan(0);
    await toggles.first().click();
    // 折叠后仍可看到主表，且展开按钮数量不增加
    await expect(page.getByTestId('data-table')).toBeVisible();
    expect(await toggles.count()).toBeLessThanOrEqual(before);
  });

  test('开发模式展示备份/还原/清空等操作', async ({ page }) => {
    // 拦截 meta 注入 development 标记，验证高级菜单的开发操作入口
    await page.route('**/api/Admin/User/meta*', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const data = json.data ?? json;
      data.setting = { ...(data.setting ?? {}), develop: true, isSystem: true };
      json.data = data;
      await route.fulfill({ response, json });
    });
    await page.reload();
    await expect(page.getByTestId('data-table')).toBeVisible();
    await page.getByRole('button', { name: '高级' }).click();
    await expect(page.getByRole('menuitem', { name: '导出 Excel', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '导入', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '备份', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '还原', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '备份导出', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '清空数据表', exact: true })).toBeVisible();
  });
});
