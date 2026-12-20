import { expect, test } from '@playwright/test';
import { login, openAdvancedMenu, openMenu, searchField } from './helpers';
import { buildZip } from './zip';

test.describe('实体列表与表单', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, '/home');
    await openMenu(page, '系统管理', '用户');
    await expect(page).toHaveURL(/\/Admin\/User/);
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('列表展示真实数据与分页统计', async ({ page }) => {
    // 累计测试数据会超过一页，admin 不一定在第一页；首行与分页统计必须可见
    await expect(page.getByTestId('data-table').locator('tbody tr').first()).toBeVisible();
    await expect(page.getByText(/共 \d+ 条/).first()).toBeVisible();
    await expect(page.getByTestId('add-button')).toBeVisible();
  });

  test('新搜索字段按启用状态筛选', async ({ page }) => {
    // 新元数据不再下发关键字搜索：改为“启用=否”筛选
    await expect(page.getByTestId('search-keyword')).toHaveCount(0);
    const field = searchField(page, '启用');
    await field.getByRole('combobox').click();
    await page.getByRole('option', { name: '否', exact: true }).click();
    await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByText(/共 \d+ 条/).first()).toBeVisible();
  });

  test('新增表单必填校验阻止提交', async ({ page }) => {
    await page.getByTestId('add-button').click();
    await expect(page.getByTestId('form-dialog')).toBeVisible();
    await page.getByTestId('form-submit').click();
    const dialog = page.getByTestId('form-dialog');
    await expect(dialog).toContainText('名称 不能为空');
    await expect(dialog).toContainText('性别 不能为空');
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
    // 导入导出是高级菜单的唯一入口；工具栏不再另摆常驻按钮
    await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '导入', exact: true })).toHaveCount(0);
    await openAdvancedMenu(page);
    for (const item of ['导出 Excel', '导出 CSV', '导出 JSON', '导出 XML', '导出 Zip', '导入']) {
      await expect(page.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
    }
    for (const item of ['备份', '还原', '备份导出', '清空数据表']) {
      await expect(page.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
    }
  });

  test('导出 Zip 触发 zip 下载', async ({ page }) => {
    await openAdvancedMenu(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: '导出 Zip' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/i);
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    const name = `e2e-zip-${Date.now()}`;
    // 显式主键，避免 Merge 命中已有行
    const id = 9_600_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;

    await openAdvancedMenu(page);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: buildZip([{ name: 'users.csv', content: csv }]),
    });

    // C-07：Zip 自动解包导入，结果弹窗给出汇总
    const dialog = page.getByRole('dialog').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByText(/成功/)).toBeVisible();
    await dialog.getByRole('button', { name: /确定|关闭/ }).click();

    // 落库校验：按关键字查接口确认新行存在
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    expect(JSON.stringify(await res.json())).toContain('Zip导入');
  });
});
