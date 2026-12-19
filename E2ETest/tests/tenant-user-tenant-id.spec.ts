// 隔离 mock 浏览器：不启动后端/数据库，验证租户成员列表始终携带入口 tenantId
import { expect, test, type Page, type Request } from '@playwright/test';
import { openMenu, searchField } from './helpers';

interface ListCall {
  tenantId: string | null;
  q: string | null;
  pageIndex: string | null;
  sort: string | null;
  /** 请求中所有大小写 tenantId 键值，用于确认只发送唯一 canonical tenantId */
  tenantParams: [string, string][];
}

interface MockState {
  calls: ListCall[];
  deletes: string[];
  details: string[];
  exports: string[];
}

interface ListResult {
  json: Record<string, unknown>;
  delayMs?: number;
}

interface MockOptions {
  /** 自定义列表响应；index 从 0 开始，便于模拟首次请求延迟/报错 */
  listResult?: (url: URL, index: number) => ListResult | Promise<ListResult>;
  /** 详情接口延迟，模拟切换租户后旧响应才返回 */
  detailDelayMs?: number;
  /** 单删接口延迟，模拟旧确认请求尚未结束时取消并打开新确认 */
  deleteDelayMs?: number;
}

const tenantUserMeta = {
  entity: { name: 'TenantUser', displayName: '租户成员', primaryKey: 'Id' },
  setting: {
    menuId: 3,
    enableAdd: false,
    enableSelect: true,
    enableFooter: false,
    enableTableDoubleClick: false,
    isReadOnly: false,
  },
  list: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true, visible: true },
    { name: 'UserName', displayName: '用户', typeName: 'String', visible: true },
    { name: 'RoleNames', displayName: '角色', typeName: 'String', visible: true },
  ],
  search: [
    { name: 'q', displayName: '关键字', typeName: 'String', kind: 'keyword' },
    // 真实 TenantUser /meta 会下发 TenantId 搜索项；用于验证与路由 tenantId 冲突时只保留路由值
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
  ],
  addForm: [],
  editForm: [],
  detail: [],
  toolbar: [{ name: 'Sync', displayName: '同步成员', kind: 'request', action: 'Sync', method: 'GET', include: ['q'] }],
};

const menuTree = [
  {
    id: 1,
    name: 'Tenant',
    displayName: '租户管理',
    parentId: 0,
    url: '',
    visible: true,
    children: [
      {
        id: 2,
        name: 'TenantUser',
        displayName: '租户成员',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        children: [],
      },
      {
        id: 3,
        name: 'TenantUser22',
        displayName: '切换到租户22',
        parentId: 1,
        url: '/Admin/TenantUser?tenantId=22',
        visible: true,
        children: [],
      },
      {
        id: 4,
        name: 'TenantUser11',
        displayName: '切换到租户11',
        parentId: 1,
        url: '/Admin/TenantUser?tenantId=11',
        visible: true,
        children: [],
      },
    ],
  },
];

const isTenantUserList = (request: Request) => {
  const url = new URL(request.url());
  return request.method() === 'GET' && url.pathname === '/api/Admin/TenantUser';
};

