/**
 * 访问令牌自动续期。
 *
 * 只有勾选「记住我」的密码登录、验证码登录、MFA 登录或带刷新令牌的 SSO 回跳
 * 才具备续期资格；退出、换用户、取消记住或刷新失败时立即撤销。
 */
import {
  extractTokenFromHash, getServiceBaseUrl, type TokenManager, type TokenRefreshOptions,
} from '@newlifex/cube';

const PREFIX = 'cube-shadcn.tokenRefresh';
const REMEMBER_KEY = `${PREFIX}.remember`;
const ELIGIBLE_KEY = `${PREFIX}.eligible`;
const USER_KEY = `${PREFIX}.user`;
const REFRESH_KEY = `${PREFIX}.refreshToken`;

let generation = 0;

/** 安全读取 localStorage（测试与非浏览器环境可能不存在） */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** 是否在上次成功登录时选择了记住登录状态 */
export function getRememberLogin(): boolean {
  return storage()?.getItem(REMEMBER_KEY) === 'true';
}

/** 更新记住登录偏好；取消勾选时立即撤销刷新会话 */
export function setRememberLogin(remember: boolean): void {
  storage()?.setItem(REMEMBER_KEY, String(remember));
  if (!remember) revokeRefreshSession();
}

/** 当前刷新令牌 */
export function getRefreshToken(): string | null {
  return storage()?.getItem(REFRESH_KEY) ?? null;
}

/** 保存刷新令牌（仅由登录成功或令牌轮换调用） */
export function setRefreshToken(token: string): void {
  storage()?.setItem(REFRESH_KEY, token);
}

/** 刷新令牌所属用户名 */
export function getRefreshUserName(): string | null {
  return storage()?.getItem(USER_KEY) ?? null;
}

/** 当前登录是否具备续期资格 */
export function isRefreshSessionEligible(): boolean {
  return getRememberLogin() && storage()?.getItem(ELIGIBLE_KEY) === 'true';
}

/** 刷新会话代数：退出、换用户或取消记住后变化，用于丢弃迟到响应 */
export function getRefreshGeneration(): number {
  return generation;
}

/**
 * 撤销当前刷新会话但保留「记住我」偏好。
 *
 * 退出登录、注销账号、401 恢复失败以及换用无刷新令牌的登录方式时调用。
 */
export function revokeRefreshSession(): void {
  generation++;
  const store = storage();
  if (!store) return;
  store.removeItem(ELIGIBLE_KEY);
  store.removeItem(USER_KEY);
  store.removeItem(REFRESH_KEY);
}

/**
 * 记录一次成功登录的刷新会话。
 *
 * @param remember 是否允许续期（勾选记住我或具备刷新令牌的 SSO 回跳）
 * @param userName 刷新接口核对用的用户名
 * @param refreshToken 后端下发的刷新令牌
 */
export function rememberLoginSession(remember: boolean, userName?: string, refreshToken?: string): void {
  generation++;
  const store = storage();
  if (!store) return;
  store.setItem(REMEMBER_KEY, String(remember));
  if (!remember) {
    store.removeItem(ELIGIBLE_KEY);
    store.removeItem(USER_KEY);
    store.removeItem(REFRESH_KEY);
    return;
  }
  store.setItem(ELIGIBLE_KEY, 'true');
  if (userName) store.setItem(USER_KEY, userName);
  else store.removeItem(USER_KEY);
  if (refreshToken) store.setItem(REFRESH_KEY, refreshToken);
  else store.removeItem(REFRESH_KEY);
}

/** SSO 回跳片段中的登录凭据 */
export interface SsoLoginFragment {
  accessToken: string;
  refreshToken?: string;
  userName?: string;
}

/** 读取 hash 中的命名参数（URL 解码，兼容路由后的嵌套 #） */
function readHashParam(hash: string, name: string): string | undefined {
  const match = hash.match(new RegExp(`[#&?]${name}=([^&#]*)`));
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/**
 * 解析 SSO 回跳的 `#token=...&refresh_token=...&u=...` 片段。
 *
 * @param hash 地址栏哈希，可带路由前缀或包含多个 `#`
 * @returns 登录凭据；无访问令牌时返回 null
 */
export function parseSsoLoginFragment(hash: string): SsoLoginFragment | null {
  const accessToken = extractTokenFromHash(hash);
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken: readHashParam(hash, 'refresh_token'),
    userName: readHashParam(hash, 'u'),
  };
}

