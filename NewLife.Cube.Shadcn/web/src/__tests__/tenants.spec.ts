// 我的租户（SPA-12）：数据归一、判定、请求构造与错误提取
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));
vi.mock('@/api', () => ({ silentServiceClient: { request: requestMock } }));

import { fetchTenants, switchTenantRequest } from '@/api/tenants';
import { createApiClient, TokenManager } from '@newlifex/cube';
import { setLanguage, translate } from '@/lib/i18n';
import {
  buildSwitchTenantRequest, canSwitchTenant, formatJoinTime, isCurrentTenant, isTenantSwitchBusy, isUnauthorizedError,
  normalizeTenantResult, resolveCurrentTenant, showReturnAdminConsole, stripTenantHeadersOnSwitch, TenantInvalidResponseError,
  TenantSwitchBusyError, tenantDisabledKind, tenantDisabledReasonKey, tenantErrorMessage, tenantNameOf,
  type TenantMembership,
} from '@/lib/tenants';

const base = (patch: Partial<TenantMembership> = {}): TenantMembership => ({
  tenantId: 1, code: 't1', name: '租户一', enable: true, tenantEnable: true, canSwitch: true, ...patch,
});

describe('我的租户 归一与判定', () => {
  it('归一化容忍空数据、缺失集合与非法条目', () => {
    expect(normalizeTenantResult(null)).toEqual({ enableTenant: false, currentTenantId: 0, tenantMode: 0, isSystemAdmin: false, items: [] });

    const result = normalizeTenantResult({
      enableTenant: true, currentTenantId: 3, isSystemAdmin: true,
      items: [base({ tenantId: '2' as unknown as number }), null as unknown as TenantMembership, { tenantId: 'x' } as unknown as TenantMembership],
    });
    expect(result.enableTenant).toBe(true);
    expect(result.currentTenantId).toBe(3);
    expect(result.items.map((item) => item.tenantId)).toEqual([2]);
  });

  it('超过 10 条成员关系全部保留', () => {
    const items = Array.from({ length: 13 }, (_, i) => base({ tenantId: i + 1 }));
    expect(normalizeTenantResult({ enableTenant: true, items }).items).toHaveLength(13);
  });

  it('当前租户：isCurrent 优先，其次比较编号；0 不是任何租户', () => {
    expect(isCurrentTenant(base({ isCurrent: true }), 9)).toBe(true);
    expect(isCurrentTenant(base({ tenantId: 5 }), 5)).toBe(true);
    expect(isCurrentTenant(base({ tenantId: 5 }), 0)).toBe(false);
  });

  it('是否可切换以后端 canSwitch 为准，当前租户不可再切', () => {
    expect(canSwitchTenant(base(), 2)).toBe(true);
    // 系统管理员：成员关系停用但租户启用，后端 canSwitch=true
    expect(canSwitchTenant(base({ enable: false, canSwitch: true }), 2)).toBe(true);
    // 租户停用：后端 canSwitch=false
    expect(canSwitchTenant(base({ tenantEnable: false, canSwitch: false }), 2)).toBe(false);
    // 前端不自行推断：缺少 canSwitch 视为不可切换
    expect(canSwitchTenant(base({ canSwitch: undefined }), 2)).toBe(false);
    expect(canSwitchTenant(base({ isCurrent: true }), 1)).toBe(false);
  });

  it('停用类型与原因词条', () => {
    expect(tenantDisabledKind(base())).toBe('ok');
    expect(tenantDisabledKind(base({ enable: false }))).toBe('member');
    expect(tenantDisabledKind(base({ tenantEnable: false }))).toBe('tenant');
    expect(tenantDisabledKind(base({ enable: false, tenantEnable: false }))).toBe('both');
    expect(tenantDisabledReasonKey(base())).toBe('');
    expect(tenantDisabledReasonKey(base({ enable: false }))).toBe('成员关系已停用');
    expect(tenantDisabledReasonKey(base({ tenantEnable: false }))).toBe('租户已停用');
  });

  it('名称回退与加入时间格式化', () => {
    expect(tenantNameOf(base())).toBe('租户一');
    expect(tenantNameOf(base({ name: '' }))).toBe('t1');
    expect(tenantNameOf(base({ name: '', code: '' }))).toBe('#1');
    expect(formatJoinTime('2026-01-02T03:04:05.123')).toBe('2026-01-02 03:04:05');
    expect(formatJoinTime('0001-01-01T00:00:00')).toBe('-');
    expect(formatJoinTime(undefined)).toBe('-');
  });

  it('当前租户名：成员关系优先；管理员进入非成员租户回退 /Auth/Info；0 为管理后台', () => {
    const member = normalizeTenantResult({ enableTenant: true, currentTenantId: 1, items: [base()] });
    expect(resolveCurrentTenant(member, { tenantName: '其他' })).toEqual({ name: '租户一', code: 't1', isAdminConsole: false });

    const external = normalizeTenantResult({ enableTenant: true, currentTenantId: 99, isSystemAdmin: true, items: [base()] });
    expect(resolveCurrentTenant(external, { tenantId: 99, tenantName: '非成员租户', tenantCode: 'ext' })).toEqual({ name: '非成员租户', code: 'ext', isAdminConsole: false });
    expect(resolveCurrentTenant(external, { tenantId: 99 }).name).toBe('#99');

    const console = normalizeTenantResult({ enableTenant: true, currentTenantId: 0, isSystemAdmin: true, items: [base()] });
    expect(resolveCurrentTenant(console, { tenantId: 0 }).isAdminConsole).toBe(true);
  });

  it('“返回管理后台”仅系统管理员身处租户内时出现', () => {
    const make = (patch: object) => normalizeTenantResult({ enableTenant: true, items: [], ...patch });
    expect(showReturnAdminConsole(make({ isSystemAdmin: true, currentTenantId: 2 }))).toBe(true);
    expect(showReturnAdminConsole(make({ isSystemAdmin: true, currentTenantId: 0 }))).toBe(false);
    expect(showReturnAdminConsole(make({ isSystemAdmin: false, currentTenantId: 2 }))).toBe(false);
    expect(showReturnAdminConsole(make({ enableTenant: false, isSystemAdmin: true, currentTenantId: 2 }))).toBe(false);
  });
});

