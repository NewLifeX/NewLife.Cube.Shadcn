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
}

let logic: AuthLogic | null = null;

export const useUserStore = create<UserState>((set, get) => {
  logic = new AuthLogic(api as CubeApi, (partial) => set(partial));

  return {
    userInfo: null,
    permissions: [],
    menus: [],

    isLoggedIn: () => !!api.tokenManager.getToken(),

    login: async (username, password, options) => {
      const res = await logic!.login(username, password, options?.captchaId, options?.captchaCode, options?.remember);
      if (res.data?.accessToken) clearPageMetaCache();
      return res;
    },

    loginByCode: async (username, code, category, options) => {
      const res = await logic!.loginByCode(username, code, category, options?.captchaId, options?.captchaCode);
      if (res.data?.accessToken) clearPageMetaCache();
      return res;
    },

    sendLoginCode: (username, channel, options) =>
      logic!.sendLoginCode(username, channel, options?.captchaId, options?.captchaCode),

    logout: async () => {
      await logic!.logout();
      clearPageMetaCache();
      set({ userInfo: null, permissions: [], menus: [] });
    },

    closeAccount: async () => {
      await api.user.closeAccount();
      api.tokenManager.clearToken();
      clearPageMetaCache();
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
      await api.user.switchTenant(tenantId);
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
