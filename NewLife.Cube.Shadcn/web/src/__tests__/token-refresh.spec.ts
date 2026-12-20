import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TokenManager } from '@newlifex/cube';
import {
  createTokenRefreshPolicy, getRefreshGeneration, getRefreshToken, getRememberLogin,
  isRefreshSessionEligible, parseSsoLoginFragment, rememberLoginSession, revokeRefreshSession,
  setRememberLogin, type RefreshPost,
} from '@/lib/tokenRefresh';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
}

function fakeTokenManager(initial: string): TokenManager {
  let token: string | null = initial;
  return {
    getToken: () => token,
    setToken: (next: string) => { token = next; },
    clearToken: () => { token = null; },
  } as unknown as TokenManager;
}

describe('访问令牌续期会话', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('记住我登录才具备资格，取消勾选或撤销会话立即失效', () => {
    expect(isRefreshSessionEligible()).toBe(false);
    rememberLoginSession(true, 'tester', 'refresh');
    expect(getRememberLogin()).toBe(true);
    expect(getRefreshToken()).toBe('refresh');
    expect(isRefreshSessionEligible()).toBe(true);

    setRememberLogin(false);
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshToken()).toBeNull();
  });

  it('退出登录撤销资格但保留记住我偏好，换用户会改变会话代数', () => {
    rememberLoginSession(true, 'tester', 'refresh');
    const before = getRefreshGeneration();
    revokeRefreshSession();
    expect(getRememberLogin()).toBe(true);
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshGeneration()).not.toBe(before);
    rememberLoginSession(true, 'other', 'next-refresh');
    expect(getRefreshGeneration()).not.toBe(before);
  });

  it('解析带路由前缀的 SSO 回跳并解码用户名', () => {
    const parsed = parseSsoLoginFragment('#/home?#token=sso-token&refresh_token=next-refresh&u=tester%2F2');
    expect(parsed).toEqual({
      accessToken: 'sso-token',
      refreshToken: 'next-refresh',
      userName: 'tester/2',
    });
    expect(parseSsoLoginFragment('#/home')).toBeNull();
  });
});

describe('访问令牌刷新策略', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    rememberLoginSession(true, 'tester', 'refresh');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('发送刷新请求并在同一会话内更新访问与刷新令牌', async () => {
    const manager = fakeTokenManager('old');
    const post = vi.fn<RefreshPost>(async () => ({
      data: { code: 0, data: { accessToken: 'new', refreshToken: 'next' } },
      headers: { 'content-type': 'application/json' },
    }));
    const policy = createTokenRefreshPolicy({
      apiBase: '/api', tokenManager: manager, post, getHeaders: () => ({ 'Accept-Language': 'en-US' }),
    });
    const generation = getRefreshGeneration();

    expect(policy.isEnabled()).toBe(true);
    expect(policy.getSessionKey?.()).toBe(generation);
    await policy.refresh();
    expect(post).toHaveBeenCalledWith('/Auth/Refresh', { refreshToken: 'refresh', userName: 'tester' }, {
      timeout: 10_000, withCredentials: true, headers: { 'Accept-Language': 'en-US' },
    });
    expect(manager.getToken()).toBe('new');
    expect(getRefreshToken()).toBe('next');
  });

  it('拒绝无效响应且不覆盖旧令牌', async () => {
    const manager = fakeTokenManager('old');
    const post = vi.fn<RefreshPost>(async () => ({
      data: { code: 0, data: { accessToken: 'bad' } },
      headers: { 'content-type': 'text/html' },
    }));
    const policy = createTokenRefreshPolicy({ apiBase: 'https://host/api', tokenManager: manager, post });
    await expect(policy.refresh()).rejects.toThrow('Invalid refresh response');
    expect(manager.getToken()).toBe('old');
    expect(getRefreshToken()).toBe('refresh');
  });

  it('迟到响应不会复活已撤销或已更换的会话', async () => {
    const manager = fakeTokenManager('old');
    let resolve!: (value: Awaited<ReturnType<RefreshPost>>) => void;
    const post = vi.fn<RefreshPost>(() => new Promise((done) => { resolve = done; }));
    const policy = createTokenRefreshPolicy({ apiBase: '/api', tokenManager: manager, post });
    const pending = policy.refresh();
    rememberLoginSession(true, 'other', 'other-refresh');
    resolve({ data: { code: 0, data: { accessToken: 'new' } }, headers: { 'content-type': 'application/json' } });
    await expect(pending).rejects.toThrow('Refresh session changed');
    expect(manager.getToken()).toBe('old');
    expect(getRefreshToken()).toBe('other-refresh');
  });

  it('未记住登录或恢复已关闭时策略禁用', () => {
    const manager = fakeTokenManager('old');
    const policy = createTokenRefreshPolicy({ apiBase: '/api', tokenManager: manager });
    expect(policy.isEnabled()).toBe(true);
    revokeRefreshSession();
    expect(policy.isEnabled()).toBe(false);
    rememberLoginSession(false);
    expect(policy.isEnabled()).toBe(false);
  });
});