describe('我的租户 请求构造', () => {
  it('tenantId=0 原样保留，请求配置只含查询参数', () => {
    expect(buildSwitchTenantRequest(0)).toEqual({ params: { tenantId: 0 } });
    expect(buildSwitchTenantRequest(7).params.tenantId).toBe(7);
  });

  describe('旧租户头', () => {
    /** 用真实请求层 + 自定义适配器取得最终发出的请求头；附加请求头模拟旧会话残留的租户头 */
    const sentHeaders = async (url: string) => {
      let sent: Record<string, unknown> = {};
      const client = createApiClient({
        baseURL: '',
        tokenManager: new TokenManager({ getToken: () => 'T', setToken: () => {}, clearToken: () => {} }),
        additionalRequestHeaders: () => ({ 'X-Tenant': 'old-code', 'x-tenant-id': '9', 'Accept-Language': 'zh-CN' }),
        onRequestHook: stripTenantHeadersOnSwitch,
      });
      await client.request({
        url,
        method: 'post',
        adapter: async (config) => {
          sent = config.headers.toJSON() as Record<string, unknown>;
          return { data: { code: 0, data: true }, status: 200, statusText: 'OK', headers: {}, config };
        },
      });
      return sent;
    };

    it('切换请求发出前移除 X-Tenant 与 X-Tenant-Id，其余头保留', async () => {
      const headers = await sentHeaders('/Auth/SwitchTenant?tenantId=2');

      expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain('x-tenant');
      expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain('x-tenant-id');
      expect(headers['Accept-Language']).toBe('zh-CN');
    });

    it('非切换请求保持原样，不改变既有行为', async () => {
      const headers = await sentHeaders('/Auth/Tenants');

      expect(headers['X-Tenant']).toBe('old-code');
      expect(headers['X-Tenant-Id'] ?? headers['x-tenant-id']).toBe('9');
    });
  });

  it('非法 tenantId 抛出 RangeError', () => {
    expect(() => buildSwitchTenantRequest(-1)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(1.5)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(Number.NaN)).toThrow(RangeError);
  });

  describe('API', () => {
    beforeEach(() => requestMock.mockReset());

    it('读取 /Auth/Tenants 并归一化', async () => {
      requestMock.mockResolvedValue({ data: { code: 0, data: { enableTenant: true, currentTenantId: 2, isSystemAdmin: false, items: [base({ tenantId: 2 })] } } });

      const result = await fetchTenants();

      expect(requestMock).toHaveBeenCalledWith({ url: '/Auth/Tenants', method: 'get' });
      expect(result.enableTenant).toBe(true);
      expect(result.items).toHaveLength(1);
    });

    it('切换租户走 POST 查询参数，无请求体，tenantId=0 不被过滤', async () => {
      requestMock.mockResolvedValue({ data: { code: 0, data: true } });

      await switchTenantRequest(0);

      const config = requestMock.mock.calls[0]![0];
      expect(config.url).toBe('/Auth/SwitchTenant');
      expect(config.method).toBe('post');
      expect(config.params).toEqual({ tenantId: 0 });
      expect(config).not.toHaveProperty('data');
      expect(config).not.toHaveProperty('headers');
    });

    it('业务码非 0 时抛出后端消息', async () => {
      requestMock.mockResolvedValue({ data: { code: 500, message: '无法切换到该租户' } });

      const error = await switchTenantRequest(2).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(TenantInvalidResponseError);
      expect(tenantErrorMessage(error, 'fb')).toBe('无法切换到该租户');
    });

    it.each([
      ['204 无内容', undefined],
      ['HTTP 200 HTML', { data: '<html><body>login</body></html>' }],
      ['空体', { data: '' }],
      ['data=false', { data: { code: 0, data: false, message: '' } }],
      ['缺 data', { data: { code: 0 } }],
      ['data 不是布尔', { data: { code: 0, data: 'true' } }],
      ['code!=0', { data: { code: 7, data: true } }],
    ])('切换响应 %s 一律按失败，回退页面文案', async (_name, response) => {
      requestMock.mockResolvedValue(response);

      const error = await switchTenantRequest(2).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(TenantInvalidResponseError);
      expect(tenantErrorMessage(error, '切换租户失败')).toBe('切换租户失败');
    });

    const valid = { enableTenant: true, currentTenantId: 1, isSystemAdmin: false, items: [] as unknown[] };
    const wrap = (data: unknown) => ({ data: { code: 0, data } });

    it.each([
      ['204 无内容', undefined],
      ['HTTP 200 HTML', { data: '<html></html>' }],
      ['空体', { data: '' }],
      ['缺 data', { data: { code: 0 } }],
      ['code!=0', { data: { code: 3, message: '不可用', data: valid } }],
      ['enableTenant 缺失', wrap({ ...valid, enableTenant: undefined })],
      ['enableTenant 不是布尔', wrap({ ...valid, enableTenant: 'true' })],
      ['currentTenantId 缺失（不得默认 0）', wrap({ ...valid, currentTenantId: undefined })],
      ['currentTenantId 不是整数', wrap({ ...valid, currentTenantId: '1' })],
      ['currentTenantId 为负数', wrap({ ...valid, currentTenantId: -1 })],
      ['isSystemAdmin 缺失（不得默认 false）', wrap({ ...valid, isSystemAdmin: undefined })],
      ['isSystemAdmin 不是布尔', wrap({ ...valid, isSystemAdmin: 'false' })],
      ['enableTenant=true 缺 items', wrap({ ...valid, items: undefined })],
      ['enableTenant=true items 不是数组', wrap({ ...valid, items: {} })],
      ['items 含非法条目', wrap({ ...valid, items: [{ tenantId: 1 }, { name: 'x' }] })],
      ['code 是字符串 "0"', { data: { code: '0', data: valid } }],
    ])('租户列表响应 %s 一律按加载失败，不退化成空态', async (_name, response) => {
      requestMock.mockResolvedValue(response);

      await expect(fetchTenants()).rejects.toBeInstanceOf(TenantInvalidResponseError);
    });

    it('enableTenant=false 且没有 items 是合法的“未启用多租户”', async () => {
      requestMock.mockResolvedValue(wrap({ enableTenant: false, currentTenantId: 0, isSystemAdmin: false }));

      await expect(fetchTenants()).resolves.toMatchObject({ enableTenant: false, items: [] });
    });

    it('enableTenant=true 且 items 为空数组是合法的“没有加入租户”', async () => {
      requestMock.mockResolvedValue(wrap(valid));

      await expect(fetchTenants()).resolves.toMatchObject({ enableTenant: true, items: [] });
    });
  });
});

