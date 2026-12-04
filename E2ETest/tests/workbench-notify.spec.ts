/**
 * 工作台与通知（《皮肤功能清单》§6.3 E-01/E-02/F-01/F-02）
 */
import { expect, test } from '@playwright/test';
import { login, uniqueName } from './helpers';

test.describe('工作台', () => {
  test('卡片与 KPI 渲染真实数据', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/管理员|admin/i);
    await expect(page.getByText('用户总数')).toBeVisible();
    const widgets = page.locator('[data-widget]');
    expect(await widgets.count()).toBeGreaterThan(1);
    // 个人信息卡片展示当前账号
    await expect(page.locator('[data-widget="Profile"]')).toContainText('管理员');
  });

  test('布局隐藏、保存、刷新保持与恢复', async ({ page }) => {
    await login(page);
    const target = page.locator('[data-widget="Profile"]');
    await expect(target).toBeVisible();

    await page.getByRole('button', { name: '编辑布局' }).click();
    await expect(page.getByText('已隐藏的卡片')).toHaveCount(0);
    await target.getByRole('button', { name: '隐藏' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();

    // 刷新后保持隐藏
    await page.reload();
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.locator('[data-widget="Profile"]')).toHaveCount(0);

    // 恢复并保存
    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByText(/点击恢复/).click();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-widget="Profile"]')).toBeVisible();

    // 重置，恢复站点默认布局
    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
  });
});

test.describe('通知', () => {
  test('铃铛未读数、消息中心列表与已读', async ({ page }) => {
    await login(page);
    const title = uniqueName('e2e6-notify');
    const send = await page.request.post('/api/Admin/NotificationSend/Send', {
      data: {
        ToAdmins: true,
        Title: title,
        Content: 'E2E 通知内容',
        Category: 'System',
        Level: 'Info',
        Channels: ['InApp'],
      },
    });
    expect(send.ok()).toBeTruthy();
    expect((await send.json()).code).toBe(0);

    try {
      let countBefore = 0;
      await expect
        .poll(async () => {
          const res = await page.request.get('/Notify/Count');
          const json = await res.json();
          countBefore = json.data?.count ?? 0;
          return countBefore;
        }, { timeout: 10_000 })
        .toBeGreaterThan(0);

      await page.goto('/home');
      const badge = page.getByTestId('notify-bell');
      await expect(badge).toContainText(String(countBefore));

      // 铃铛浮层展示最新通知
      await badge.click();
      await expect(page.getByText(title).first()).toBeVisible();
      await page.getByText('查看全部').click();
      await expect(page).toHaveURL(/\/notify/);
      await expect(page.getByTestId('notify-center')).toBeVisible();
      // 消息中心在窄屏/宽屏各渲染一份，用 first 避免命中隐藏副本
      await expect(page.getByTestId('notify-center').getByText(title).first()).toBeVisible();

      // 标记单条已读
      const item = page.getByTestId('notify-center').locator('div').filter({ hasText: title }).last();
      await item.getByRole('button', { name: '标为已读' }).click();
      await expect(item).toContainText('已读');
      await expect
        .poll(async () => {
          const res = await page.request.get('/Notify/Count');
          const json = await res.json();
          return json.data?.count ?? 0;
        }, { timeout: 10_000 })
        .toBeLessThan(countBefore);
    } finally {
      const res = await page.request.get('/api/Admin/NotificationRecord', {
        params: { pageIndex: 0, pageSize: 50, q: title },
      });
      const json = await res.json();
      // 记录删除走站内信接口：NotificationRecord 是只读实体，DELETE /api/... 会 404
      for (const row of json.data ?? []) await page.request.post('/Notify/Delete', { data: { Id: row.id } });
    }
  });
});
