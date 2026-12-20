/**
 * 导出多格式 + 导入（《皮肤功能清单》§6.3）
 *
 * 导出：Excel / Csv / Json / Xml / Zip 各一次真实下载，并断言导出地址携带当前查询条件；
 * 导入：Csv 真实落库；非法文件给出明确错误。
 */
import { expect, test } from '@playwright/test';
import { apiDelete, apiFind, login, openAdvancedMenu, searchField, uniqueName } from './helpers';

const USER = '/api/Admin/User';

const formats = [
  { label: '导出 Excel', key: 'Excel', ext: /\.xlsx$/i },
  { label: '导出 CSV', key: 'Csv', ext: /\.csv$/i },
  { label: '导出 JSON', key: 'Json', ext: /\.json$/i },
  { label: '导出 XML', key: 'Xml', ext: /\.xml$/i },
  { label: '导出 Zip', key: 'Zip', ext: /\.zip$/i },
];

test.describe('导出与导入', () => {
  for (const item of formats) {
    test(`${item.label} 真实下载并透传查询条件`, async ({ page }) => {
      await login(page);
      await page.goto('/Admin/User');
      await expect(page.getByTestId('data-table')).toBeVisible();
      // 新元数据不再下发关键字搜索：用“启用=否”作为业务筛选条件，核对导出地址透传
      const field = searchField(page, '启用');
      await field.getByRole('combobox').click();
      await page.getByRole('option', { name: '否', exact: true }).click();
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
      await expect(page.getByTestId('data-table')).toBeVisible();

      await openAdvancedMenu(page);
      const reqPromise = page.waitForRequest((req) => req.url().includes('/export'), { timeout: 20_000 });
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByRole('menuitem', { name: item.label }).click();
      const [request, download] = await Promise.all([reqPromise, downloadPromise]);

      expect(download.suggestedFilename()).toMatch(item.ext);
      const url = new URL(request.url());
      expect(url.pathname).toBe('/api/Admin/User/export');
      expect(url.searchParams.get('format')).toBe(item.key);
      expect(url.searchParams.get('q')).toBeNull();
      expect(
        [...url.searchParams.entries()].find(([key]) => key.toLowerCase() === 'enable')?.[1]?.toLowerCase(),
      ).toBe('false');
      // 协议相对地址会被解析成主机名 admin，必须是同源单斜杠
      expect(url.host).toBe(new URL(page.url()).host);
    });
  }

  test('导入 Csv 真实落库', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-csv');
    const id = 9_700_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password,Sex\n${id},${name},Csv导入,admin123,1\n`;
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await openAdvancedMenu(page);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'users.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });

    const dialog = page.getByTestId('import-result');
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog).toContainText('导入');
    await dialog.getByRole('button', { name: '关闭' }).click();

    try {
      const rows = await apiFind(page, USER, name);
      expect(rows).toHaveLength(1);
      expect(rows[0].displayName).toBe('Csv导入');
    } finally {
      for (const row of await apiFind(page, USER, name)) await apiDelete(page, `${USER}/${row.id}`);
    }
  });

  test('非法 Excel 文件给出明确错误且不落库', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await openAdvancedMenu(page);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'broken.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from('this is not a real workbook', 'utf-8'),
    });

    const dialog = page.getByTestId('import-result');
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    // 失败分支不展示汇总数字，而是红色错误信息
    await expect(dialog.locator('.text-destructive').first()).toBeVisible();
    await expect(dialog).not.toContainText('成功');
    await dialog.getByRole('button', { name: '关闭' }).click();
  });
});
