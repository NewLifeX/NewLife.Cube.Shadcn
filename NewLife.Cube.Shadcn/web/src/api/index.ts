/**
 * 全局 API 客户端
 *
 * - 实体接口 /api 前缀、服务接口（/Auth /Cube /Sso /Ai）同源，由 @newlifex/cube 统一解析
 * - Accept-Language 跟随界面语言，保证服务端元数据/消息同语言
 * - 401 跳转登录页（登录页自身不重复跳转）
 */
import { clearPageMetaCache, createCubeApi } from '@newlifex/cube';
import type { CubeApi } from '@newlifex/cube';
import { getLanguage } from '@/lib/i18n';
import { toast } from '@/lib/toast';

let fieldErrorShown = false;

export const api: CubeApi = createCubeApi({
  baseURL: import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL ?? ''),
  tokenHeaderPrefix: 'Bearer ',
  metaCacheScope: () => getLanguage(),
  additionalRequestHeaders: () => ({ 'Accept-Language': getLanguage() }),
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
    if (info.status && info.status >= 500) toast.error(`${info.status} ${info.message}`);
    else if (info.isNetwork) toast.error(info.message || '网络异常');
  },
  onUnauthorized: () => {
    clearPageMetaCache();
    const { pathname } = window.location;
    if (pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/forgot-password')) return;
    window.location.href = '/login';
  },
});

export default api;