async function mockTenantUser(page: Page, options: MockOptions = {}): Promise<MockState> {
  const state: MockState = { calls: [], deletes: [], details: [], exports: [] };

  // 静态预览会把 /Admin 当接口代理；这里只把文档请求替换为 SPA 入口，保留原始 URL
  await page.route(/^https?:\/\/[^/]+\/Admin\/TenantUser(?:\?.*)?$/, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch({ url: new URL('/', route.request().url()).toString() });
    return route.fulfill({ response });
  });

  await page.route(
    /^https?:\/\/[^/]+\/(?:api\/)?(?:Cube|Auth|Notify|Sso|Mfa|Ai)\//,
    async (route) => {
      const url = new URL(route.request().url());
      const pathname = url.pathname.startsWith('/api/') ? url.pathname.slice(4) : url.pathname;
      if (pathname === '/Cube/MenuTree') return route.fulfill({ json: { code: 0, data: menuTree } });
      if (pathname === '/Cube/Site') return route.fulfill({ json: { code: 0, data: { name: '租户测试站', features: {} } } });
      if (pathname === '/Auth/Info') {
        return route.fulfill({
          json: {
            code: 0,
            data: { id: 1, name: 'admin', displayName: '管理员', roles: [], isSystemAdmin: true, permission: '' },
          },
        });
      }
      return route.fulfill({ json: { code: 0, data: null } });
    },
  );

  // 新版动态页挂载即探测 /charts；mock 未登记会落到真实后端返回 401 并触发登录跳转
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/TenantUser\/charts(?:\?.*)?$/, (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/TenantUser\/Sync(?:\?.*)?$/, (route) =>
    route.fulfill({ json: { code: 0, data: null } }),
  );

  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/TenantUser\/export(?:\?.*)?$/, (route) => {
    state.exports.push(route.request().url());
    return route.fulfill({
      status: 200,
      headers: { 'content-disposition': 'attachment; filename="members.csv"', 'content-type': 'text/csv' },
      body: 'Id,UserName\n1,成员\n',
    });
  });

  // 详情 / 单删：GET 与 DELETE {type}/{id}
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/TenantUser\/\d+(?:\?.*)?$/, async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    state.details.push(`${method} ${url.pathname}${url.search}`);
    if (method === 'DELETE') {
      state.deletes.push(`${url.pathname}${url.search}`);
      if (options.deleteDelayMs) await new Promise((resolve) => setTimeout(resolve, options.deleteDelayMs));
      return route.fulfill({ json: { code: 0, data: null } });
    }
    if (options.detailDelayMs) await new Promise((resolve) => setTimeout(resolve, options.detailDelayMs));
    return route.fulfill({
      json: { code: 0, data: { Id: Number(url.pathname.split('/').pop()), UserName: '旧租户详情', RoleNames: '管理员' } },
    });
  });

  await page.route(
    /^https?:\/\/[^/]+\/api\/Admin\/TenantUser(?:\/meta)?(?:\?.*)?$/,
    async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/meta')) return route.fulfill({ json: { code: 0, data: tenantUserMeta } });
      if (route.request().method() === 'DELETE') {
        state.deletes.push(`${url.pathname}${url.search}`);
        return route.fulfill({ json: { code: 0, data: null } });
      }

      const tenantId = url.searchParams.get('tenantId');
      const q = url.searchParams.get('q');
      const pageIndex = url.searchParams.get('pageIndex');
      const sort = url.searchParams.get('sort');
      const tenantParams = [...url.searchParams.entries()].filter(([key]) => key.toLowerCase() === 'tenantid');
      const callIndex = state.calls.length;
      state.calls.push({ tenantId, q, pageIndex, sort, tenantParams });

      if (!tenantId) {
        return route.fulfill({ json: { code: 1, message: 'Open tenant members from the tenant page.' } });
      }

      if (options.listResult) {
        const result = await options.listResult(url, callIndex);
        if (result.delayMs) await new Promise((resolve) => setTimeout(resolve, result.delayMs));
        return route.fulfill({ json: result.json });
      }

      const index = Number(pageIndex ?? '1') || 1;
      return route.fulfill({
        json: {
          code: 0,
          data: [{ Id: index * 10, UserName: `租户${tenantId}成员-第${index}页`, RoleNames: '管理员' }],
          page: { pageIndex: index, pageSize: 20, totalCount: 25 },
        },
      });
    },
  );

  return state;
}

/** 注入登录态，并直接以入口 URL 打开页面 */
async function openTenantUsers(page: Page, url: string) {
  await page.addInitScript(() => {
    document.cookie = 'token=mock-token; path=/; SameSite=Lax';
  });
  await page.goto(url);
}

/** 成功列表响应 */
function listOk(userName: string, id = 1) {
  return {
    code: 0,
    data: [{ Id: id, UserName: userName, RoleNames: '管理员' }],
    page: { pageIndex: 1, pageSize: 20, totalCount: 25 },
  };
}

