/**
 * 全局 API 客户端
 *
 * - 实体接口 /api 前缀、服务接口（/Auth /Cube /Sso /Ai）同源，由 @newlifex/cube 统一解析
 * - Accept-Language 跟随界面语言，保证服务端元数据/消息同语言
 * - 401 跳转登录页（登录页自身不重复跳转）
 */
import { clearPageMetaCache, createCubeApi } from '@newlifex/cube';
import type { CubeApi } from '@newlifex/cube';
import { getLanguage, translate } from '@/lib/i18n';
import { toast } from '@/lib/toast';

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
  const { pathname, search, hash } = window.location;
  if (pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/forgot-password')) return;
  const redirect = `${pathname}${search}${hash}`;
  window.location.href = `/login?redirect=${encodeURIComponent(redirect)}`;
}

const commonOptions = {
  baseURL: API_BASE,
  tokenHeaderPrefix: 'Bearer ',
  metaCacheScope: () => getLanguage(),
  additionalRequestHeaders: () => ({ 'Accept-Language': getLanguage() }),
  onUnauthorized: handleUnauthorized,
};

export const api: CubeApi = createCubeApi({
  ...commonOptions,
  onFieldError: (fieldErrors) => {
    fieldErrorShown = true;
    toast.error(fieldErrors.map((e) => e.message).join('；'));
  },
  onBusinessError: (_code, message) => {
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
  },
  onResponseError: (info) => {
    const path = window.location.pathname;
    if (path === '/login' || path === '/register' || path === '/forgot-password') return;
    if (info.status === 429) toast.warning(translate('请求过于频繁，请稍后重试'));
    else if (info.status === 403) toast.error(translate('没有权限执行该操作'));
    else if (info.status && info.status >= 500) toast.error(`${info.status} ${info.message}`);
    else if (info.isNetwork) toast.error(info.message || translate('网络异常'));
  },
});

/**
 * 列表等由页面自行展示错误的请求使用。
 *
 * 不注册全局业务/响应错误 toast，避免切换租户后过期的列表请求把错误弹到当前页面；
 * 当前列表错误仍由 DynamicPage 的 list-error 明确展示。
 */
export const silentApi: CubeApi = createCubeApi(commonOptions);

export default api;