describe('我的租户 错误提取', () => {
  const http = (status: number, data: unknown) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });

  it('HTTP 400/403/5xx 取响应体里的后端真实 message', () => {
    expect(tenantErrorMessage(http(400, { code: 400, message: '租户已停用，无法切换' }), 'fb')).toBe('租户已停用，无法切换');
    expect(tenantErrorMessage(http(403, { code: 403, message: '无权切换到该租户' }), 'fb')).toBe('无权切换到该租户');
    expect(tenantErrorMessage(http(500, { code: 500, message: '服务器繁忙，请稍后再试' }), 'fb')).toBe('服务器繁忙，请稍后再试');
  });

  it('业务码错误（ApiError 形态）取 response.message', () => {
    const error = Object.assign(new Error('无法切换到该租户'), { name: 'ApiError', code: 500, response: { code: 500, message: '无法切换到该租户' } });
    expect(tenantErrorMessage(error, 'fb')).toBe('无法切换到该租户');
  });

  it('ProblemDetails 取 title；HTML 错误页、空响应与网络错误回退页面文案', () => {
    expect(tenantErrorMessage(http(400, { title: 'The tenantId field is required.' }), 'fb')).toBe('The tenantId field is required.');
    expect(tenantErrorMessage(http(502, '<html>Bad Gateway</html>'), 'fb')).toBe('fb');
    expect(tenantErrorMessage(http(500, {}), 'fb')).toBe('fb');
    expect(tenantErrorMessage(new Error('Network Error'), 'fb')).toBe('fb');
    expect(tenantErrorMessage('boom', 'fb')).toBe('fb');
    expect(tenantErrorMessage(null, 'fb')).toBe('fb');
  });

  it('“切换进行中”拒绝可被识别，其他错误不会被误判', () => {
    expect(isTenantSwitchBusy(new TenantSwitchBusyError())).toBe(true);
    expect(isTenantSwitchBusy(new Error('x'))).toBe(false);
    expect(isTenantSwitchBusy(null)).toBe(false);
  });

  it('401 与业务码 401/4001 判定为未授权，其余不是', () => {
    expect(isUnauthorizedError(http(401, {}))).toBe(true);
    expect(isUnauthorizedError(Object.assign(new Error('x'), { code: 401, response: { code: 401, message: 'x' } }))).toBe(true);
    expect(isUnauthorizedError(Object.assign(new Error('x'), { code: 4001, response: { code: 4001, message: 'x' } }))).toBe(true);
    // 字符串形式的码不是约定形态：不当作未授权，按普通错误在页内显示
    expect(isUnauthorizedError(Object.assign(new Error('x'), { code: '401', response: { code: '401', message: 'x' } }))).toBe(false);
    expect(isUnauthorizedError(Object.assign(new Error('x'), { response: { status: '401' } }))).toBe(false);
    expect(isUnauthorizedError(http(400, { code: 400 }))).toBe(false);
    expect(isUnauthorizedError(http(403, { code: 403 }))).toBe(false);
    expect(isUnauthorizedError(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }))).toBe(false);
    expect(isUnauthorizedError(null)).toBe(false);
  });
});

describe('我的租户 词条', () => {
  afterEach(() => setLanguage('zh-CN'));

  it('英文词表覆盖页面全部界面文案', () => {
    const keys = [
      '我的租户', '返回个人中心', '当前租户', '编码', '加入时间', '启用', '停用', '停用原因', '成员关系已停用', '租户已停用',
      '成员关系与租户均已停用', '切换租户', '切换中...', '不可切换', '切换租户失败', '加载租户失败', '你还没有加入任何租户。',
      '当前系统未启用多租户', '当前处于系统管理后台', '返回管理后台', '加入的租户与当前所在租户', '角色', '状态', '名称', '操作',
      '重试', '加载中', '查看全部',
    ];
    setLanguage('en-US');
    for (const key of keys) expect(translate(key), key).not.toBe(key);
  });
});
