/**
 * SPA-12 我的租户页面隔离验证（Playwright + 全量接口 mock）。
 *
 * 不启动真实 .NET 后端、不访问数据库或外网：除 SPA 静态资源外，所有请求都由 context.route 截获，
 * 且 URL origin 与基址不同的请求一律 abort 并记录（afterEach 断言为空）。
 * mock 使用真实 HttpOnly 租户 Cookie，用 request.allHeaders() 读取 Cookie，
 * 并按后端优先级 X-Tenant 头 > X-Tenant-Id 头 > Cookie 解析当前租户；
 * /Auth/Info 的 tenants 按 TenantMembershipHelper.GetSwitchable 过滤。
 */
import { expect, test, type Page, type Request, type Route } from '@playwright/test';

interface SwitchCall {
  url: string;
  method: string;
  postData: string | null;
  headers: Record<string, string>;
}

interface ResolvedRequest {
  path: string;
  tenantId: number;
  headerTenant: string;
  headerTenantId: string;
  cookieTenant: string;
}

type FailMode =
  | 'business' | '400' | '403' | '500' | 'network' | '401' | 'business401' | 'business4001'
  | 'noContent' | 'html' | 'emptyBody' | 'dataFalse' | 'noData' | 'noItems' | 'itemsNotArray' | 'noEnableTenant'
  | 'noCurrentTenantId' | 'noIsSystemAdmin' | 'string401';

interface MockState {
  isSystemAdmin?: boolean;
  enableTenant?: boolean;
  /** /Auth/Info.tenants 返回空数组（管理员进入本人非成员租户的真实形态） */
  infoTenantsEmpty?: boolean;
  /** /Auth/Info.tenants 只含当前租户一项 */
  infoTenantsOnlyCurrent?: boolean;
  switchFail?: FailMode;
  loadFail?: FailMode;
  profileForbidden?: boolean;
  /** 挂起 SwitchTenant 响应，由用例通过 pendingSwitch 受控放行 */
  holdSwitch?: boolean;
  /** 挂起个人资料接口响应，由用例通过 pendingProfile 受控放行 */
  holdProfile?: boolean;
  switchCalls: SwitchCall[];
  pendingSwitch: Array<() => void>;
  pendingProfile: Array<() => void>;
  profileCalls: number;
  tenantsCalls: number;
  resolved: ResolvedRequest[];
  /** 被 origin 检查拦下的请求（必须保持为空） */
  blocked: string[];
}

const TENANT_COOKIE = 'TenantId-MockCube';
const tenantNames = [
  '租户一', '租户二', '租户三', '租户四', '租户五', '租户六', '租户七',
  '租户八', '租户九', '租户十', '租户十一', '租户十二', '租户十三',
];

/** 13 条成员关系，超过常见默认分页 10 条；第 3 条成员停用但租户启用，第 4 条租户停用 */
const tenantItems = tenantNames.map((name, index) => {
  const tenantId = index + 1;
  return {
    tenantId,
    code: `t${tenantId}`,
    name,
    enable: tenantId !== 3,
    tenantEnable: tenantId !== 4,
    roleNames: tenantId === 3 || tenantId === 4 ? '访客' : '管理员',
    joinTime: `2026-01-${String(tenantId).padStart(2, '0')}T08:30:00`,
  };
});

function json(route: Route, body: unknown, status = 200, headers: Record<string, string> = {}) {
  return route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
}

function cookieValue(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return '';
}

function tenantNameById(tenantId: number): string {
  if (tenantId === 0) return '';
  if (tenantId === 99) return '非成员租户';
  return tenantNames[tenantId - 1] || `#${tenantId}`;
}

function tenantCodeById(tenantId: number): string {
  if (tenantId === 0) return '';
  return tenantId === 99 ? 'ext' : `t${tenantId}`;
}

/** 与 TenantMembershipHelper 一致：租户启用且（系统管理员或成员启用）才可切换 */
function canSwitch(item: (typeof tenantItems)[number], state: MockState): boolean {
  return item.tenantEnable !== false && (state.isSystemAdmin !== false || item.enable !== false);
}

/** 模拟后端租户解析：X-Tenant > X-Tenant-Id > Cookie；必须用 allHeaders 才能读到 Cookie */
async function resolveTenant(request: Request): Promise<Omit<ResolvedRequest, 'path'>> {
  const headers = await request.allHeaders();
  const headerTenant = (headers['x-tenant'] || '').trim();
  const headerTenantId = (headers['x-tenant-id'] || '').trim();
  const cookieTenant = cookieValue(headers['cookie'], TENANT_COOKIE);
  if (headerTenant) {
    const hit = tenantItems.find((item) => item.code.toLowerCase() === headerTenant.toLowerCase());
    return { tenantId: hit ? hit.tenantId : -1, headerTenant, headerTenantId, cookieTenant };
  }
  if (headerTenantId) return { tenantId: Number(headerTenantId), headerTenant, headerTenantId, cookieTenant };
  return { tenantId: cookieTenant ? Number(cookieTenant) : 0, headerTenant, headerTenantId, cookieTenant };
}