test('从租户列表成员入口打开后，初次请求、筛选、重置、分页与排序均保留 tenantId', async ({ page }) => {
  const state = await mockTenantUser(page);
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');

  await expect(page.getByText('租户11成员-第1页')).toBeVisible();
  expect(state.calls[0]).toMatchObject({ tenantId: '11', q: null, pageIndex: null, sort: null });

  // 筛选：tenantId 与关键字同时下发
  const filtered = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && params.get('q') === 'foo';
  });
  await page.getByTestId('search-keyword').fill('foo');
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  await filtered;
  await expect.poll(() => state.calls.at(-1)).toMatchObject({ tenantId: '11', q: 'foo' });

  // 页面内查询动作：自定义工具栏请求携带 tenantId 与当前筛选
  const action = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/api/Admin/TenantUser/Sync';
  });
  await page.getByRole('button', { name: '同步成员' }).click();
  const actionRequest = await action;
  const actionParams = new URL(actionRequest.url()).searchParams;
  expect(actionParams.get('tenantId')).toBe('11');
  expect(actionParams.get('q')).toBe('foo');

  // 重置：只清空筛选，tenantId 必须保留
  const reset = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && !params.has('q');
  });
  await page.getByTestId('search-bar').getByRole('button', { name: '重置' }).click();
  await reset;
  await expect.poll(() => state.calls.at(-1)).toMatchObject({ tenantId: '11', q: null });

  // 页面内刷新：沿用入口 tenantId 与当前筛选
  const refreshed = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('tenantId') === '11';
  });
  await page.getByTestId('list-page-header').getByRole('button', { name: '刷新' }).click();
  await refreshed;
  await expect.poll(() => state.calls.at(-1)).toMatchObject({ tenantId: '11', q: null });

  // 分页：tenantId 与 pageIndex 同时下发
  const paged = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && params.get('pageIndex') === '2';
  });
  await page.getByRole('button', { name: '下一页' }).click();
  await paged;
  await expect(page.getByText('租户11成员-第2页')).toBeVisible();
  await expect.poll(() => state.calls.at(-1)).toMatchObject({ tenantId: '11', pageIndex: '2' });

  // 排序：tenantId 与 sort 同时下发
  const sorted = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && params.get('sort') === 'UserName';
  });
  await page.getByTestId('data-table').getByRole('button', { name: '用户', exact: true }).click();
  await sorted;
  await expect.poll(() => state.calls.at(-1)).toMatchObject({ tenantId: '11', sort: 'UserName' });

  expect(state.calls.length).toBeGreaterThanOrEqual(4);
  expect(state.calls.every((call) => call.tenantId === '11')).toBeTruthy();
});

test('同路由更换 tenantId 时刷新列表，且不沿用旧租户与旧筛选', async ({ page }) => {
  const state = await mockTenantUser(page);
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await expect(page.getByText('租户11成员-第1页')).toBeVisible();

  // 先制造旧租户的筛选条件
  const filtered = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('q') === 'old-filter';
  });
  await page.getByTestId('search-keyword').fill('old-filter');
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  await filtered;

  // 通过真实 SPA 菜单跳转到同路由的新 tenantId
  const switched = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('tenantId') === '22';
  });
  await openMenu(page, '租户管理', '切换到租户22');
  await switched;

  await expect(page).toHaveURL(/\/Admin\/TenantUser\?tenantId=22$/);
  await expect(page.getByText('租户22成员-第1页')).toBeVisible();
  await expect(page.getByText('租户11成员-第1页')).toHaveCount(0);

  const switchIndex = state.calls.findIndex((call) => call.tenantId === '22');
  expect(switchIndex).toBeGreaterThanOrEqual(0);
  expect(state.calls[switchIndex]).toMatchObject({ tenantId: '22', q: null });
  expect(state.calls.slice(switchIndex).every((call) => call.tenantId === '22')).toBeTruthy();
  expect(state.calls.some((call) => call.tenantId === '11' && call.q === 'old-filter')).toBeTruthy();
});