/** 刷新请求函数（测试可注入） */
export type RefreshPost = (
  url: string,
  data: { refreshToken: string; userName: string },
  config: { timeout: number; withCredentials: boolean; headers: Record<string, string> },
) => Promise<{ data: unknown; headers?: Record<string, string | undefined> }>;

/** 默认刷新请求：不依赖额外 HTTP 库，独立于被恢复的请求以免递归进入 401 处理 */
async function defaultRefreshPost(
  url: string,
  data: { refreshToken: string; userName: string },
  config: { timeout: number; withCredentials: boolean; headers: Record<string, string> },
): Promise<{ data: unknown; headers?: Record<string, string | undefined> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeout);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...config.headers },
      body: JSON.stringify(data),
      credentials: config.withCredentials ? 'include' : 'same-origin',
      signal: controller.signal,
    });
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* 非 JSON 响应按原文交给调用方拒绝 */
    }
    return { data: body, headers: { 'content-type': response.headers.get('content-type') ?? '' } };
  } finally {
    clearTimeout(timer);
  }
}

/** 刷新策略参数 */
export interface TokenRefreshPolicyOptions {
  /** 实体 API 基址（如 /api 或 https://host/api） */
  apiBase: string;
  /** 当前客户端的 TokenManager */
  tokenManager: TokenManager;
  /** 随刷新请求透传的附加请求头 */
  getHeaders?: () => Record<string, string>;
  /** 请求超时（毫秒） */
  timeout?: number;
  /** 测试注入的 HTTP 发送器 */
  post?: RefreshPost;
}

/** 从响应 data 读取字符串字段（兼容三种常见命名） */
function readText(data: unknown, names: string[]): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const obj = data as Record<string, unknown>;
  for (const name of names) {
    const value = obj[name];
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

/** 从响应 data 读取过期秒数 */
function readExpireIn(data: unknown): number | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const obj = data as Record<string, unknown>;
  for (const name of ['expireIn', 'expire_in', 'ExpireIn']) {
    const value = obj[name];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}

/**
 * 创建 @newlifex/cube 请求层可用的自动续期策略。
 *
 * @param options 当前客户端的 TokenManager、API 基址与请求头
 * @returns 可交给 createApiClient/createCubeApi 的 tokenRefresh 选项
 */
export function createTokenRefreshPolicy(options: TokenRefreshPolicyOptions): TokenRefreshOptions {
  const { apiBase, tokenManager } = options;
  const url = `${getServiceBaseUrl(apiBase)}/Auth/Refresh`;
  const post: RefreshPost = options.post ?? defaultRefreshPost;

  return {
    isEnabled: () => isRefreshSessionEligible() && !!getRefreshToken() && !!getRefreshUserName(),
    getSessionKey: () => getRefreshGeneration(),
    async refresh() {
      const startGeneration = generation;
      const previousToken = tokenManager.getToken();
      const refreshToken = getRefreshToken();
      const userName = getRefreshUserName();
      if (!refreshToken || !userName || !isRefreshSessionEligible()) throw new Error('Refresh session unavailable');

      const headers = { 'Accept-Language': 'zh-CN', ...options.getHeaders?.() };
      const response = await post(url, { refreshToken, userName }, {
        timeout: options.timeout ?? 10_000,
        withCredentials: true,
        headers,
      });
      const body = response.data as { code?: unknown; data?: unknown } | undefined;
      const token = readText(body?.data, ['accessToken', 'access_token', 'Token']);
      const nextRefresh = readText(body?.data, ['refreshToken', 'refresh_token', 'RefreshToken']);
      const contentType = String(
        response.headers?.['content-type'] ?? response.headers?.['Content-Type'] ?? '',
      ).toLowerCase();
      if (body?.code !== 0 || !contentType.includes('json') || !token) throw new Error('Invalid refresh response');
      if (
        generation !== startGeneration
        || tokenManager.getToken() !== previousToken
        || getRefreshToken() !== refreshToken
        || !isRefreshSessionEligible()
      ) {
        throw new Error('Refresh session changed');
      }
      tokenManager.setToken(token, readExpireIn(body?.data));
      if (nextRefresh) setRefreshToken(nextRefresh);
    },
  };
}
