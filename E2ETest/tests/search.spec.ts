/**
 * 搜索区控件覆盖（《皮肤功能清单》§6.3）
 *
 * 以 User / Parameter 实体验证：模糊关键字、布尔、枚举单选、数据源多选、
 * 日期区间、地区级联、数值输入与重置。宿主实体没有 lovCode、数值区间（成对 end）与时长区间搜索项，
 * 相关控件无法在此宿主触发，已在用例注释中说明。
 */
import { expect, test, type Page } from '@playwright/test';
import { apiCreate, apiDelete, dataRows, login, searchField, tableRows, uniqueName } from './helpers';

const USER = '/api/Admin/User';
const PARAM = '/api/Admin/Parameter';

async function createUser(page: Page, name: string, extra: Record<string, unknown> = {}) {
  return apiCreate(page, USER, {
    Name: name,
    Password: 'admin123',
    DisplayName: name,
    Sex: 1,
    Enable: true,
    RoleId: 3,
    ...extra,
  });
}

async function gotoUserList(page: Page) {
  await page.goto('/Admin/User');
  await expect(page.getByTestId('data-table')).toBeVisible();
}

test.describe('搜索区控件', () => {
  test('类别文本搜索与重置', async ({ page }) => {
    await login(page);
    // 新元数据不再下发关键字搜索：改用 Parameter 的 Category 文本字段验证输入与重置
    const prefix = uniqueName('e2e6-cat');
    const other = uniqueName('e2e6-cat-other');
    const hit = await apiCreate(page, PARAM, { Name: prefix, Category: prefix, Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0 });
    const miss = await apiCreate(page, PARAM, { Name: other, Category: other, Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0 });
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await expect(page.getByTestId('search-keyword')).toHaveCount(0);
      await searchField(page, '类别').locator('input').fill(prefix);
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: other })).toHaveCount(0);
      await expect(page.getByText(/共 1 条/).first()).toBeVisible();

      await page.getByTestId('search-bar').getByRole('button', { name: '重置' }).click();
      await expect(searchField(page, '类别').locator('input')).toHaveValue('');
      await expect(tableRows(page).filter({ hasText: other })).toHaveCount(1);
    } finally {
      await apiDelete(page, `${PARAM}/${hit.id}`);
      await apiDelete(page, `${PARAM}/${miss.id}`);
    }
  });

  test('布尔单选缩小结果', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-bool');
    const enabled = await createUser(page, `${prefix}-on`, { Enable: true });
    const disabled = await createUser(page, `${prefix}-off`, { Enable: false });
    try {
      await gotoUserList(page);
      const field = searchField(page, '启用');
      await field.getByRole('combobox').click();
      await page.getByRole('option', { name: '否', exact: true }).click();
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      await expect(tableRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(0);

      await field.getByRole('combobox').click();
      await page.getByRole('option', { name: '是', exact: true }).click();
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(0);
    } finally {
      await apiDelete(page, `${USER}/${enabled.id}`);
      await apiDelete(page, `${USER}/${disabled.id}`);
    }
  });

  test('枚举单选按性别过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-sex');
    const male = await createUser(page, `${prefix}-m`, { Sex: 1 });
    const female = await createUser(page, `${prefix}-f`, { Sex: 2 });
    try {
      await gotoUserList(page);
      const field = searchField(page, '性别');
      await field.getByRole('combobox').click();
      await page.getByRole('option', { name: '男', exact: true }).click();
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      const maleRow = tableRows(page).filter({ hasText: `${prefix}-m` });
      await expect(maleRow).toHaveCount(1);
      await expect(maleRow).toContainText('男');
      await expect(tableRows(page).filter({ hasText: `${prefix}-f` })).toHaveCount(0);
    } finally {
      await apiDelete(page, `${USER}/${male.id}`);
      await apiDelete(page, `${USER}/${female.id}`);
    }
  });

  test('数据源多选按角色过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-role');
    const normal = await createUser(page, `${prefix}-n`, { RoleId: 3 });
    const guest = await createUser(page, `${prefix}-g`, { RoleId: 4 });
    try {
      await gotoUserList(page);
      const field = searchField(page, '角色');
      await field.locator('button').first().click();
      await page.locator('[role="menuitem"]').filter({ hasText: '普通用户' }).click();
      await page.keyboard.press('Escape');
      await expect(field.locator('button').first()).toContainText('普通用户');
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      await expect(tableRows(page).filter({ hasText: `${prefix}-n` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-g` })).toHaveCount(0);
    } finally {
      await apiDelete(page, `${USER}/${normal.id}`);
      await apiDelete(page, `${USER}/${guest.id}`);
    }
  });

  test('日期区间按两端边界过滤', async ({ page }) => {
    await login(page);
    // 用户实体的更新时间区间在宿主后端映射到最近登录时间，新用户没有登录记录，
    // 改用统计日期（Date）能同时验证起止两端；测试数据为只读统计行，无需清理。
    await page.goto('/Admin/UserStat');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const field = searchField(page, '统计日期');
    const inputs = field.locator('input');
    expect(await inputs.nth(0).getAttribute('type')).toBe('datetime-local');
    const search = () => page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

    // 宽区间命中既有统计行
    await inputs.nth(0).fill('2020-01-01T00:00');
    await inputs.nth(1).fill('2099-12-31T23:59');
    await search();
    await expect(tableRows(page).first()).toBeVisible();
    await expect(tableRows(page).first()).toContainText(/\d{4}-\d{2}-\d{2}/);

    // 起始时间晚于全部数据 → 空结果，验证 dtStart 已透传
    await inputs.nth(0).fill('2027-01-01T00:00');
    await search();
    await expect(page.getByText('没有匹配的记录')).toBeVisible();
    await expect(dataRows(page)).toHaveCount(0);

    // 恢复宽区间后再收紧结束时间 → 空结果，验证 dtEnd 已透传
    await inputs.nth(0).fill('2020-01-01T00:00');
    await search();
    await expect(tableRows(page).first()).toBeVisible();
    await inputs.nth(1).fill('2005-12-31T23:59');
    await search();
    await expect(page.getByText('没有匹配的记录')).toBeVisible();
    await expect(dataRows(page)).toHaveCount(0);
  });

  test('地区级联按省市区过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-area');
    const beijing = await createUser(page, `${prefix}-bj`, { AreaId: 110101 });
    const shanghai = await createUser(page, `${prefix}-sh`, { AreaId: 310101 });
    try {
      await gotoUserList(page);
      await page.getByRole('button', { name: /更多条件/ }).click();
      const field = searchField(page, '地区');
      await field.locator('select').nth(0).selectOption('110000');
      await field.locator('select').nth(1).selectOption('110100');
      await field.locator('select').nth(2).selectOption('110101');
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      await expect(tableRows(page).filter({ hasText: `${prefix}-bj` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-sh` })).toHaveCount(0);
    } finally {
      await apiDelete(page, `${USER}/${beijing.id}`);
      await apiDelete(page, `${USER}/${shanghai.id}`);
    }
  });

  test('用户远程搜索按用户过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-num');
    const own = await apiCreate(page, '/api/Admin/Parameter', {
      Name: `${prefix}-own`,
      Kind: 0,
      UserId: 1,
      Ex1: 0,
      Ex2: 0,
      Ex3: 0,
    });
    const other = await apiCreate(page, '/api/Admin/Parameter', {
      Name: `${prefix}-other`,
      Kind: 0,
      UserId: 99999,
      Ex1: 0,
      Ex2: 0,
      Ex3: 0,
    });
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      // 新元数据中 UserId 是 itemType=user：远程用户选择器，提交用户编号
      const field = searchField(page, '用户');
      await field.getByTestId('user-search-trigger').click();
      await page.getByTestId('user-search-input').fill('admin');
      await expect(page.getByTestId('user-search-panel').getByRole('button', { name: /管理员|admin/ }).first()).toBeVisible({
        timeout: 10_000,
      });
      await page.getByTestId('user-search-panel').getByRole('button', { name: /管理员|admin/ }).first().click();
      await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();

      await expect(tableRows(page).filter({ hasText: `${prefix}-own` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-other` })).toHaveCount(0);
    } finally {
      await apiDelete(page, `/api/Admin/Parameter/${own.id}`);
      await apiDelete(page, `/api/Admin/Parameter/${other.id}`);
    }
  });
});
