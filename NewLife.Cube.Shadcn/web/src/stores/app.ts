/**
 * 应用级状态：明暗主题、侧栏折叠、站点配置与界面语言
 *
 * 主题与语言写入 localStorage，刷新后保持；站点配置来自匿名接口 `/Cube/Site`，
 * 同时把站点语言（含锁定）与 AI 开关收敛到此处，供布局、登录页与 AI 助手共享。
 */
import { useCallback } from 'react';
import { create } from 'zustand';
import type { SiteConfig, SiteLanguage } from '@newlifex/cube';
import { normalizeLanguage, restoreLanguage, setLanguage as applyLanguage, translate, type CubeLang } from '@/lib/i18n';

/** 读取本地主题；默认跟随系统 */
function initialDark(): boolean {
  try {
    const saved = localStorage.getItem('cube-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    /* ignore */
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
}

/** 同步 html 根节点的 dark 类（Tailwind dark 变体） */
function applyTheme(dark: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', dark);
}

interface AppState {
  darkMode: boolean;
  collapsed: boolean;
  language: CubeLang;
  site: SiteConfig | null;
  siteName: string;
  logo: string;
  /** 站点语言策略；含锁定语言与可选语言清单 */
  siteLanguage: SiteLanguage | null;
  toggleDark: () => void;
  toggleCollapse: () => void;
  setLanguage: (lang: CubeLang) => void;
  setSiteInfo: (info: { name?: string; logo?: string }) => void;
  setSite: (config: SiteConfig | null) => void;
}

const bootLanguage = restoreLanguage();
applyTheme(initialDark());

export const useAppStore = create<AppState>((set) => ({
  darkMode: initialDark(),
  collapsed: false,
  language: bootLanguage,
  site: null,
  siteName: '魔方管理平台',
  logo: '',
  siteLanguage: null,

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

  setLanguage: (lang) => {
    const next = normalizeLanguage(lang);
    applyLanguage(next);
    set({ language: next });
  },

  setSiteInfo: (info) =>
    set((s) => ({
      siteName: info.name ?? s.siteName,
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
        siteName: config?.name || s.siteName,
        logo: config?.logo || s.logo,
        siteLanguage: serverLang ?? null,
        language,
      };
    }),
}));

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
