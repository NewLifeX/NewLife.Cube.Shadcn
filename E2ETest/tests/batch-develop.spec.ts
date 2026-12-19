/**
 * 批量操作与开发操作（《皮肤功能清单》§6.3 C-08/C-09/C-10）
 *
 * 批量启用/停用/删除、按条件删除全部，以及备份/还原/清空表的入口与二次确认。
 */
import { expect, test, type Page } from '@playwright/test';
import { apiCreate, apiDelete, apiFind, login, searchField, tableRows, uniqueName } from './helpers';

const USER = '/api/Admin/User';
const PARAM = '/api/Admin/Parameter';

async function createUser(page: Page, name: string, enable: boolean) {
  return apiCreate(page, USER, { Name: name, Password: 'admin123', DisplayName: name, Sex: 1, Enable: enable, RoleId: 3 });
}

async function createParameter(page: Page, name: string, category?: string) {
  return apiCreate(page, PARAM, { Name: name, ...(category ? { Category: category } : {}), Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0 });
}

async function searchUsers(page: Page, keyword: string) {
  await page.goto('/Admin/User');
  await expect(page.getByTestId('data-table')).toBeVisible();
  // 新元数据不再下发关键字搜索：新建用户按 Id 倒序出现在第一页，可直接按行文本定位
  void keyword;
}

async function expectEnable(page: Page, ids: Array<unknown>, enable: boolean) {
  await expect
    .poll(async () => {
      for (const id of ids) {
        const res = await page.request.get(`${USER}/${id}`);
        const json = await res.json();
        if (json.data?.enable !== enable) return false;
      }
      return true;
    }, { timeout: 10_000 })
    .toBe(true);
}

test.describe('批量与开发操作', () => {
  test('批量启用与批量停用', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-batch');
    const first = await createUser(page, `${prefix}-a`, false);
    const second = await createUser(page, `${prefix}-b`, false);
    try {
      await searchUsers(page, prefix);
      const rows = tableRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).getByRole('checkbox').check();
      await rows.nth(1).getByRole('checkbox').check();
      await expect(page.getByTestId('batch-bar')).toContainText('已选择 2 项');

      await page.getByTestId('batch-bar').getByRole('button', { name: '批量启用' }).click();
      // 新版共享包对批量启停增加二次确认
      const enableDialog = page.getByRole('dialog').filter({ hasText: '批量启用' });
      await expect(enableDialog).toBeVisible();
      await enableDialog.getByRole('button', { name: '批量启用', exact: true }).click();
      await expect(page.getByText('批量启用成功')).toBeVisible();
      await expectEnable(page, [first.id, second.id], true);

      // 操作后清空选择，重新勾选两行执行停用
      await expect(page.getByTestId('batch-bar')).toHaveCount(0);
      const rows2 = tableRows(page).filter({ hasText: prefix });
      await rows2.nth(0).getByRole('checkbox').check();
      await rows2.nth(1).getByRole('checkbox').check();
      await page.getByTestId('batch-bar').getByRole('button', { name: '批量停用' }).click();
      const disableDialog = page.getByRole('dialog').filter({ hasText: '批量停用' });
      await expect(disableDialog).toBeVisible();
      await disableDialog.getByRole('button', { name: '批量停用', exact: true }).click();
      await expect(page.getByText('批量停用成功')).toBeVisible();
      await expectEnable(page, [first.id, second.id], false);
    } finally {
      await apiDelete(page, `${USER}/${first.id}`);
      await apiDelete(page, `${USER}/${second.id}`);
    }
  });

  test('批量删除选中记录', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-bdel');
    const first = await createParameter(page, `${prefix}-a`);
    const second = await createParameter(page, `${prefix}-b`);
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      // 新建参数按 Id 倒序出现在第一页，不再依赖关键字搜索
      const rows = tableRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).getByRole('checkbox').check();
      await rows.nth(1).getByRole('checkbox').check();

      await page.getByTestId('batch-bar').getByRole('button', { name: '删除选中' }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: '删除选中' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: '删除', exact: true }).click();
      await expect(page.getByText('删除成功')).toBeVisible();
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(0);
      expect(await apiFind(page, PARAM, prefix)).toHaveLength(0);
    } finally {
      await apiDelete(page, `${PARAM}/${first.id}`);
      await apiDelete(page, `${PARAM}/${second.id}`);
    }
  });

  test('按查询条件删除全部', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-dall');
    // 新元数据不再下发关键字搜索；改用 Parameter 的唯一 Category 作为筛选条件
    await createParameter(page, `${prefix}-a`, prefix);
    await createParameter(page, `${prefix}-b`, prefix);
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await searchField(page, '类别').locator('input').fill(prefix);
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(2);

      await page.getByRole('button', { name: /高级/ }).click();
      await page.getByRole('menuitem', { name: '删除全部' }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: '删除全部' });
      await expect(dialog).toContainText('当前筛选条件');
      await dialog.getByRole('button', { name: '删除', exact: true }).click();
      await expect(page.getByText('删除成功').first()).toBeVisible();
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(0);
      expect(await apiFind(page, PARAM, prefix)).toHaveLength(0);
    } finally {
      for (const row of await apiFind(page, PARAM, prefix)) await apiDelete(page, `${PARAM}/${row.id}`);
    }
  });

  test('备份/还原/清空表入口可见且二次确认', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByRole('button', { name: /高级/ }).click();
    for (const item of ['备份', '还原', '备份导出', '清空数据表']) {
      await expect(page.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
    }

    // 还原：危险确认，取消后不执行
    await page.getByRole('menuitem', { name: '还原', exact: true }).click();
    const restore = page.getByRole('dialog').filter({ hasText: '还原' });
    await expect(restore).toContainText('覆盖');
    await restore.getByRole('button', { name: '取消' }).click();
    await expect(restore).toHaveCount(0);

    // 清空表：必须输入 DELETE 才能确认
    await page.getByRole('button', { name: /高级/ }).click();
    await page.getByRole('menuitem', { name: '清空数据表' }).click();
    const clear = page.getByRole('dialog').filter({ hasText: '清空数据表' });
    await expect(clear).toContainText('不可恢复');
    const confirm = clear.getByRole('button', { name: '清空', exact: true });
    await expect(confirm).toBeDisabled();
    await clear.getByPlaceholder('DELETE').fill('DELETE');
    await expect(confirm).toBeEnabled();
    await clear.getByRole('button', { name: '取消' }).click();
    await expect(clear).toHaveCount(0);
  });
});
