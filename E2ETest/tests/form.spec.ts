/**
 * 表单 ItemType 与校验（《皮肤功能清单》§6.3 D-02/D-03/D-04）
 *
 * 覆盖文本/密码/枚举/映射/多选/开关/数字/日期/图片/富文本/地区/大文本/时长，
 * 以及必填逐字段提示与服务端错误展示。
 */
import { expect, test, type Page } from '@playwright/test';
import { apiDelete, apiFind, apiCreate, login, searchField, uniqueName } from './helpers';

const USER = '/api/Admin/User';
const PARAM = '/api/Admin/Parameter';

async function search(page: Page, path: string, keyword: string) {
  await page.goto(path);
  await expect(page.getByTestId('data-table')).toBeVisible();
  // 新元数据不再下发关键字搜索：Parameter 用 Category 文本字段做唯一筛选
  await searchField(page, '类别').locator('input').fill(keyword);
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
}

test.describe('表单 ItemType 与校验', () => {
  test('用户新增表单渲染全部字段控件', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await page.getByTestId('add-button').click();
    const modal = page.getByTestId('form-dialog');
    await expect(modal).toBeVisible();

    await expect(modal.locator('[data-field="Name"] input')).toBeVisible();
    await expect(modal.locator('[data-field="Password"] input[type="password"]')).toBeVisible();
    await expect(modal.locator('[data-field="Sex"] button[role="combobox"]')).toBeVisible();
    await expect(modal.locator('[data-field="RoleName"] button[role="combobox"]')).toBeVisible();
    // 角色组为多选下拉
    await expect(modal.locator('[data-field="RoleIds"] button').first()).toBeVisible();
    await expect(modal.locator('[data-field="Enable"] button[role="switch"]')).toBeVisible();
    await expect(modal.locator('[data-field="Age"] input[type="number"]')).toBeVisible();
    await expect(modal.locator('[data-field="Birthday"] input[type="date"]')).toBeVisible();
    await expect(modal.locator('[data-field="Avatar"] [data-testid="attachment-field"]')).toBeVisible();
    await expect(modal.locator('[data-field="Remark"] [data-testid="rich-text-editor"]')).toBeVisible();
    await expect(modal.locator('[data-field="AreaId"] select')).toHaveCount(4);

    await modal.getByRole('button', { name: '取消' }).click();
    await expect(modal).toHaveCount(0);
  });

  test('必填校验逐字段提示并阻止提交', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/Parameter');
    await page.getByTestId('add-button').click();
    const modal = page.getByTestId('form-dialog');
    await expect(modal).toBeVisible();

    await page.getByTestId('form-submit').click();
    for (const field of ['Name', 'Kind', 'Ex1', 'Ex2', 'Ex3']) {
      await expect(modal.locator(`[data-field="${field}"]`)).toContainText('不能为空');
    }
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('data-table')).toBeVisible();

    // 参数表单的其它 ItemType：大文本 / 枚举下拉 / 数值
    await expect(modal.locator('[data-field="LongValue"] textarea')).toBeVisible();
    await expect(modal.locator('[data-field="Kind"] button[role="combobox"]')).toBeVisible();
    await expect(modal.locator('[data-field="Ex1"] input[type="number"]')).toBeVisible();
    await expect(modal.locator('[data-field="Ex2"] input[type="number"]')).toBeVisible();
    await expect(modal.locator('[data-field="Ex3"] input[type="number"]')).toBeVisible();
    await modal.getByRole('button', { name: '取消' }).click();
  });

  test('时长控件提交后按秒落库', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-span');
    await page.goto('/Admin/AccessRule');
    await page.getByTestId('add-button').click();
    const modal = page.getByTestId('form-dialog');
    await expect(modal).toBeVisible();

    const span = modal.locator('[data-field="LimitCycle"] input[type="number"]');
    await expect(span).toHaveCount(3);

    await modal.locator('[data-field="Name"] input').fill(name);
    await modal.locator('[data-field="Priority"] input').fill('0');
    await modal.locator('[data-field="BlockCode"] input').fill('0');
    await modal.locator('[data-field="LimitTimes"] input').fill('5');
    // 动作/限流维度：枚举下拉
    await modal.locator('[data-field="ActionKind"] button[role="combobox"]').click();
    await page.getByRole('option', { name: '放行', exact: true }).click();
    await modal.locator('[data-field="LimitDimension"] button[role="combobox"]').click();
    await page.getByRole('option', { name: 'IP' }).click();
    // 时/分/秒
    await span.nth(0).fill('1');
    await span.nth(1).fill('2');
    await span.nth(2).fill('3');
    await page.getByTestId('form-submit').click();
    await expect(page.getByText('保存成功')).toBeVisible();

    try {
      const rows = await apiFind(page, '/api/Admin/AccessRule', name);
      expect(rows).toHaveLength(1);
      expect(rows[0].limitCycle).toBe(3723);
    } finally {
      for (const row of await apiFind(page, '/api/Admin/AccessRule', name)) {
        await apiDelete(page, `/api/Admin/AccessRule/${row.id}`);
      }
    }
  });

  test('服务端校验失败在表单内提示', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await page.getByTestId('add-button').click();
    const modal = page.getByTestId('form-dialog');
    await modal.locator('[data-field="Name"] input').fill('admin');
    await modal.locator('[data-field="Password"] input').fill('admin123');
    await modal.locator('[data-field="Sex"] button[role="combobox"]').click();
    await page.getByRole('option', { name: '男', exact: true }).click();
    await page.getByTestId('form-submit').click();

    // 唯一索引冲突由后端返回，界面用整体错误条展示且弹窗保持打开
    const error = modal.getByTestId('form-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toContainText(/添加失败|UNIQUE/);
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: '取消' }).click();
  });

  test('新增、编辑、详情与删除完整流程', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-crud');
    const updated = `${name}-改`;
    await page.goto('/Admin/Parameter');
    await page.getByTestId('add-button').click();
    let modal = page.getByTestId('form-dialog');
    await modal.locator('[data-field="Name"] input').fill(name);
    // Category 作为唯一类别，供后续新版搜索区按“类别”筛选
    await modal.locator('[data-field="Category"] input').fill(name);
    await modal.locator('[data-field="Kind"] button[role="combobox"]').click();
    await page.getByRole('option', { name: '普通', exact: true }).click();
    for (const field of ['Ex1', 'Ex2', 'Ex3']) await modal.locator(`[data-field="${field}"] input`).fill('0');
    await page.getByTestId('form-submit').click();
    await expect(page.getByText('保存成功')).toBeVisible();

    await search(page, '/Admin/Parameter', name);
    let row = page.getByTestId('data-table').locator('tbody tr').filter({ hasText: name });
    await expect(row).toHaveCount(1);

    // 编辑
    await row.getByTitle('编辑').click();
    modal = page.getByTestId('form-dialog');
    await modal.locator('[data-field="Name"] input').fill(updated);
    await page.getByTestId('form-submit').click();
    await expect(page.getByText('保存成功')).toBeVisible();
    await search(page, '/Admin/Parameter', name);
    row = page.getByTestId('data-table').locator('tbody tr').filter({ hasText: updated });
    await expect(row).toHaveCount(1);

    // 详情
    await row.getByTitle('详情').click();
    const detail = page.getByTestId('form-dialog');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(updated);
    await detail.getByRole('button', { name: '关闭' }).click();
    await expect(detail).toHaveCount(0);

    // 删除
    await row.getByTitle('删除').click();
    const dialog = page.getByRole('dialog').filter({ hasText: '删除' });
    await dialog.getByRole('button', { name: '删除', exact: true }).click();
    await expect(page.getByText('删除成功')).toBeVisible();
    await expect(page.getByTestId('data-table').locator('tbody tr').filter({ hasText: updated })).toHaveCount(0);
    expect(await apiFind(page, PARAM, updated)).toHaveLength(0);
  });
});
