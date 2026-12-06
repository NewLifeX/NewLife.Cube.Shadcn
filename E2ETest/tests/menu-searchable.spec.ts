// 隔离 mock 浏览器：拦截 API，不依赖后端/数据库，验证 Ctrl+K 排除显式 Searchable=false 的菜单
import { expect, test } from '@playwright/test';

const menuTree = [
  {
    id: 1,
    name: 'Tenant',
    displayName: '租户管理',
    parentId: 0,
    url: '',
    visible: true,
    searchable: true,
    children: [
      {
        id: 2,
        name: 'TenantList',
        displayName: '租户列表',
        parentId: 1,
        url: '/Admin/Tenant',
        visible: false,
        searchable: true,
        pinYin: 'zuhuliebiao',
        initials: 'zhlb',
        children: [],
      },
      {
        id: 3,
        name: 'TenantUser',
        displayName: '租户成员',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        pinYin: 'zuhuchengyuan',
        initials: 'zhcy',
        children: [],
      },
    ],
  },
];

test('Ctrl+K 菜单搜索排除 searchable=false 的租户成员菜单', async ({ page }) => {
  await page.addInitScript(() => {
    document.cookie = 'token=mock-token; path=/; SameSite=Lax';
  });

  await page.route(
    /^https?:\/\/[^/]+\/(?:api|Cube|Auth|Notify|Sso|Mfa|Ai)\//,
    async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const path = pathname.startsWith('/api/') ? pathname.slice(4) : pathname;
      if (path === '/Cube/MenuTree') return route.fulfill({ json: { code: 0, data: menuTree } });
      if (path === '/Cube/Site') return route.fulfill({ json: { code: 0, data: { features: { menuSearch: true } } } });
      if (path === '/Auth/Info') {
        return route.fulfill({ json: { code: 0, data: { name: 'admin', displayName: '管理员', roles: [] } } });
      }
      return route.fulfill({ json: { code: 0, data: null } });
    },
  );

  await page.goto('/403');
  await page.keyboard.press('Control+k');

  const input = page.getByTestId('menu-search-input');
  await expect(input).toBeVisible();

  // 未标记 searchable 的隐藏菜单沿用原行为：仍可被搜索
  await input.fill('租户');
  const results = page.getByTestId('menu-search-results');
  await expect(results.getByRole('button', { name: /租户列表/ })).toBeVisible();
  await expect(results.getByRole('button', { name: /租户成员/ })).toHaveCount(0);

  // 显式 searchable=false 的菜单即使按名称/地址搜索也不出现
  await input.fill('TenantUser');
  await expect(results.getByText('没有匹配的菜单')).toBeVisible();
});