test('缺少 tenantId 时展示服务端入口错误，不由前端代替授权判断', async ({ page }) => {
  const state = await mockTenantUser(page);
  await openTenantUsers(page, '/Admin/TenantUser');

  await expect(page.getByTestId('list-error')).toBeVisible();
  await expect(page.getByTestId('list-error')).toContainText('Open tenant members from the tenant page.');
  expect(state.calls.length).toBeGreaterThanOrEqual(1);
  expect(state.calls[0]?.tenantId).toBeNull();
});

test('危险确认绑定租户作用域：切换租户后旧确认不得发送删除', async ({ page }) => {
  const state = await mockTenantUser(page);
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=22');
  await expect(page.getByText('租户22成员-第1页')).toBeVisible();

  // 切到租户11后打开单删确认；用浏览器后退模拟弹窗打开期间的作用域切换
  await openMenu(page, '租户管理', '切换到租户11');
  await expect(page.getByText('租户11成员-第1页')).toBeVisible();
  await page.getByTestId('data-table').getByTitle('删除').first().click();
  const singleConfirm = page.getByRole('dialog').filter({ hasText: '确认删除' });
  await expect(singleConfirm).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/Admin\/TenantUser\?tenantId=22$/);
  await expect(page.getByText('租户22成员-第1页')).toBeVisible();
  await expect(singleConfirm).toBeHidden();
  await page.waitForTimeout(400);
  expect(state.deletes).toEqual([]);

  // 批删确认同样绑定作用域：在 22 打开后切回 11，不得发出 DELETE
  await page.getByTestId('data-table').locator('tbody').getByRole('checkbox').first().click();
  await page.getByRole('button', { name: '删除选中' }).click();
  const batchConfirm = page.getByRole('dialog').filter({ hasText: '删除选中' });
  await expect(batchConfirm).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(/\/Admin\/TenantUser\?tenantId=11$/);
  await expect(page.getByText('租户11成员-第1页')).toBeVisible();
  await expect(batchConfirm).toBeHidden();
  await page.waitForTimeout(400);
  expect(state.deletes).toEqual([]);
  await expect(batchConfirm).toHaveCount(0);
});

test('详情延迟响应在切换租户后不得回填表单', async ({ page }) => {
  const state = await mockTenantUser(page, { detailDelayMs: 1000 });
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await expect(page.getByText('租户11成员-第1页')).toBeVisible();

  const detailRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return request.method() === 'GET' && /^\/api\/Admin\/TenantUser\/\d+$/.test(url.pathname);
  });
  await page.getByTestId('data-table').getByTitle('详情').first().click();
  await detailRequest;

  await openMenu(page, '租户管理', '切换到租户22');
  await expect(page.getByText('租户22成员-第1页')).toBeVisible();

  await page.waitForTimeout(1200);
  await expect(page.getByTestId('form-dialog')).toHaveCount(0);
  await expect(page.getByText('旧租户详情')).toHaveCount(0);
  expect(state.details.some((item) => item.startsWith('GET /api/Admin/TenantUser/'))).toBeTruthy();
});

test('同租户快速排序时旧响应不得覆盖最新结果', async ({ page }) => {
  const state = await mockTenantUser(page, {
    listResult: async (url) => {
      const sort = url.searchParams.get('sort');
      const desc = url.searchParams.get('desc');
      if (sort === 'UserName' && desc === 'false') return { json: listOk('旧排序响应', 1), delayMs: 700 };
      if (sort === 'UserName' && desc === 'true') return { json: listOk('最新排序响应', 2) };
      return { json: listOk('初始排序响应', 0) };
    },
  });
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await expect(page.getByText('初始排序响应')).toBeVisible();

  const firstSort = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && params.get('sort') === 'UserName' && params.get('desc') === 'false';
  });
  const sortButton = page.getByTestId('data-table').getByRole('button', { name: '用户', exact: true });
  await sortButton.click();
  await firstSort;

  const secondSort = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('tenantId') === '11' && params.get('sort') === 'UserName' && params.get('desc') === 'true';
  });
  await sortButton.click();
  await secondSort;

  await expect(page.getByText('最新排序响应')).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByText('最新排序响应')).toBeVisible();
  await expect(page.getByText('旧排序响应')).toHaveCount(0);
  expect(state.calls.filter((call) => call.sort === 'UserName').length).toBeGreaterThanOrEqual(2);
});

