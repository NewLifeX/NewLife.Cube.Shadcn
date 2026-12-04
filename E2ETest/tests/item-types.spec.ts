/**
 * 列表 ItemType 覆盖（《皮肤功能清单》§6.3）
 *
 * 校验文本、布尔、枚举、关联、日期时间、数值（右对齐 + 千分位）、容量、
 * 图片、Markdown 富文本、超链接/虚拟列，以及列宽与横向滚动。
 */
import { expect, test, type Page } from '@playwright/test';
import { apiCreate, apiDelete, login, tableRows, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function search(page: Page, keyword: string, path = '/Admin/User') {
  await page.goto(path);
  await expect(page.getByTestId('data-table')).toBeVisible();
  await page.getByTestId('search-bar').locator('input').first().fill(keyword);
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索' }).click();
}

test.describe('列表 ItemType', () => {
  test('文本/布尔/枚举/关联/日期时间按类型渲染', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-types');
    const user = await apiCreate(page, USER, {
      Name: name,
      Password: 'admin123',
      DisplayName: `${name}-显示`,
      Sex: 2,
      Enable: true,
      RoleId: 3,
    });
    try {
      await search(page, name);
      const row = tableRows(page).filter({ hasText: `${name}-显示` });
      await expect(row).toHaveCount(1);
      // 枚举（性别）显示描述而不是原值 2
      await expect(row).toContainText('女');
      // 关联（角色）显示关联名称
      await expect(row).toContainText('普通用户');
      // 布尔列使用图标表达启用状态
      await expect(row.locator('svg').first()).toBeVisible();
      // 日期时间格式化为 yyyy-MM-dd HH:mm:ss
      await expect(row).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
    } finally {
      await apiDelete(page, `${USER}/${user.id}`);
    }
  });

  test('数值右对齐、千分位与容量单位', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-num');
    const file = `${name}.bin`;
    const row = await apiCreate(page, '/api/Cube/Attachment', {
      FileName: file,
      Title: name,
      Size: 1234567,
      Downloads: 1234,
    });
    try {
      await search(page, name, '/Cube/Attachment');
      const hit = tableRows(page).filter({ hasText: name });
      await expect(hit).toHaveCount(1);
      await expect(hit).toContainText('1.2M');
      await expect(hit).toContainText('1,234');

      const downloads = hit.getByText('1,234');
      await expect(downloads).toBeVisible();
      expect(await downloads.evaluate((el) => getComputedStyle(el.closest('td')!).textAlign)).toBe('right');
      const size = hit.getByText('1.2M');
      expect(await size.evaluate((el) => getComputedStyle(el.closest('td')!).textAlign)).toBe('right');
    } finally {
      await apiDelete(page, `/api/Cube/Attachment/${row.id}`);
    }
  });

  test('时长字段格式化为 d.hh:mm:ss', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-span');
    const rule = await apiCreate(page, '/api/Admin/AccessRule', {
      Name: name,
      Priority: 0,
      ActionKind: 1,
      BlockCode: 0,
      LimitDimension: 1,
      LimitCycle: 3661,
      LimitTimes: 5,
    });
    try {
      await search(page, name, '/Admin/AccessRule');
      const hit = tableRows(page).filter({ hasText: name });
      await expect(hit).toHaveCount(1);
      await expect(hit).toContainText('01:01:01');
    } finally {
      await apiDelete(page, `/api/Admin/AccessRule/${rule.id}`);
    }
  });

  test('图片列渲染缩略图链接', async ({ page }) => {
    await login(page);
    await search(page, 'admin');
    const row = tableRows(page).filter({ hasText: '管理员' }).first();
    await expect(row).toHaveCount(1);
    const img = row.locator('img').first();
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('src', /Avatar/);
  });

  test('Markdown 富文本按 HTML 渲染', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-md');
    const role = await apiCreate(page, '/api/Admin/Role', {
      Name: name,
      Type: 1,
      DataScope: 0,
      Sort: 9,
      Ex1: 0,
      Ex2: 0,
      Ex3: 0,
      Remark: '**加粗内容**',
    });
    try {
      await search(page, name, '/Admin/Role');
      const hit = tableRows(page).filter({ hasText: name });
      await expect(hit).toHaveCount(1);
      await expect(hit.locator('strong').first()).toHaveText('加粗内容');
    } finally {
      await apiDelete(page, `/api/Admin/Role/${role.id}`);
    }
  });

  test('超链接与虚拟列生成可点击地址', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-link');
    const job = await apiCreate(page, '/api/Cube/CronJob', {
      Name: name,
      Cron: '0 0 3 * * ?',
      Enable: false,
    });
    try {
      await search(page, name, '/Cube/CronJob');
      const hit = tableRows(page).filter({ hasText: name });
      await expect(hit).toHaveCount(1);
      // 虚拟列没有行值，使用列名作为链接文字（修复前只有「-」）
      const execute = hit.getByRole('link', { name: '马上执行' });
      await expect(execute).toBeVisible();
      await expect(execute).toHaveAttribute('href', new RegExp(`/Cube/CronJob/ExecuteNow\\?id=${job.id}`));
      await expect(hit.getByRole('link', { name: '作业日志' })).toHaveAttribute('href', /\/Admin\/Log\?category=JobService/);
    } finally {
      await apiDelete(page, `/api/Cube/CronJob/${job.id}`);
    }
  });

  test('列宽与横向滚动', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const headers = page.getByTestId('data-table').locator('thead th');
    // 主键 80px、数值 100px、时间 140px 由共享常量下发
    const idHeader = headers.filter({ hasText: '编号' }).first();
    expect(await idHeader.evaluate((el) => el.style.width)).toBe('80px');
    const loginsHeader = headers.filter({ hasText: '登录次数' }).first();
    expect(await loginsHeader.evaluate((el) => el.style.width)).toBe('100px');
    const loginHeader = headers.filter({ hasText: '最后登录' }).first();
    expect(await loginHeader.evaluate((el) => el.style.width)).toBe('140px');

    // 窄屏下表格撑开容器并横向滚动
    await page.setViewportSize({ width: 720, height: 900 });
    const scroller = page.getByTestId('data-table').locator('..');
    const overflow = await scroller.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
  });
});
