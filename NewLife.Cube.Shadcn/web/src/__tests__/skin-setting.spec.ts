// Shadcn 皮肤专属设置：默认主题读取、应用、手动偏好保护与配置页响应解包
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => ({
  default: { client: { get } },
  silentApi: { client: { get } },
}));

import { normalizeDefaultTheme, useAppStore } from '@/stores/app';
import { unwrapConfigPayload } from '@/lib/configPayload';
import { setLanguage, translate } from '@/lib/i18n';

const THEME_KEY = 'cube-theme';

/** 安装浏览器环境桩：本地存储、matchMedia 与 html classList */
function installEnv(entries: Record<string, string> = {}, prefersDark = false) {
  const store = new Map(Object.entries(entries));
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  const matchMedia = vi.fn((query: string) => ({ matches: prefersDark, media: query }));
  const toggle = vi.fn();
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage, matchMedia });
  vi.stubGlobal('document', { documentElement: { classList: { toggle } } });
  return { localStorage, matchMedia, toggle };
}

describe('Shadcn 皮肤默认主题设置', () => {
  beforeEach(() => {
    get.mockReset();
    useAppStore.setState({ darkMode: false, skinSettingLoaded: false });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setLanguage('zh-CN');
  });

  it('归一化后端主题值，非法值忽略', () => {
    expect(normalizeDefaultTheme('system')).toBe('system');
    expect(normalizeDefaultTheme(' DARK ')).toBe('dark');
    expect(normalizeDefaultTheme('Light')).toBe('light');
    expect(normalizeDefaultTheme('auto')).toBeNull();
    expect(normalizeDefaultTheme('unknown')).toBeNull();
    expect(normalizeDefaultTheme(undefined)).toBeNull();
    expect(normalizeDefaultTheme(1)).toBeNull();
  });

  it('用户未选择主题时应用站点默认深色，不写入本地偏好', async () => {
    const env = installEnv({}, false);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(get).toHaveBeenCalledWith('/Admin/Shadcn');
    expect(useAppStore.getState().darkMode).toBe(true);
    expect(env.toggle).toHaveBeenCalledWith('dark', true);
    expect(env.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('显式浅色默认主题优先于系统深色，且不落本地存储', async () => {
    const env = installEnv({}, true);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'light' } } });
    useAppStore.setState({ darkMode: true, skinSettingLoaded: false });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(false);
    expect(env.toggle).toHaveBeenCalledWith('dark', false);
    expect(env.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('system 按 matchMedia 解析为深色，且只在内存中应用', async () => {
    const env = installEnv({}, true);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'system' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(env.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(useAppStore.getState().darkMode).toBe(true);
    expect(env.toggle).toHaveBeenCalledWith('dark', true);
    expect(env.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('system 在系统浅色时解析为浅色', async () => {
    const env = installEnv({}, false);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'system' } } });
    useAppStore.setState({ darkMode: true, skinSettingLoaded: false });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(false);
    expect(env.toggle).toHaveBeenCalledWith('dark', false);
    expect(env.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('用户已手动选择主题时不被站点默认值覆盖', async () => {
    const env = installEnv({ [THEME_KEY]: 'light' });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(false);
    expect(env.toggle).not.toHaveBeenCalled();
    expect(env.localStorage.getItem(THEME_KEY)).toBe('light');
  });

  it('兼容直接返回配置对象与 PascalCase 字段', async () => {
    installEnv({}, true);
    get.mockResolvedValue({ data: { DefaultTheme: 'light' } });
    useAppStore.setState({ darkMode: true, skinSettingLoaded: false });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(false);
  });

  it('非法主题值不改变当前主题', async () => {
    const env = installEnv({}, false);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'unknown' } } });
    useAppStore.setState({ darkMode: true, skinSettingLoaded: false });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(true);
    expect(env.toggle).not.toHaveBeenCalled();
  });

  it('读取失败静默回退，保持原主题且不重复请求', async () => {
    const env = installEnv();
    get.mockRejectedValue(new Error('network'));
    useAppStore.setState({ darkMode: true, skinSettingLoaded: false });

    await expect(useAppStore.getState().fetchSkinSetting()).resolves.toBeUndefined();
    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(true);
    expect(env.toggle).not.toHaveBeenCalled();
    expect(env.localStorage.getItem(THEME_KEY)).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('请求期间用户手动切换主题仍写入本地偏好，并优先于稍后返回的站点默认值', async () => {
    const env = installEnv();
    let resolveGet: (value: unknown) => void = () => {};
    get.mockReturnValue(new Promise((resolve) => {
      resolveGet = resolve;
    }));

    const pending = useAppStore.getState().fetchSkinSetting();
    useAppStore.getState().toggleDark();
    expect(env.localStorage.getItem(THEME_KEY)).toBe('dark');

    resolveGet({ data: { code: 0, data: { defaultTheme: 'light' } } });
    await pending;

    expect(useAppStore.getState().darkMode).toBe(true);
    expect(env.localStorage.getItem(THEME_KEY)).toBe('dark');
  });
});

describe('Shadcn 设置中心与配置接口', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setLanguage('zh-CN');
  });

  it('设置入口文案支持中文与英文', () => {
    expect(translate('Shadcn 皮肤设置')).toBe('Shadcn 皮肤设置');

    setLanguage('en-US');
    expect(translate('Shadcn 皮肤设置')).toBe('Shadcn skin settings');
    expect(translate('站点默认明暗主题与 Shadcn 专属外观')).toBe('Site default light/dark theme and Shadcn appearance');
    expect(translate('6 个单对象配置 + 4 个列表型配置；保存后立即生效，部分开关需刷新页面。')).toBe(
      '6 single-object configs + 4 list configs. Changes apply immediately; some switches need a refresh.',
    );
  });

  it('配置页解包统一响应包，兼容直接返回配置对象', () => {
    expect(unwrapConfigPayload({ code: 0, message: null, data: { defaultTheme: 'dark' }, traceId: 'trace' })).toEqual({ defaultTheme: 'dark' });
    expect(unwrapConfigPayload({ DefaultTheme: 'light' })).toEqual({ DefaultTheme: 'light' });
    expect(unwrapConfigPayload(null)).toEqual({});
    expect(unwrapConfigPayload([1, 2])).toEqual({});
  });
});