test('A→B→A 首次请求的旧错误不得串入当前视图', async ({ page }) => {
  let tenant11Calls = 0;
  await mockTenantUser(page, {
    listResult: async (url) => {
      const tenantId = url.searchParams.get('tenantId');
      if (tenantId === '11') {
        tenant11Calls += 1;
        if (tenant11Calls === 1) return { json: { code: 1, message: 'stale tenant 11 error' }, delayMs: 700 };
        return { json: listOk('租户11新请求', 11) };
      }
      return { json: listOk(`租户${tenantId}成员-第1页`, Number(tenantId ?? 0)) };
    },
  });

  const firstA = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('tenantId') === '11';
  });
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await firstA;

  await openMenu(page, '租户管理', '切换到租户22');
  await expect(page.getByText('租户22成员-第1页')).toBeVisible();
  await openMenu(page, '租户管理', '切换到租户11');
  await expect(page.getByText('租户11新请求')).toBeVisible();

  await page.waitForTimeout(900);
  await expect(page.getByTestId('list-error')).toHaveCount(0);
  await expect(page.getByText('租户11新请求')).toBeVisible();
  // 过期请求不得经 API 全局拦截器弹出 toast
  await expect(page.getByRole('status').getByText('stale tenant 11 error')).toHaveCount(0);
});

test('旧确认请求延迟时取消并打开新确认，旧请求结束仍保留新框', async ({ page }) => {
  const state = await mockTenantUser(page, { deleteDelayMs: 800 });
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await expect(page.getByText('租户11成员-第1页')).toBeVisible();

  await page.getByTestId('data-table').getByTitle('删除').first().click();
  const dialog = page.getByRole('dialog').filter({ hasText: '确认删除' });
  await expect(dialog).toBeVisible();

  const deleteRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return request.method() === 'DELETE' && /^\/api\/Admin\/TenantUser\/\d+$/.test(url.pathname);
  });
  await dialog.getByRole('button', { name: '删除' }).click();
  await deleteRequest;

  // 旧请求还在延迟中：取消旧确认并打开新确认
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(dialog).toBeHidden();
  await page.getByTestId('data-table').getByTitle('删除').first().click();
  const nextDialog = page.getByRole('dialog').filter({ hasText: '确认删除' });
  await expect(nextDialog).toBeVisible();

  // 旧请求结束后，新确认必须保持打开且 loading 不被旧回调覆盖
  await page.waitForTimeout(1100);
  await expect(nextDialog).toBeVisible();
  await expect(nextDialog.getByText('处理中...')).toHaveCount(0);
  await expect(nextDialog.getByRole('button', { name: '删除' })).toBeEnabled();
  await expect.poll(() => state.deletes.length).toBe(1);

  await nextDialog.getByRole('button', { name: '取消' }).click();
  await expect(nextDialog).toBeHidden();
});

