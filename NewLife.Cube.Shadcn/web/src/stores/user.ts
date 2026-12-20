/**
 * 用户认证 Store
 *
 * 业务逻辑全部委托 `@newlifex/cube` 的 AuthLogic（RSA Challenge 加密、令牌持久化、
 * 权限解析、菜单查询），本文件只补租户切换、注销账号与账号中心相关的薄封装。
 */
import { create } from 'zustand';
import {
  AuthLogic,
  clearPageMetaCache,
  getMenuPermission,
  type ApiResponse,
  type AuthCategory,
  type CubeApi,
  type LoginResult,
  type MenuItem,
  type UserInfo,
} from '@newlifex/cube';
import api from '@/api';
import { switchTenantRequest } from '@/api/tenants';
import { TenantSwitchBusyError } from '@/lib/tenants';
import { rememberLoginSession, revokeRefreshSession } from '@/lib/tokenRefresh';

/** 密码登录附加参数 */
export interface LoginOptions {
  captchaId?: string;
  captchaCode?: string;
  remember?: boolean;
}

interface UserState {
  userInfo: UserInfo | null;
  permissions: string[];
  menus: MenuItem[];
  isLoggedIn: () => boolean;
  login: (username: string, password: string, options?: LoginOptions) => Promise<ApiResponse<LoginResult>>;
  loginByCode: (username: string, code: string, category: AuthCategory, options?: LoginOptions) => Promise<ApiResponse<LoginResult>>;
  sendLoginCode: (username: string, channel: 'mobile' | 'mail', options?: LoginOptions) => Promise<ApiResponse<number>>;
  logout: () => Promise<void>;
  closeAccount: () => Promise<void>;
  fetchUserInfo: () => Promise<UserInfo>;
  fetchMenus: () => Promise<MenuItem[]>;
  getMenuPermission: (path: string) => Record<string, string>;
  switchTenant: (tenantId: number) => Promise<void>;
  /** 进行中的租户切换目标；null=空闲。顶栏与租户页据此禁用全部切换入口 */
  switchingTenantId: number | null;
}

let logic: AuthLogic | null = null;

export const useUserStore = create<UserState>((set, get) => {
  logic = new AuthLogic(api as CubeApi, (partial) => set(partial));

  return {
    userInfo: null,
    permissions: [],
    menus: [],
    switchingTenantId: null,

    isLoggedIn: () => !!api.tokenManager.getToken(),

    login: async (username, password, options) => {
      const res = await logic!.login(username, password, options?.captchaId, options?.captchaCode, options?.remember);
      if (res.data?.accessToken) {
        clearPageMetaCache();
        rememberLoginSession(options?.remember === true, username, res.data.refreshToken);
      }
      return res;
    },

    loginByCode: async (username, code, category, options) => {
      // 共享 AuthLogic.loginByCode 尚未透传 remember，直接调用同一登录接口以保留自动续期资格
      const res = await api.user.login({
        username,
        password: code,
        category,
        captchaId: options?.captchaId,
        captchaCode: options?.captchaCode,
        ...(options?.remember ? { remember: true } : {}),
      });
      if (res.data?.accessToken) {
        api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
        clearPageMetaCache();
        rememberLoginSession(options?.remember === true, username, res.data.refreshToken);
      }
      return res;
    },

    sendLoginCode: (username, channel, options) =>
      logic!.sendLoginCode(username, channel, options?.captchaId, options?.captchaCode),

    logout: async () => {
      await logic!.logout();
      clearPageMetaCache();
      revokeRefreshSession();
      set({ userInfo: null, permissions: [], menus: [] });
    },

    closeAccount: async () => {
      await api.user.closeAccount();
      api.tokenManager.clearToken();
      clearPageMetaCache();
      revokeRefreshSession();
      set({ userInfo: null, permissions: [], menus: [] });
    },

    fetchUserInfo: () => logic!.fetchUserInfo(),

    fetchMenus: async () => {
      const menus = await logic!.fetchMenus();
      set({ menus });
      return menus;
    },

    getMenuPermission: (path: string) => getMenuPermission(get().menus, path),

    switchTenant: async (tenantId) => {
      // 同一时刻只接受一次切换（顶栏、租户页共用）；成功后保持锁定直到整页刷新，以最先被接受的为准
      if (get().switchingTenantId !== null) throw new TenantSwitchBusyError();
      set({ switchingTenantId: tenantId });
      try {
        // 失败由调用方按真实消息提示一次；成功后新租户已写入服务端 HttpOnly Cookie
        await switchTenantRequest(tenantId);
      } catch (err) {
        set({ switchingTenantId: null });
        throw err;
      }
      clearPageMetaCache();
      // 租户切换后菜单/元数据/数据全部变化，直接整页刷新最稳妥
      window.location.reload();
    },
  };
});

/** 登出并跳转登录页（注销账号、令牌失效等场景复用） */
export async function logoutAndRedirect() {
  try {
    await useUserStore.getState().logout();
  } finally {
    window.location.href = '/login';
  }
}

export default useUserStore;
