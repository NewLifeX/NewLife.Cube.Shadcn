/**
 * 应用级状态：明暗主题、侧栏折叠、站点配置与界面语言
 *
 * 主题与语言写入 localStorage，刷新后保持；站点配置来自匿名接口 `/Cube/Site`，
 * 同时把站点语言（含锁定）与 AI 开关收敛到此处，供布局、登录页与 AI 助手共享。
 * Shadcn 皮肤默认主题来自 `/api/Admin/Shadcn`，仅当用户未在本地选择过主题时应用，不写回本地。
 */
import { useCallback } from 'react';
import { create } from 'zustand';
import type { SiteConfig, SiteLanguage } from '@newlifex/cube';
import { normalizeLanguage, restoreLanguage, setLanguage as applyLanguage, translate, type CubeLang } from '@/lib/i18n';
import { silentApi } from '@/api';

/** 读取本地主题；默认跟随系统 */
function initialDark(): boolean {
  try {
    const saved = localStorage.getItem('cube-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    /* ignore */
  }
  return systemPrefersDark();
}

/** 系统当前是否偏好深色 */
function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
}

/** 用户是否已在本地主动选择过主题（未选择时允许应用站点默认值） */
function hasSavedTheme(): boolean {
  try {
    const saved = localStorage.getItem('cube-theme');
    return saved === 'dark' || saved === 'light';
  } catch {
    return false;
  }
}

/**
 * 归一化皮肤设置的默认主题
 *
 * @param value 后端 `DefaultTheme`，可选 system/light/dark
 * @returns 合法值返回小写主题，非法值返回 null
 */
export function normalizeDefaultTheme(value: unknown): 'system' | 'light' | 'dark' | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text === 'system' || text === 'light' || text === 'dark' ? text : null;
}

/** 同步 html 根节点的 dark 类（Tailwind dark 变体） */
function applyTheme(dark: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', dark);
}

interface AppState {
  darkMode: boolean;
  collapsed: boolean;
  /** 导航布局：侧边（默认）或顶部 */
  layout: 'side' | 'top';
  language: CubeLang;
  site: SiteConfig | null;
  siteName: string;
  logo: string;
  /** 站点语言策略；含锁定语言与可选语言清单 */
  siteLanguage: SiteLanguage | null;
  /** 皮肤专属设置是否已请求过（登录后只读取一次） */
  skinSettingLoaded: boolean;
  toggleDark: () => void;
  toggleCollapse: () => void;
  setLayout: (layout: 'side' | 'top') => void;
  setLanguage: (lang: CubeLang) => void;
  setSiteInfo: (info: { name?: string; logo?: string }) => void;
  setSite: (config: SiteConfig | null) => void;
  /** 读取 Shadcn 皮肤专属设置；仅当用户尚未选择主题时应用站点默认明暗主题 */
  fetchSkinSetting: () => Promise<void>;
}

/** 读取本地布局；默认侧边 */
function initialLayout(): 'side' | 'top' {
  try {
    return localStorage.getItem('cube-layout') === 'top' ? 'top' : 'side';
  } catch {
    return 'side';
  }
}

const bootLanguage = restoreLanguage();
applyTheme(initialDark());

export const useAppStore = create<AppState>((set, get) => ({
  darkMode: initialDark(),
  collapsed: false,
  layout: initialLayout(),
  language: bootLanguage,
  site: null,
  siteName: '魔方管理平台',
  logo: '',
  siteLanguage: null,
  skinSettingLoaded: false,

  toggleDark: () =>
    set((s) => {
      const dark = !s.darkMode;
      applyTheme(dark);
      try {
        localStorage.setItem('cube-theme', dark ? 'dark' : 'light');
      } catch {
        /* ignore */
      }
      return { darkMode: dark };
    }),

  toggleCollapse: () => set((s) => ({ collapsed: !s.collapsed })),

  setLayout: (layout) => {
    try {
      localStorage.setItem('cube-layout', layout);
    } catch {
      /* ignore */
    }
    set({ layout });
  },

  setLanguage: (lang) => {
    const next = normalizeLanguage(lang);
    applyLanguage(next);
    set({ language: next });
  },

  setSiteInfo: (info) =>
    set((s) => ({
      siteName: shortSiteName(info.name) ?? s.siteName,
      logo: info.logo ?? s.logo,
    })),

  setSite: (config) =>
    set((s) => {
      // 站点强制语言：锁定后跟随服务端，忽略本地选择
      const serverLang = config?.language;
      let language = s.language;
      if (serverLang?.locked && serverLang.current) {
        language = normalizeLanguage(serverLang.current);
        applyLanguage(language);
      }
      if (config?.name && typeof document !== 'undefined') document.title = config.name;
      return {
        site: config,
        siteName: shortSiteName(config?.name) || s.siteName,
        logo: config?.logo || s.logo,
        siteLanguage: serverLang ?? null,
        language,
      };
    }),

  fetchSkinSetting: async () => {
    if (get().skinSettingLoaded) return;
    set({ skinSettingLoaded: true });
    try {
      const res = await silentApi.client.get<Record<string, unknown>>('/Admin/Shadcn');
      const body = (res?.data ?? {}) as Record<string, unknown>;
      // 后端统一响应包 `{ code, data, traceId }`；兼容直接返回配置对象的形态
      const inner = (body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body) as Record<string, unknown>;
      const theme = normalizeDefaultTheme(inner.defaultTheme ?? inner.DefaultTheme);
      // 请求期间用户主动切换过主题时，以本地选择为准
      if (!theme || hasSavedTheme()) return;
      const dark = theme === 'dark' || (theme === 'system' && systemPrefersDark());
      applyTheme(dark);
      set({ darkMode: dark });
    } catch {
      /* 皮肤设置读取失败沿用本地/系统主题，不阻塞页面 */
    }
  },
}));

/**
 * 侧栏品牌只显示产品名，皮肤标识留在登录页与标题里，避免窄侧栏截断。
 *
 * @param name 完整站点名，如 `新生命用户中心（Shadcn 皮肤）`
 * @returns 去掉括号后缀的短名称
 */
function shortSiteName(name?: string | null): string | undefined {
  if (!name) return undefined;
  return name.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || name;
}

/**
 * 翻译 Hook：订阅语言变化，返回绑定了当前语言的 t 函数
 *
 * @example
 * const t = useT();
 * <button>{t('保存')}</button>
 */
export function useT() {
  const language = useAppStore((s) => s.language);
  return useCallback((text: string, ...args: unknown[]) => translate(text, ...args), [language]);
}

/** 当前主题是否为深色（组件内读取用） */
export function isDarkNow(): boolean {
  return useAppStore.getState().darkMode;
}