test('分页统计展示与升序、降序、取消排序回归', async ({ page }) => {
  let sawSort = false;
  await mockTenantUser(page, {
    listResult: async (url, index) => {
      const pageIndex = url.searchParams.get('pageIndex') ?? '1';
      const sort = url.searchParams.get('sort');
      const desc = url.searchParams.get('desc');
      let userName: string;
      if (!sort) {
        if (pageIndex === '2') userName = '分页第二页行';
        else userName = sawSort ? '取消排序行' : '初始统计行';
      } else {
        sawSort = true;
        userName = desc === 'false' ? '升序行' : '降序行';
      }
      return {
        json: {
          code: 0,
          data: [{ Id: index + 1, UserName: userName, RoleNames: '管理员' }],
          page: { pageIndex: Number(pageIndex), pageSize: 20, totalCount: 25 },
          stat: { UserName: '成员统计' },
        },
      };
    },
  });
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=11');
  await expect(page.getByText('初始统计行')).toBeVisible();
  await expect(page.getByText('共 25 条').first()).toBeVisible();
  await expect(page.getByText('成员统计')).toBeVisible();

  const paged = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('pageIndex') === '2';
  });
  await page.getByRole('button', { name: '下一页' }).click();
  await paged;
  await expect(page.getByText('分页第二页行')).toBeVisible();
  await expect(page.getByText('共 25 条').first()).toBeVisible();
  await expect(page.getByText('成员统计')).toBeVisible();

  const sortButton = page.getByTestId('data-table').getByRole('button', { name: '用户', exact: true });
  const asc = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('sort') === 'UserName' && params.get('desc') === 'false';
  });
  await sortButton.click();
  await asc;
  await expect(page.getByText('升序行')).toBeVisible();
  await expect(page.getByText('成员统计')).toBeVisible();

  const desc = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return params.get('sort') === 'UserName' && params.get('desc') === 'true';
  });
  await sortButton.click();
  await desc;
  await expect(page.getByText('降序行')).toBeVisible();

  const cancelSort = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    const params = new URL(request.url()).searchParams;
    return !params.has('sort') && !params.has('desc');
  });
  await sortButton.click();
  await cancelSort;
  await expect(page.getByText('取消排序行')).toBeVisible();
  await expect(page.getByText('共 25 条').first()).toBeVisible();
  await expect(page.getByText('成员统计')).toBeVisible();
});

test('租户作用域：仅租户条件不能删除全部，业务关键字后仍只发唯一路由值', async ({ page }) => {
  const state = await mockTenantUser(page);
  await openTenantUsers(page, '/Admin/TenantUser?tenantId=5');
  await expect(page.getByText('租户5成员-第1页')).toBeVisible();

  // 新共享包隐藏纯数值搜索项；TenantId 搜索框不再渲染，直接搜索仍只发路由 tenantId
  await expect(searchField(page, '租户编号')).toHaveCount(0);
  const filtered = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('tenantId') === '5';
  });
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  await filtered;
  await expect.poll(() => state.calls.at(-1)?.tenantParams).toEqual([['tenantId', '5']]);

  // 只有租户条件时，删除全部入口不得出现，也不得发删除请求
  await page.getByRole('button', { name: '高级' }).click();
  await expect(page.getByRole('menuitem', { name: '删除全部' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(state.deletes).toEqual([]);

  // 导出请求同样只能携带唯一 tenantId=5
  const exportRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/api/Admin/TenantUser/export';
  });
  await page.getByRole('button', { name: '导出' }).click();
  await page.getByRole('menuitem', { name: '导出 CSV' }).click();
  const exported = await exportRequest;
  const exportParams = [...new URL(exported.url()).searchParams.entries()].filter(([key]) => key.toLowerCase() === 'tenantid');
  expect(exportParams).toEqual([['tenantId', '5']]);
  await expect.poll(() => state.exports.length).toBe(1);

  // 增加独立业务筛选后才允许删除全部；请求仍只能带唯一 tenantId=5
  await page.getByTestId('search-keyword').fill('张三');
  const business = page.waitForRequest((request) => {
    if (!isTenantUserList(request)) return false;
    return new URL(request.url()).searchParams.get('q') === '张三';
  });
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  await business;
  await expect.poll(() => state.calls.at(-1)?.tenantParams).toEqual([['tenantId', '5']]);

  await page.getByRole('button', { name: '高级' }).click();
  await page.getByRole('menuitem', { name: '删除全部' }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: '删除全部' });
  await expect(confirm).toBeVisible();

  const deleteRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return request.method() === 'DELETE' && url.pathname === '/api/Admin/TenantUser';
  });
  await confirm.getByRole('button', { name: '删除' }).click();
  const deleted = await deleteRequest;
  const deletedParams = new URL(deleted.url()).searchParams;
  expect([...deletedParams.entries()].filter(([key]) => key.toLowerCase() === 'tenantid')).toEqual([['tenantId', '5']]);
  expect(deletedParams.get('TenantId')).toBeNull();
  expect(deletedParams.get('q')).toBe('张三');
  await expect.poll(() => state.deletes.length).toBe(1);
});

