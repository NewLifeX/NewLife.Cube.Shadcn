/**
 * 全局 API 客户端
 *
 * - 实体接口 /api 前缀、服务接口（/Auth /Cube /Sso /Ai）同源，由 @newlifex/cube 统一解析
 * - Accept-Language 跟随界面语言，保证服务端元数据/消息同语言
 * - 401 跳转登录页（登录页自身不重复跳转）
 */
import {
  clearPageMetaCache, createApiClient, createAreaApi, createConfigApi, createMenuApi, createPageApi, createRequest,
  createSiteApi, createUserApi, getServiceBaseUrl, TokenManager,
} from '@newlifex/cube';
import type { ApiClientOptions, CubeApi } from '@newlifex/cube';
import { getLanguage, translate } from '@/lib/i18n';
import { stripTenantHeadersOnSwitch } from '@/lib/tenants';
import { toast } from '@/lib/toast';
import { createTokenRefreshPolicy, revokeRefreshSession } from '@/lib/tokenRefresh';

let fieldErrorShown = false;

/**
 * 实体/页面接口基址
 *
 * 后端实体路由固定为 `/api/{area}/{controller}`（见 `EntityController` 的 `[Route("api/...")]`），
 * 因此请求基址必须带 `/api`；`VITE_API_URL` 只承载主机时自动补齐，已带 `/api` 时保持原样。
 */
const API_BASE = (() => {
  const configured = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
  if (!configured) return '/api';
  return /\/api$/i.test(configured) ? configured : `${configured}/api`;
})();

export { API_BASE };

/** 统一未授权处理：清理元数据缓存并跳转登录页 */
function handleUnauthorized() {
  clearPageMetaCache();
  revokeRefreshSession();
  const { pathname, search, hash } = window.location;
  if (pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/forgot-password')) return;
  const redirect = `${pathname}${search}${hash}`;
  window.location.href = `/login?redirect=${encodeURIComponent(redirect)}`;
}

const tokenManager = new TokenManager('cookie', () => clearPageMetaCache());
const tokenRefresh = createTokenRefreshPolicy({
  apiBase: API_BASE,
  tokenManager,
  getHeaders: () => ({ 'Accept-Language': getLanguage() }),
});
const commonOptions: ApiClientOptions = {
  baseURL: API_BASE,
  tokenHeaderPrefix: 'Bearer ',
  tokenManager,
  tokenRefresh,
  additionalRequestHeaders: () => ({ 'Accept-Language': getLanguage() }),
  onUnauthorized: handleUnauthorized,
};

/** 创建一对同 TokenManager/续期策略的实体与服务客户端；全部客户端共享同一登录态 */
function createClients(withGlobalErrors: boolean) {
  const options: ApiClientOptions = { ...commonOptions };
  if (withGlobalErrors) {
    options.onFieldError = (fieldErrors) => {
      fieldErrorShown = true;
      toast.error(fieldErrors.map((e) => e.message).join('；'));
    };
    options.onBusinessError = (_code, message) => {
      // 同一响应已由字段级错误提示时跳过，避免重复
      Promise.resolve().then(() => {
        if (fieldErrorShown) return;
        // 登录/注册/找回密码页面自行展示错误，不弹全局提示
        const path = window.location.pathname;
        if (path === '/login' || path === '/register' || path === '/forgot-password' || path === '/activate') return;
        toast.error(message);
      }).finally(() => {
        fieldErrorShown = false;
      });
    };
    options.onResponseError = (info) => {
      const path = window.location.pathname;
      if (path === '/login' || path === '/register' || path === '/forgot-password') return;
      if (info.status === 429) toast.warning(translate('请求过于频繁，请稍后重试'));
      else if (info.status === 403) toast.error(translate('没有权限执行该操作'));
      else if (info.status && info.status >= 500) toast.error(`${info.status} ${info.message}`);
      else if (info.isNetwork) toast.error(info.message || translate('网络异常'));
    };
  }

  return {
    entityClient: createApiClient(options),
    serviceClient: createApiClient({ ...options, baseURL: getServiceBaseUrl(API_BASE) }),
  };
}

/** 用共享外部客户端部件组装完整 CubeApi，保证所有请求共用同一个自动续期协调器 */
function assembleCubeApi(clients: ReturnType<typeof createClients>): CubeApi {
  const request = createRequest(clients.entityClient);
  const serviceRequest = createRequest(clients.serviceClient);
  return {
    client: clients.entityClient,
    tokenManager,
    user: createUserApi(serviceRequest),
    menu: createMenuApi(serviceRequest),
    page: createPageApi(request, API_BASE, () => getLanguage()),
    config: createConfigApi(serviceRequest),
    site: createSiteApi(serviceRequest),
    area: createAreaApi(serviceRequest),
  };
}

export const api: CubeApi = assembleCubeApi(createClients(true));

/**
 * 列表等由页面自行展示错误的请求使用。
 *
 * 不注册全局业务/响应错误 toast，避免切换租户后过期的列表请求把错误弹到当前页面；
 * 当前列表错误仍由 DynamicPage 的 list-error 明确展示。
 */
export const silentApi: CubeApi = assembleCubeApi(createClients(false));

/**
 * 静默错误版服务接口客户端（/Auth /Cube 等同源服务接口）
 *
 * 与 api 共用令牌、Accept-Language 与 401 未授权处理，但不注册全局业务/响应错误提示。
 * 供由页面自行展示加载/切换错误的接口使用（如“我的租户”），避免同一错误与全局拦截器重复弹出；
 * 其他页面的全局错误行为不受影响。
 *
 * 地址形如 `/Auth/...` 的服务接口由共享包 `resolveRequestUrl` 自动去掉 `/api` 前缀，
 * 因此这里直接沿用实体基址，不需要再拼一次服务基址（否则会得到 `/api/Auth/...`）。
 *
 * 与 api 主客户端一致不设置 withCredentials：整站依赖令牌头 + 同源部署/代理；
 * 切换租户写入的 HttpOnly Cookie 同样只在同源下生效，旧的 api.user.switchTenant 也是如此。
 * 另外切换请求发出前会移除 X-Tenant / X-Tenant-Id（见 stripTenantHeadersOnSwitch）。
 */
export const silentServiceClient = createApiClient({
  ...commonOptions,
  baseURL: getServiceBaseUrl(API_BASE),
  onRequestHook: stripTenantHeadersOnSwitch,
});

export default api;