/** 模拟失败：HTTP 状态 / 业务码 / 网络中断 / 不符合约定的 200、204 响应 */
async function fail(route: Route, mode: FailMode) {
  switch (mode) {
    case 'network': return route.abort('failed');
    case '400': return json(route, { code: 400, message: '租户已停用，无法切换' }, 400);
    case '403': return json(route, { code: 403, message: '无权切换到该租户' }, 403);
    case '500': return json(route, { code: 500, message: '服务器繁忙，请稍后再试' }, 500);
    case '401': return json(route, { code: 401, message: '登录已过期' }, 401);
    case 'business401': return json(route, { code: 401, message: '登录已过期' });
    case 'business4001': return json(route, { code: 4001, message: '登录已过期' });
    case 'noContent': return route.fulfill({ status: 204 });
    case 'html': return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Please sign in</body></html>' });
    case 'emptyBody': return route.fulfill({ status: 200, contentType: 'application/json', body: '' });
    case 'dataFalse': return json(route, { code: 0, data: false, message: '' });
    case 'noData': return json(route, { code: 0 });
    case 'noItems': return json(route, { code: 0, data: { enableTenant: true, currentTenantId: 1, isSystemAdmin: true } });
    case 'itemsNotArray': return json(route, { code: 0, data: { enableTenant: true, currentTenantId: 1, isSystemAdmin: true, items: {} } });
    case 'noEnableTenant': return json(route, { code: 0, data: { currentTenantId: 1, isSystemAdmin: true, items: [] } });
    case 'noCurrentTenantId': return json(route, { code: 0, data: { enableTenant: true, isSystemAdmin: true, items: [] } });
    case 'noIsSystemAdmin': return json(route, { code: 0, data: { enableTenant: true, currentTenantId: 1, items: [] } });
    // 字符串形式的业务码不是约定形态：不走全局未授权跳转，必须在页内显示错误
    case 'string401': return json(route, { code: '401', message: '登录已过期（字符串码）' });
    default: return json(route, { code: 500, message: '无法切换到该租户' });
  }
}

/** 不符合约定的响应形态：切换按失败、列表按加载失败，页面只能回退通用文案 */
const badSwitchShapes = ['noContent', 'html', 'emptyBody', 'dataFalse', 'noData'] as const;
const badLoadShapes = [
  'noContent', 'html', 'emptyBody', 'noData', 'noItems', 'itemsNotArray', 'noEnableTenant', 'noCurrentTenantId', 'noIsSystemAdmin',
] as const;

/** 各失败模式下页面应展示的后端真实消息；网络错误无响应体，回退页面文案 */
const failMessages: Record<'business' | '400' | '403' | '500' | 'network', string> = {
  business: '无法切换到该租户',
  '400': '租户已停用，无法切换',
  '403': '无权切换到该租户',
  '500': '服务器繁忙，请稍后再试',
  network: '',
};