test('普通其他实体页 URL tenantId 不注入列表、导出与删除全部，仅保留业务筛选', async ({ page }) => {
  const exports: string[] = [];
  const deletes: string[] = [];
  await page.route(/^https?:\/\/[^/]+\/Admin\/User(?:\?.*)?$/, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch({ url: new URL('/', route.request().url()).toString() });
    return route.fulfill({ response });
  });
  await page.route(
    /^https?:\/\/[^/]+\/(?:api\/)?(?:Cube|Auth|Notify|Sso|Mfa|Ai)\//,
    async (route) => {
      const url = new URL(route.request().url());
      const pathname = url.pathname.startsWith('/api/') ? url.pathname.slice(4) : url.pathname;
      if (pathname === '/Cube/MenuTree') return route.fulfill({ json: { code: 0, data: [] } });
      if (pathname === '/Cube/Site') return route.fulfill({ json: { code: 0, data: { name: '普通实体测试站', features: {} } } });
      if (pathname === '/Auth/Info') {
        return route.fulfill({
          json: {
            code: 0,
            data: { id: 1, name: 'admin', displayName: '管理员', roles: [], isSystemAdmin: true, permission: '' },
          },
        });
      }
      return route.fulfill({ json: { code: 0, data: null } });
    },
  );
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/User\/meta(?:\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          entity: { name: 'User', displayName: '用户', primaryKey: 'Id' },
          setting: { menuId: 4, enableAdd: false, enableSelect: true, enableFooter: false, isReadOnly: false },
          list: [{ name: 'Name', displayName: '名称', typeName: 'String', visible: true }],
          search: [{ name: 'Name', displayName: '名称', typeName: 'String' }],
          addForm: [],
          editForm: [],
          detail: [],
          toolbar: [],
        },
      },
    }),
  );
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/User\/charts(?:\?.*)?$/, (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/User\/export(?:\?.*)?$/, (route) => {
    exports.push(route.request().url());
    return route.fulfill({
      status: 200,
      headers: { 'content-disposition': 'attachment; filename="users.csv"', 'content-type': 'text/csv' },
      body: 'Id,Name\n1,普通用户\n',
    });
  });
  await page.route(/^https?:\/\/[^/]+\/api\/Admin\/User(?:\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'DELETE') {
      deletes.push(url.toString());
      return route.fulfill({ json: { code: 0, data: null } });
    }
    return route.fulfill({
      json: {
        code: 0,
        data: [{ Id: 1, Name: '普通用户' }],
        page: { pageIndex: Number(url.searchParams.get('pageIndex') ?? '1'), pageSize: 20, totalCount: 1 },
      },
    });
  });

  await page.addInitScript(() => {
    document.cookie = 'token=mock-token; path=/; SameSite=Lax';
  });
  await page.goto('/Admin/User?tenantId=5');
  await expect(page.getByText('普通用户')).toBeVisible();

  await searchField(page, '名称').locator('input').fill('9');
  const filtered = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/api/Admin/User' && url.searchParams.get('Name') === '9';
  });
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  const request = await filtered;
  const params = new URL(request.url()).searchParams;
  expect(params.get('Name')).toBe('9');
  expect(params.get('tenantId')).toBeNull();
  expect(params.has('TenantId')).toBe(false);

  // 导出沿用普通实体原筛选，不额外注入 URL tenantId
  const exportRequest = page.waitForRequest((event) => new URL(event.url()).pathname === '/api/Admin/User/export');
  await page.getByRole('button', { name: '导出' }).click();
  await page.getByRole('menuitem', { name: '导出 CSV' }).click();
  const exported = await exportRequest;
  const exportParams = new URL(exported.url()).searchParams;
  expect(exportParams.get('Name')).toBe('9');
  expect(exportParams.get('tenantId')).toBeNull();
  expect(exportParams.has('TenantId')).toBe(false);
  await expect.poll(() => exports.length).toBe(1);

  // 普通实体 TenantId 是有效业务筛选，允许删除全部
  await page.getByRole('button', { name: '高级' }).click();
  await page.getByRole('menuitem', { name: '删除全部' }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: '删除全部' });
  await expect(confirm).toBeVisible();
  const deleteRequest = page.waitForRequest(
    (event) => event.method() === 'DELETE' && new URL(event.url()).pathname === '/api/Admin/User',
  );
  await confirm.getByRole('button', { name: '删除' }).click();
  const deleted = await deleteRequest;
  const deleteParams = new URL(deleted.url()).searchParams;
  expect(deleteParams.get('Name')).toBe('9');
  expect(deleteParams.get('tenantId')).toBeNull();
  expect(deleteParams.has('TenantId')).toBe(false);
  await expect.poll(() => deletes.length).toBe(1);
});

test('混合大小写成员路径仍执行租户作用域保护', async ({ page }) => {
  const tenantParamsList: [string, string][][] = [];
  await page.route(new RegExp('^https?:\\/\\/[^/]+\\/ADMIN\\/TENANTUSER(?:\\?.*)?$', 'i'), async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch({ url: new URL('/', route.request().url()).toString() });
    return route.fulfill({ response });
  });
  await page.route(
    /^https?:\/\/[^/]+\/(?:api\/)?(?:Cube|Auth|Notify|Sso|Mfa|Ai)\//,
    async (route) => {
      const url = new URL(route.request().url());
      const pathname = url.pathname.startsWith('/api/') ? url.pathname.slice(4) : url.pathname;
      if (pathname.toLowerCase() === '/cube/menutree') return route.fulfill({ json: { code: 0, data: [] } });
      if (pathname.toLowerCase() === '/cube/site') return route.fulfill({ json: { code: 0, data: { name: '大小写测试站', features: {} } } });
      if (pathname.toLowerCase() === '/auth/info') {
        return route.fulfill({
          json: {
            code: 0,
            data: { id: 1, name: 'admin', displayName: '管理员', roles: [], isSystemAdmin: true, permission: '' },
          },
        });
      }
      return route.fulfill({ json: { code: 0, data: null } });
    },
  );
  await page.route(new RegExp('^https?:\\/\\/[^/]+\\/api\\/admin\\/tenantuser\\/meta(?:\\?.*)?$', 'i'), (route) =>
    route.fulfill({ json: { code: 0, data: tenantUserMeta } }),
  );
  await page.route(new RegExp('^https?:\\/\\/[^/]+\\/api\\/admin\\/tenantuser\\/charts(?:\\?.*)?$', 'i'), (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.route(new RegExp('^https?:\\/\\/[^/]+\\/api\\/admin\\/tenantuser(?:\\?.*)?$', 'i'), (route) => {
    const url = new URL(route.request().url());
    tenantParamsList.push([...url.searchParams.entries()].filter(([key]) => key.toLowerCase() === 'tenantid'));
    return route.fulfill({ json: listOk('混合大小写成员行', 5) });
  });

  await page.addInitScript(() => {
    document.cookie = 'token=mock-token; path=/; SameSite=Lax';
  });
  await page.goto('/ADMIN/TENANTUSER?tenantId=5');
  await expect(page.getByText('混合大小写成员行')).toBeVisible();

  // 纯数值 TenantId 搜索项在新共享包中不渲染；直接搜索仍只发路由 tenantId
  await expect(searchField(page, '租户编号')).toHaveCount(0);
  const filtered = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.toLowerCase() === '/api/admin/tenantuser' && url.searchParams.get('tenantId') === '5';
  });
  await page.getByTestId('search-bar').getByRole('button', { name: '搜索', exact: true }).click();
  await filtered;
  await expect.poll(() => tenantParamsList.at(-1)).toEqual([['tenantId', '5']]);

  // 仅 TenantId 搜索项时仍不允许删除全部
  await page.getByRole('button', { name: '高级' }).click();
  await expect(page.getByRole('menuitem', { name: '删除全部' })).toHaveCount(0);
});