async function installMocks(page: Page, state: MockState, baseURL: string) {
  const origin = new URL(baseURL).origin;
  // context.route：覆盖该上下文内所有页面的请求；只放行与基址 origin 完全相同的请求，其余 abort 并记录
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.origin !== origin) {
      state.blocked.push(request.url());
      return route.abort('blockedbyclient');
    }

    const path = url.pathname;
    const apiLike = /^\/(api|Auth|Cube|Notify|Sso|Mfa|Ai|Admin|OAuth)(\/|$)/i.test(path);
    if (!apiLike) return route.continue();

    const resolved = await resolveTenant(request);
    const tenantId = resolved.tenantId;
    if (/^\/Auth\/(Info|Tenants)$/i.test(path)) state.resolved.push({ path, ...resolved });

    if (/^\/Auth\/Info$/i.test(path)) {
      return json(route, {
        code: 0,
        data: {
          id: 1,
          name: 'alice',
          displayName: 'Alice',
          enableTenant: state.enableTenant !== false,
          tenantId,
          tenantName: tenantNameById(tenantId),
          tenantCode: tenantCodeById(tenantId),
          isSystemAdmin: state.isSystemAdmin !== false,
          tenants: state.enableTenant === false || state.infoTenantsEmpty
            ? []
            : tenantItems
              .filter((item) => canSwitch(item, state) && (!state.infoTenantsOnlyCurrent || item.tenantId === tenantId))
              .map((item) => ({ id: item.tenantId, code: item.code, name: item.name })),
        },
      });
    }

    if (/^\/Auth\/Tenants$/i.test(path)) {
      state.tenantsCalls += 1;
      if (state.loadFail) return fail(route, state.loadFail);
      if (state.enableTenant === false) {
        return json(route, { code: 0, data: { enableTenant: false, currentTenantId: 0, isSystemAdmin: false, items: [] } });
      }
      return json(route, {
        code: 0,
        data: {
          enableTenant: true,
          currentTenantId: tenantId,
          tenantMode: tenantId === 0 ? 1 : 2,
          isSystemAdmin: state.isSystemAdmin !== false,
          items: tenantItems.map((item) => ({ ...item, isCurrent: item.tenantId === tenantId, canSwitch: canSwitch(item, state) })),
        },
      });
    }

    if (/^\/Auth\/SwitchTenant$/i.test(path)) {
      state.switchCalls.push({ url: request.url(), method: request.method(), postData: request.postData(), headers: await request.allHeaders() });
      if (state.holdSwitch) await new Promise<void>((release) => state.pendingSwitch.push(release));
      if (state.switchFail) return fail(route, state.switchFail);
      const target = Number(url.searchParams.get('tenantId'));
      return json(route, { code: 0, data: true, message: 'ok' }, 200, {
        'set-cookie': `${TENANT_COOKIE}=${target}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    if (/^\/api\/Admin\/User\/Info$/i.test(path) && request.method() === 'GET' && (state.profileForbidden || state.holdProfile)) {
      state.profileCalls += 1;
      if (state.holdProfile) await new Promise<void>((release) => state.pendingProfile.push(release));
      return json(route, { code: 403, message: 'forbidden' }, 403);
    }
    if (/^\/Cube\/MenuTree$/i.test(path)) return json(route, { code: 0, data: [] });
    if (/^\/Cube\/Site$/i.test(path)) return json(route, { code: 0, data: { name: '租户切换 Mock', logo: '', enableTenant: true } });

    return json(route, { code: 0, data: null });
  });
}

interface PrepareOptions {
  initialTenantId?: number;
  language?: 'zh-CN' | 'en-US';
}

async function prepare(page: Page, baseURL: string, state: MockState, options: PrepareOptions = {}) {
  const host = new URL(baseURL).hostname;
  await page.context().addCookies([
    { name: TENANT_COOKIE, value: String(options.initialTenantId ?? 1), domain: host, path: '/', httpOnly: true, sameSite: 'Lax' },
    { name: 'token', value: 'mock-token', domain: host, path: '/', httpOnly: false, sameSite: 'Lax' },
  ]);
  const language = options.language ?? 'zh-CN';
  await page.addInitScript((lang) => localStorage.setItem('cube-language', lang), language);
  // 记录未捕获异常与未处理的 Promise 拒绝（Playwright 都以 pageerror 上报）
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  await installMocks(page, state, baseURL);
  blockedByPage.set(page, state);
}

const pageErrors = new WeakMap<Page, string[]>();
const blockedByPage = new WeakMap<Page, MockState>();

/** 断言没有任何请求越过基址 origin（被 context.route 拦下即视为失败） */
function expectNoBlockedRequests(page: Page) {
  expect(blockedByPage.get(page)?.blocked ?? [], '不应有请求指向基址 origin 之外').toEqual([]);
}

/** 断言页面没有任何未捕获异常 / 未处理的 Promise 拒绝 */
function expectNoPageErrors(page: Page) {
  expect(pageErrors.get(page) ?? [], '页面不应有未捕获异常或未处理的 Promise 拒绝').toEqual([]);
}

function newState(patch: Partial<MockState> = {}): MockState {
  return { switchCalls: [], pendingSwitch: [], pendingProfile: [], profileCalls: 0, tenantsCalls: 0, resolved: [], blocked: [], ...patch };
}

function expectSwitchRequest(call: SwitchCall | undefined, tenantId: number) {
  expect(call).toBeTruthy();
  const url = new URL(call!.url);
  expect(call!.method).toBe('POST');
  expect(url.pathname).toBe('/Auth/SwitchTenant');
  expect(url.searchParams.get('tenantId')).toBe(String(tenantId));
  expect([...url.searchParams.keys()]).toEqual(['tenantId']);
  expect(call!.postData ?? '').toBe('');
  // 本皮肤不会注入租户头；这里断言请求中根本不含 X-Tenant / X-Tenant-Id（空串也算存在，不放行）。
  // “旧头被清掉”由单测用真实请求层 + 附加头模拟旧会话来覆盖（tenants.spec.ts 旧租户头）。
  expect(Object.keys(call!.headers)).not.toContain('x-tenant');
  expect(Object.keys(call!.headers)).not.toContain('x-tenant-id');
}

async function tenantCookie(page: Page) {
  return (await page.context().cookies()).find((item) => item.name === TENANT_COOKIE);
}

async function openTenants(page: Page) {
  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-page')).toBeVisible({ timeout: 15_000 });
}

/**
 * 等待渲染稳定：两帧之后再做瞬时断言。
 * 全局拦截器的提示在错误传到页面之前就已写入，两帧足以让重复提示显现；比固定延时可靠且更快。
 */
async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/**
 * 瞬时断言文本只出现一次。
 * 不能用 toHaveCount(1)：它会重试，等 toast 消失后会让重复提示误通过。
 */
async function expectShownOnce(page: Page, text: string) {
  expect(await page.getByText(text).count(), `“${text}”应只出现一次`).toBe(1);
}

/** 瞬时断言文本未出现（同样不能用会重试的 toHaveCount(0)） */
async function expectNotShown(page: Page, text: string | RegExp) {
  expect(await page.getByText(text).count(), `“${String(text)}”不应出现`).toBe(0);
}

test.describe('SPA-12 我的租户', () => {
  // 所有用例统一检查：不得有未捕获异常（含 busy 拒绝等场景漏接的 Promise 拒绝）
  test.afterEach(({ page }) => {
    expectNoPageErrors(page);
    expectNoBlockedRequests(page);
  });

  test('展示全部 13 条成员关系，超过 10 条仍可见可切换；状态、角色、加入时间与停用原因齐全', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state);
    await openTenants(page);

    await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
    // 生产构建只拉取一次（开发模式 StrictMode 会让 effect 触发两次）
    expect(state.tenantsCalls).toBe(1);
    await expect(page.getByTestId('tenant-row-13')).toContainText('租户十三');
    await expect(page.getByTestId('tenant-switch-13')).toBeVisible();

    // 当前租户：无切换按钮，带当前标记
    await expect(page.getByTestId('tenant-current-name')).toContainText('租户一');
    await expect(page.getByTestId('tenant-current-badge-1')).toBeVisible();
    await expect(page.getByTestId('tenant-switch-1')).toHaveCount(0);

    // 系统管理员：成员关系停用但租户启用，后端 canSwitch=true，可切换并显示停用原因
    await expect(page.getByTestId('tenant-switch-3')).toBeVisible();
    await expect(page.getByTestId('tenant-reason-3')).toHaveText('成员关系已停用');
    // 租户停用：不可切换
    await expect(page.getByTestId('tenant-switch-4')).toHaveCount(0);
    await expect(page.getByTestId('tenant-row-4')).toContainText('不可切换');
    await expect(page.getByTestId('tenant-reason-4')).toHaveText('租户已停用');
    await expect(page.getByTestId('tenant-reason-2')).toHaveText('-');

    // 角色与加入时间
    await expect(page.getByTestId('tenant-row-3')).toContainText('访客');
    await expect(page.getByTestId('tenant-row-2')).toContainText('2026-01-02 08:30:00');
  });

  test('非系统管理员：成员关系停用不可切换，且无“返回管理后台”', async ({ page, baseURL }) => {
    const state = newState({ isSystemAdmin: false });
    await prepare(page, baseURL!, state);
    await openTenants(page);

    await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
    await expect(page.getByTestId('tenant-switch-3')).toHaveCount(0);
    await expect(page.getByTestId('tenant-row-3')).toContainText('不可切换');
    await expect(page.getByTestId('tenant-switch-2')).toBeVisible();
    await expect(page.getByTestId('tenant-return-admin')).toHaveCount(0);
  });

  test('切换到非零租户：POST 查询参数、空请求体、旧头已清空；刷新后由 HttpOnly Cookie 决定新租户', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await openTenants(page);
    const before = state.tenantsCalls;

    await page.getByTestId('tenant-switch-2').click();

    await expect.poll(() => state.switchCalls.length).toBe(1);
    expectSwitchRequest(state.switchCalls[0], 2);

    // 整页刷新后重新拉取，当前租户变为租户二
    await expect.poll(() => state.tenantsCalls).toBeGreaterThan(before);
    await expect(page.getByTestId('tenant-current-name')).toContainText('租户二');
    await expect(page.getByTestId('tenant-switch-1')).toBeVisible();
    await expect(page.getByTestId('tenant-switch-2')).toHaveCount(0);

    const cookie = await tenantCookie(page);
    expect(cookie?.value).toBe('2');
    expect(cookie?.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain('TenantId-MockCube');

    // 刷新后的请求读取到新 Cookie，且没有任何旧租户头
    const info = state.resolved.filter((item) => item.path === '/Auth/Info').at(-1)!;
    expect(info.cookieTenant).toBe('2');
    expect(info.headerTenant).toBe('');
    expect(info.headerTenantId).toBe('');
    expect(info.tenantId).toBe(2);
  });

  test('tenantId=0：系统管理员“返回管理后台”原样下发 0，刷新后进入管理后台', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 2 });
    await openTenants(page);
    const before = state.tenantsCalls;

    await page.getByTestId('tenant-return-admin').click();

    await expect.poll(() => state.switchCalls.length).toBe(1);
    expectSwitchRequest(state.switchCalls[0], 0);

    await expect.poll(() => state.tenantsCalls).toBeGreaterThan(before);
    await expect(page.getByTestId('tenant-current-name')).toContainText('当前处于系统管理后台');
    await expect(page.getByTestId('tenant-return-admin')).toHaveCount(0);
    expect((await tenantCookie(page))?.value).toBe('0');
    expect(state.resolved.filter((item) => item.path === '/Auth/Info').at(-1)!.tenantId).toBe(0);
  });

  test('管理后台状态下没有“返回管理后台”，仍可切换到租户', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 0 });
    await openTenants(page);

    await expect(page.getByTestId('tenant-current-name')).toContainText('当前处于系统管理后台');
    await expect(page.getByTestId('tenant-return-admin')).toHaveCount(0);
    await expect(page.locator('[data-testid^="tenant-current-badge-"]')).toHaveCount(0);
    await expect(page.getByTestId('tenant-switch-1')).toBeVisible();
  });

  test('系统管理员进入非成员租户：当前租户名取 /Auth/Info 的 tenantName', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 99 });
    await openTenants(page);

    await expect(page.getByTestId('tenant-current-name')).toContainText('非成员租户');
    await expect(page.getByTestId('tenant-current-name')).toContainText('ext');
    await expect(page.locator('[data-testid^="tenant-current-badge-"]')).toHaveCount(0);
    await expect(page.getByTestId('tenant-return-admin')).toBeVisible();
    // 全部成员关系仍可切换
    await expect(page.getByTestId('tenant-switch-1')).toBeVisible();
  });

  for (const mode of ['business', '400', '403', '500', 'network'] as const) {
    test(`切换失败（${mode}）：页面内只提示一次，展示后端真实 message，不重复弹全局提示`, async ({ page, baseURL }) => {
      const state = newState({ switchFail: mode });
      await prepare(page, baseURL!, state);
      await openTenants(page);

      await page.getByTestId('tenant-switch-2').click();

      const alert = page.getByTestId('tenant-switch-error');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText('切换租户失败');
      if (failMessages[mode]) await expect(alert).toContainText(failMessages[mode]);
      // 先让渲染稳定再瞬时计数（toHaveCount 会重试，toast 消失后会误通过）
      await settle(page);
      if (failMessages[mode]) await expectShownOnce(page, failMessages[mode]);
      // 全局拦截器的 403/5xx/网络提示不应出现；网络错误时全局拦截器会弹原始 “Network Error”，与页内提示合计必须只有页内一条
      await expectNotShown(page, '没有权限执行该操作');
      await expectNotShown(page, /^500 /);
      await expectNotShown(page, '网络异常');
      await expectNotShown(page, /Network Error/i);
      await expectShownOnce(page, '切换租户失败');
      expect(state.switchCalls).toHaveLength(1);
      // 失败后不刷新、不写 Cookie，可继续操作
      expect((await tenantCookie(page))?.value).toBe('1');
      await expect(page.getByTestId('tenant-switch-2')).toBeEnabled();
    });
  }

  for (const mode of ['400', '403', '500', 'network'] as const) {
    test(`加载失败（${mode}）：页面内展示一次，可重试恢复`, async ({ page, baseURL }) => {
      const state = newState({ loadFail: mode });
      await prepare(page, baseURL!, state);
      await page.goto('/profile/tenants');

      const alert = page.getByTestId('tenant-error');
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(alert).toContainText('加载租户失败');
      const message = mode === 'network' ? '' : failMessages[mode as '400' | '403' | '500'];
      if (message) await expect(alert).toContainText(message);
      await settle(page);
      if (message) await expectShownOnce(page, message);
      await expectShownOnce(page, '加载租户失败');
      await expectNotShown(page, '没有权限执行该操作');
      await expectNotShown(page, '网络异常');
      await expectNotShown(page, /Network Error/i);

      state.loadFail = undefined;
      await alert.getByRole('button', { name: '重试' }).click();
      await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
      await expect(page.getByTestId('tenant-error')).toHaveCount(0);
    });
  }

  for (const mode of badSwitchShapes) {
    test(`切换响应不符合约定（${mode}）：按失败处理，租户页内只提示一次，不刷新、不清缓存、释放锁`, async ({ page, baseURL }) => {
      const state = newState({ switchFail: mode });
      await prepare(page, baseURL!, state);
      await openTenants(page);
      const before = state.tenantsCalls;

      await page.getByTestId('tenant-switch-2').click();

      const alert = page.getByTestId('tenant-switch-error');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText('切换租户失败');
      await settle(page);
      await expectShownOnce(page, '切换租户失败');
      expect(state.switchCalls).toHaveLength(1);
      // 没有刷新（不会重新拉取列表），Cookie 不变，入口恢复可用
      expect(state.tenantsCalls).toBe(before);
      expect((await tenantCookie(page))?.value).toBe('1');
      await expect(page.getByTestId('tenant-switch-2')).toBeEnabled();
      await expect(page.getByTestId('tenant-switch')).toBeEnabled();
    });

    test(`切换响应不符合约定（${mode}）：顶栏只弹一次提示，不刷新、释放锁`, async ({ page, baseURL }) => {
      const state = newState({ switchFail: mode });
      await prepare(page, baseURL!, state);
      await page.goto('/home');
      const select = page.getByTestId('tenant-switch');
      await expect(select).toBeVisible({ timeout: 15_000 });
      const infoCalls = state.resolved.filter((item) => item.path === '/Auth/Info').length;

      await select.selectOption('2');

      await expect(page.getByText('切换租户失败').first()).toBeVisible();
      await settle(page);
      await expectShownOnce(page, '切换租户失败');
      expect(state.switchCalls).toHaveLength(1);
      expect(state.resolved.filter((item) => item.path === '/Auth/Info').length).toBe(infoCalls);
      expect((await tenantCookie(page))?.value).toBe('1');
      await expect(select).toBeEnabled();
      await expect(select).toHaveValue('1');
    });
  }

  for (const mode of badLoadShapes) {
    test(`租户列表响应不符合约定（${mode}）：页面与个人摘要都按加载失败（可重试），不显示空态或“未启用多租户”`, async ({ page, baseURL }) => {
      const state = newState({ loadFail: mode });
      await prepare(page, baseURL!, state);
      await page.goto('/profile/tenants');

      const alert = page.getByTestId('tenant-error');
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(alert).toContainText('加载租户失败');
      await settle(page);
      await expectShownOnce(page, '加载租户失败');
      await expectNotShown(page, '当前系统未启用多租户');
      await expectNotShown(page, '你还没有加入任何租户。');
      await expect(page.getByTestId('tenant-disabled')).toHaveCount(0);
      await expect(page.getByTestId('tenant-empty')).toHaveCount(0);

      // 个人资料页摘要：只在失败卡片内提示，同样不显示空态
      await page.goto('/profile');
      const summaryError = page.getByTestId('tenant-summary-error');
      await expect(summaryError).toBeVisible({ timeout: 15_000 });
      await expect(summaryError).toContainText('加载租户失败');
      await settle(page);
      await expectShownOnce(page, '加载租户失败');
      await expectNotShown(page, '当前系统未启用多租户');
      await expectNotShown(page, '你还没有加入任何租户。');

      // 重试恢复
      state.loadFail = undefined;
      await summaryError.getByRole('button', { name: '重试' }).click();
      await expect(page.getByTestId('tenant-summary-tags').locator('> *')).toHaveCount(13);
    });
  }

  test('业务码为字符串 "401"：不是约定形态，不走全局未授权跳转，在页内显示错误（切换与加载）', async ({ page, baseURL }) => {
    const state = newState({ switchFail: 'string401' });
    await prepare(page, baseURL!, state);
    await openTenants(page);

    await page.getByTestId('tenant-switch-2').click();
    const alert = page.getByTestId('tenant-switch-error');
    await expect(alert).toContainText('登录已过期（字符串码）');
    await settle(page);
    await expectShownOnce(page, '登录已过期（字符串码）');
    expect(new URL(page.url()).pathname).toBe('/profile/tenants');
    expect((await page.context().cookies()).find((item) => item.name === 'token')?.value).toBe('mock-token');

    state.loadFail = 'string401';
    await page.goto('/profile/tenants');
    await expect(page.getByTestId('tenant-error')).toContainText('登录已过期（字符串码）');
    expect(new URL(page.url()).pathname).toBe('/profile/tenants');
  });

  test('普通用户 /Auth/Info.tenants 仅含当前租户：不显示切换器', async ({ page, baseURL }) => {
    const state = newState({ isSystemAdmin: false, infoTenantsOnlyCurrent: true });
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await page.goto('/home');

    await expect(page.getByTestId('user-menu')).toContainText('Alice', { timeout: 15_000 });
    await settle(page);
    await expect(page.getByTestId('tenant-switch')).toHaveCount(0);
  });

  test('管理员在租户内且 /Auth/Info.tenants 仅含当前租户：保留切换器与“返回管理后台”（tenantId=0）', async ({ page, baseURL }) => {
    const state = newState({ infoTenantsOnlyCurrent: true });
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await page.goto('/home');
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeVisible({ timeout: 15_000 });

    await expect(select.locator('option')).toHaveCount(2);
    await expect(select.locator('option[value="0"]')).toHaveText('管理后台');
    await select.selectOption('0');
    await expect.poll(() => state.switchCalls.length).toBe(1);
    expectSwitchRequest(state.switchCalls[0], 0);
    await expect.poll(async () => (await tenantCookie(page))?.value).toBe('0');
  });

  test('请求 origin 检查：越过基址 origin 的请求被 abort 并记录', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state);
    await openTenants(page);

    const outcome = await page.evaluate(() => fetch('http://127.0.0.2:9/leak').then(() => 'sent', () => 'blocked'));

    expect(outcome).toBe('blocked');
    expect(state.blocked).toEqual(['http://127.0.0.2:9/leak']);
    state.blocked.length = 0;
  });

  test('普通用户在租户内且 /Auth/Info.tenants 为空：不显示切换器（保持原行为）', async ({ page, baseURL }) => {
    const state = newState({ isSystemAdmin: false, infoTenantsEmpty: true });
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await page.goto('/home');

    // 等用户信息加载完成后再断言，避免加载前的空状态误判
    await expect(page.getByTestId('user-menu')).toContainText('Alice', { timeout: 15_000 });
    await settle(page);
    await expect(page.getByTestId('tenant-switch')).toHaveCount(0);
    expect(state.resolved.some((item) => item.path === '/Auth/Info')).toBe(true);
  });

  test('未开启多租户：友好提示，用户菜单无入口，个人中心无摘要', async ({ page, baseURL }) => {
    const state = newState({ enableTenant: false });
    await prepare(page, baseURL!, state);
    await openTenants(page);

    await expect(page.getByTestId('tenant-disabled')).toContainText('当前系统未启用多租户');
    await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(0);

    await page.getByTestId('user-menu').click();
    await expect(page.getByRole('menuitem', { name: '安全中心' })).toBeVisible();
    await expect(page.getByTestId('menu-my-tenants')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: '个人中心' }).first()).toBeVisible();
    await expect(page.getByTestId('tenant-summary')).toHaveCount(0);
    await expect(page.getByTestId('tenant-switch')).toHaveCount(0);
  });

  test('用户菜单可进入“我的租户”', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state);
    await page.goto('/home');
    await expect(page.getByTestId('user-menu')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('user-menu').click();
    await page.getByTestId('menu-my-tenants').click();

    await expect(page).toHaveURL(/\/profile\/tenants$/);
    await expect(page.getByTestId('tenant-page')).toBeVisible();
  });

  test('个人资料页摘要：当前租户、全部成员标签与“查看全部”入口', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state);
    await page.goto('/profile');

    const summary = page.getByTestId('tenant-summary');
    await expect(summary).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('tenant-summary-current')).toHaveText('租户一');
    await expect(page.getByTestId('tenant-summary-tags').locator('> *')).toHaveCount(13);
    await expect(page.getByTestId('tenant-summary-tags')).toContainText('租户三 · 成员关系已停用');
    await expect(page.getByTestId('tenant-summary-tags')).toContainText('租户四 · 租户已停用');

    await page.getByTestId('tenant-summary-all').click();
    await expect(page).toHaveURL(/\/profile\/tenants$/);
    await expect(page.getByTestId('tenant-page')).toBeVisible();
  });

  test('个人资料页摘要加载失败：卡片内展示后端消息一次，可重试', async ({ page, baseURL }) => {
    const state = newState({ loadFail: '403' });
    await prepare(page, baseURL!, state);
    await page.goto('/profile');

    const error = page.getByTestId('tenant-summary-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toContainText('无权切换到该租户');
    await settle(page);
    await expectShownOnce(page, '无权切换到该租户');
    await expectNotShown(page, '没有权限执行该操作');

    state.loadFail = undefined;
    await error.getByRole('button', { name: '重试' }).click();
    await expect(page.getByTestId('tenant-summary-tags').locator('> *')).toHaveCount(13);
  });

  test('顶栏切换器只含后端可切换租户（GetSwitchable），切换沿用租户专用请求', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await page.goto('/home');
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeVisible({ timeout: 15_000 });

    // 系统管理员：管理后台 + 租户启用的 12 个（停用租户 4 被过滤，成员停用的 3 仍可切换）
    await expect(select.locator('option')).toHaveCount(13);
    await expect(select.locator('option[value="4"]')).toHaveCount(0);
    await expect(select.locator('option[value="3"]')).toHaveCount(1);
    await expect(select).toHaveValue('1');

    await select.selectOption('0');
    await expect.poll(() => state.switchCalls.length).toBe(1);
    expectSwitchRequest(state.switchCalls[0], 0);
    await expect.poll(async () => (await tenantCookie(page))?.value).toBe('0');
    await expect(page.getByTestId('tenant-switch')).toHaveValue('0');
  });

  test('顶栏切换器：非管理员没有“管理后台”与成员停用租户；失败只弹一次后端消息', async ({ page, baseURL }) => {
    const state = newState({ isSystemAdmin: false, switchFail: '403' });
    await prepare(page, baseURL!, state);
    await page.goto('/home');
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeVisible({ timeout: 15_000 });

    await expect(select.locator('option')).toHaveCount(11);
    await expect(select.locator('option[value="0"]')).toHaveCount(0);
    await expect(select.locator('option[value="3"]')).toHaveCount(0);
    await expect(select.locator('option[value="4"]')).toHaveCount(0);

    await select.selectOption('2');
    await expect(page.getByText('无权切换到该租户').first()).toBeVisible();
    await settle(page);
    await expectShownOnce(page, '无权切换到该租户');
    await expectNotShown(page, '没有权限执行该操作');
    expect(state.switchCalls).toHaveLength(1);
    await expect(select).toHaveValue('1');
  });

  test('顶栏切换器：管理员进入非成员租户时显示该租户而不是“管理后台”', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { initialTenantId: 99 });
    await page.goto('/home');
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeVisible({ timeout: 15_000 });

    await expect(select).toHaveValue('99');
    await expect(select.locator('option[value="99"]')).toHaveText('非成员租户');
  });

  test('界面语言：英文词表覆盖页面文案', async ({ page, baseURL }) => {
    const state = newState();
    await prepare(page, baseURL!, state, { language: 'en-US' });
    await openTenants(page);

    await expect(page.getByRole('heading', { name: 'My tenants' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Joined' })).toBeVisible();
    await expect(page.getByTestId('tenant-reason-4')).toHaveText('Tenant disabled');
    await expect(page.getByTestId('tenant-switch-2')).toHaveText('Switch tenant');
    await expect(page.getByTestId('tenant-return-admin')).toHaveText('Return to admin console');
  });

  test('其他页面既有的全局错误行为不变：个人资料接口 403 仍由全局拦截器提示一次', async ({ page, baseURL }) => {
    // 受控响应：先挂起个人资料接口，放行后再观察提示；E2E 跑的是生产构建，不存在 StrictMode 双 effect
    const state = newState({ holdProfile: true });
    await prepare(page, baseURL!, state);
    await page.goto('/profile');

    await expect.poll(() => state.pendingProfile.length).toBe(1);
    await expectNotShown(page, '没有权限执行该操作');

    state.pendingProfile.shift()!();

    await expect(page.getByText('没有权限执行该操作').first()).toBeVisible();
    await settle(page);
    await expectShownOnce(page, '没有权限执行该操作');
    // 只发出过一次个人资料请求，因此全局拦截器只会触发一次
    expect(state.profileCalls).toBe(1);
  });

  test('E2E 跑的是生产构建（页面引用打包产物，没有开发服务器客户端）', async ({ request, baseURL }) => {
    const html = await (await request.get(`${baseURL}/`)).text();

    expect(html).not.toContain('/@vite/client');
    expect(html).toMatch(/\/assets\/index-[\w-]+\.js/);
  });

  test('/Auth/Info.tenants 为空且管理员在非成员租户：顶栏仍显示当前租户名，并可返回管理后台', async ({ page, baseURL }) => {
    const state = newState({ infoTenantsEmpty: true });
    await prepare(page, baseURL!, state, { initialTenantId: 99 });
    await page.goto('/home');
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeVisible({ timeout: 15_000 });

    await expect(select).toHaveValue('99');
    await expect(select.locator('option[value="99"]')).toHaveText('非成员租户');
    await expect(select.locator('option[value="0"]')).toHaveText('管理后台');
    await expect(select.locator('option')).toHaveCount(2);

    await select.selectOption('0');
    await expect.poll(() => state.switchCalls.length).toBe(1);
    expectSwitchRequest(state.switchCalls[0], 0);
    await expect.poll(async () => (await tenantCookie(page))?.value).toBe('0');
    // 回到管理后台且无可切换租户：切换器不再显示
    await expect(page.getByTestId('user-menu')).toBeVisible();
    await expect(page.getByTestId('tenant-switch')).toHaveCount(0);
  });

  test('切换进行中：顶栏、租户列表与“返回管理后台”共用一个锁，重复入口被禁用，且只发出一次请求', async ({ page, baseURL }) => {
    const state = newState({ holdSwitch: true });
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await openTenants(page);
    const select = page.getByTestId('tenant-switch');
    await expect(select).toBeEnabled();

    await page.getByTestId('tenant-switch-2').click();
    await expect.poll(() => state.pendingSwitch.length).toBe(1);

    await expect(page.getByTestId('tenant-switch-2')).toHaveText('切换中...');
    await expect(page.getByTestId('tenant-switch-3')).toBeDisabled();
    await expect(page.getByTestId('tenant-return-admin')).toBeDisabled();
    await expect(select).toBeDisabled();

    // 绕过禁用态强行再触发一次切换：store 锁必须拒绝，且不弹错误
    await select.evaluate((element) => {
      const el = element as HTMLSelectElement;
      el.value = '5';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.getByTestId('tenant-switch-3').click({ force: true });
    await settle(page);
    // busy 拒绝必须被调用方静默吞掉：没有未捕获异常 / 未处理的 Promise 拒绝
    expectNoPageErrors(page);
    expect(state.switchCalls).toHaveLength(1);
    expectSwitchRequest(state.switchCalls[0], 2);
    await expectNotShown(page, '切换租户失败');

    // 放行第一次：以最先被接受的为准
    state.pendingSwitch.shift()!();
    await expect.poll(async () => (await tenantCookie(page))?.value).toBe('2');
    await expect(page.getByTestId('tenant-current-name')).toContainText('租户二');
    expect(state.switchCalls).toHaveLength(1);
  });

  test('切换失败后释放锁：入口恢复可用，再次切换被接受', async ({ page, baseURL }) => {
    const state = newState({ holdSwitch: true, switchFail: '500' });
    await prepare(page, baseURL!, state, { initialTenantId: 1 });
    await openTenants(page);

    await page.getByTestId('tenant-switch-2').click();
    await expect.poll(() => state.pendingSwitch.length).toBe(1);
    await expect(page.getByTestId('tenant-switch-3')).toBeDisabled();
    // 进行中再从顶栏强行触发：被 busy 拒绝，不发请求、不弹错误、无未捕获异常
    await page.getByTestId('tenant-switch').evaluate((element) => {
      const el = element as HTMLSelectElement;
      el.value = '5';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle(page);
    expectNoPageErrors(page);
    expect(state.switchCalls).toHaveLength(1);

    // 第一次以 500 失败（失败模式在放行时生效）
    state.pendingSwitch.shift()!();
    await expect(page.getByTestId('tenant-switch-error')).toContainText('服务器繁忙，请稍后再试');
    await expect(page.getByTestId('tenant-switch-3')).toBeEnabled();
    await expect(page.getByTestId('tenant-switch')).toBeEnabled();

    state.switchFail = undefined;
    await page.getByTestId('tenant-switch-3').click();
    await expect.poll(() => state.pendingSwitch.length).toBe(1);
    state.pendingSwitch.shift()!();
    await expect.poll(async () => (await tenantCookie(page))?.value).toBe('3');
    expect(state.switchCalls).toHaveLength(2);
    expectSwitchRequest(state.switchCalls[1], 3);
  });

  for (const mode of ['401', 'business401', 'business4001'] as const) {
    test(`切换遇到 ${mode}：保持全局未授权行为（清令牌、只跳一次登录页），页面不再提示`, async ({ page, baseURL }) => {
      const state = newState({ switchFail: mode });
      await prepare(page, baseURL!, state);
      let loginNavigations = 0;
      page.on('request', (request) => {
        if (request.isNavigationRequest() && new URL(request.url()).pathname === '/login') loginNavigations += 1;
      });
      await openTenants(page);

      await page.getByTestId('tenant-switch-2').click();

      await expect.poll(() => {
        const url = new URL(page.url());
        return `${url.pathname}|${url.searchParams.get('redirect')}`;
      }).toBe('/login|/profile/tenants');
      expect((await page.context().cookies()).find((item) => item.name === 'token')?.value ?? '').toBe('');
      await page.waitForLoadState('load');
      await settle(page);
      expect(loginNavigations).toBe(1);
      expect(state.switchCalls).toHaveLength(1);
      await expectNotShown(page, '登录已过期');
    });
  }

  test('加载遇到 401：保持全局未授权行为，不闪出“未启用多租户”或错误提示', async ({ page, baseURL }) => {
    const state = newState({ loadFail: '401' });
    await prepare(page, baseURL!, state);
    await page.goto('/profile/tenants');

    await expect.poll(() => {
      const url = new URL(page.url());
      return `${url.pathname}|${url.searchParams.get('redirect')}`;
    }).toBe('/login|/profile/tenants');
    expect((await page.context().cookies()).find((item) => item.name === 'token')?.value ?? '').toBe('');
  });
});
