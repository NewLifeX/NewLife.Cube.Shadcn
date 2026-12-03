/**
 * 主布局：侧栏菜单 + 顶栏（菜单搜索/语言/主题/租户/用户）+ 多标签页 + AI 助手
 */
import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  ChevronDown, ChevronRight, Globe2, LogOut, Moon, PanelLeft, PanelLeftClose, ShieldCheck, Sun, User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAppStore, useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { resolveMenuTitle, useMenuStore, type FlatMenuItem } from '@/stores/menu';
import MenuSearch from '@/components/MenuSearch';
import AiAssistant from '@/components/ai/AiAssistant';
import api from '@/api';
import { LANGUAGES } from '@/lib/i18n';
import {
  closeAllTabs, closeOtherTabs, closeTab, createTab, isHomePath, openTab, shouldAutoCollapseSidebar, type TabItem,
} from '@newlifex/cube';
import type { MenuItem as CubeMenuItem } from '@newlifex/cube';

const TABS_KEY = 'cube-shadcn-tabs';

/** 内置路由标题（不在菜单树中，避免标签与面包屑显示原始路径） */
const BUILTIN_TITLES: Record<string, string> = {
  '/profile': '个人中心',
  '/profile/security': '安全中心',
};

/** 从 sessionStorage 恢复标签页（多标签跨刷新保持） */
function loadTabs(): TabItem[] {
  try {
    const raw = sessionStorage.getItem(TABS_KEY);
    if (raw) {
      const list = JSON.parse(raw) as TabItem[];
      if (Array.isArray(list) && list.length) return list;
    }
  } catch {
    /* ignore */
  }
  return [];
}

function saveTabs(tabs: TabItem[]) {
  try {
    sessionStorage.setItem(TABS_KEY, JSON.stringify(tabs));
  } catch {
    /* ignore */
  }
}

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const { collapsed, toggleCollapse, darkMode, toggleDark, siteName, logo, setSite, language, setLanguage, siteLanguage } =
    useAppStore();
  const { userInfo, fetchUserInfo, logout, switchTenant } = useUserStore();

  const [menus, setMenus] = useState<CubeMenuItem[]>([]);
  const setFlatMenus = useMenuStore((s) => s.setMenus);
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // --- 多标签页 ---
  const [tabs, setTabs] = useState<TabItem[]>(() => loadTabs());
  const [activeTabId, setActiveTabId] = useState('');

  useEffect(() => {
    const isHome = isHomePath(location.pathname);
    // 根路径会被重定向到 /home，统一按首页建标签，避免出现两个“首页”
    const path = location.pathname === '/' ? '/home' : location.pathname;
    const builtin = BUILTIN_TITLES[path];
    const title = isHome
      ? t('首页')
      : (builtin ? t(builtin) : resolveMenuTitle(flatMenus, path, '')) || path;
    const tab = createTab(path, location.pathname + location.search, title);
    setTabs((prev) => {
      const index = prev.findIndex((item) => item.id === tab.id);
      // 同路径去重；菜单异步加载后标题从路径补全为菜单名
      const next = index >= 0
        ? prev.map((item, i) => (i === index ? { ...item, title: tab.title, fullPath: tab.fullPath } : item))
        : openTab(prev, { ...tab, closable: !isHome });
      saveTabs(next);
      return next;
    });
    setActiveTabId(tab.id);
  }, [location.pathname, location.search, flatMenus, t]);

  const activateTab = (tab: TabItem) => {
    if (tab.id === activeTabId) return;
    navigate(tab.fullPath);
  };

  const closeTabAndNavigate = (id: string) => {
    setTabs((prev) => {
      const result = closeTab(prev, id, activeTabId);
      saveTabs(result.tabs);
      if (result.nextActiveId) {
        setActiveTabId(result.nextActiveId);
        const next = result.tabs.find((item) => item.id === result.nextActiveId);
        if (next) navigate(next.fullPath);
      }
      return result.tabs;
    });
  };

  const closeAll = () => {
    const remaining = closeAllTabs(tabs);
    setTabs(remaining);
    saveTabs(remaining);
    if (remaining.length) {
      setActiveTabId(remaining[0]!.id);
      navigate(remaining[0]!.fullPath);
    } else {
      setActiveTabId('');
      navigate('/home');
    }
  };

  const closeOthers = (id: string) => {
    const remaining = closeOtherTabs(tabs, id);
    setTabs(remaining);
    saveTabs(remaining);
  };

  const [isNarrow, setIsNarrow] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!api.tokenManager.getToken()) {
      navigate('/login', { replace: true });
      return;
    }
    api.menu
      .getMenuTree()
      .then((res) => {
        const list = res.data ?? [];
        setMenus(list);
        setFlatMenus(list);
      })
      .catch(() => {});
    api.site.getSite().then((res) => {
      if (res.data) setSite(res.data);
    }).catch(() => {});
    if (!useUserStore.getState().userInfo) fetchUserInfo().catch(() => {});
    // 只在布局挂载时加载一次；用户资料由登录流程负责刷新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 窄屏使用抽屉菜单；宽屏恢复用户手动展开
  useEffect(() => {
    let autoCollapsed = false;
    const sync = () => {
      const state = useAppStore.getState();
      const narrow = shouldAutoCollapseSidebar(window.innerWidth);
      setIsNarrow(narrow);
      if (narrow) {
        if (!state.collapsed) {
          state.toggleCollapse();
          autoCollapsed = true;
        }
      } else {
        setMobileOpen(false);
        if (autoCollapsed) {
          if (state.collapsed) state.toggleCollapse();
          autoCollapsed = false;
        }
      }
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    try {
      sessionStorage.removeItem(TABS_KEY);
    } catch {
      /* ignore */
    }
    navigate('/login');
  };

  /** 当前菜单路径（面包屑） */
  const breadcrumb = useMemo(() => {
    if (isHomePath(location.pathname)) return t('首页');
    const builtin = BUILTIN_TITLES[location.pathname];
    if (builtin) return t(builtin);
    const hit = flatMenus.find((m) => location.pathname.toLowerCase().endsWith(m.path.toLowerCase()) && m.path);
    if (!hit) return location.pathname;
    const names: string[] = [];
    const map = new Map(flatMenus.map((m) => [String(m.id), m]));
    let current: FlatMenuItem | undefined = hit;
    const visited = new Set<string>();
    while (current && !visited.has(String(current.id))) {
      visited.add(String(current.id));
      names.unshift(current.title || current.name);
      current = current.parentId != null ? map.get(String(current.parentId)) : undefined;
    }
    return names.join(' / ');
  }, [flatMenus, location.pathname, t]);

  /** 语言选项：站点锁定语言时隐藏切换入口 */
  const languageLocked = siteLanguage?.locked === true;
  const languageOptions = useMemo(() => {
    const allowed = siteLanguage?.options?.map((item) => item.name);
    if (!allowed?.length) return LANGUAGES;
    return LANGUAGES.filter((item) => allowed.some((name) => name.toLowerCase() === item.value.toLowerCase()));
  }, [siteLanguage]);

  const showMenuSearch = useAppStore((s) => s.site?.features?.menuSearch !== false);
  const currentLanguageLabel = LANGUAGES.find((item) => item.value === language)?.label ?? language;

  /** 租户切换：仅多租户用户可用 */
  const tenants = userInfo?.enableTenant ? userInfo.tenants ?? [] : [];

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* 侧边栏：宽屏常驻，窄屏为抽屉 */}
      {!isNarrow && (
        <aside className={cn('flex flex-col border-r bg-sidebar-background transition-all duration-200', collapsed ? 'w-16' : 'w-60')}>
          <Link to="/" className="flex h-14 items-center gap-2 border-b px-4">
            {logo ? <img src={logo} alt="" className="h-7 w-7 rounded object-contain" /> : null}
            {!collapsed && <span className="truncate text-base font-semibold">{siteName}</span>}
          </Link>
          <nav className="flex-1 overflow-y-auto py-2">
            <SidebarItems menus={menus} collapsed={collapsed} currentPath={location.pathname} onNavigate={(p) => navigate(p)} />
          </nav>
        </aside>
      )}
      {isNarrow && mobileOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 flex w-60 flex-col border-r bg-sidebar-background shadow-lg">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <span className="truncate text-lg font-semibold">{siteName}</span>
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)}>
                <PanelLeftClose className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 overflow-y-auto py-2">
              <SidebarItems menus={menus} collapsed={false} currentPath={location.pathname} onNavigate={(p) => navigate(p)} />
            </nav>
          </aside>
        </div>
      )}

      {/* 主区域 */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* 顶栏 */}
        <header className="flex h-14 items-center gap-2 border-b px-3 md:px-4">
          <Button variant="ghost" size="icon" onClick={() => (isNarrow ? setMobileOpen(true) : toggleCollapse())}>
            {!isNarrow && !collapsed ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </Button>

          <nav className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
            <Link to="/" className="hidden shrink-0 hover:text-foreground md:inline">
              {t('首页')}
            </Link>
            <ChevronRight className="hidden h-3 w-3 shrink-0 md:inline" />
            <span className="truncate text-foreground">{breadcrumb}</span>
          </nav>

          {showMenuSearch ? <MenuSearch /> : null}

          {/* 语言切换 */}
          {!languageLocked && languageOptions.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1" title={t('界面语言')} data-testid="language-switch">
                  <Globe2 className="h-4 w-4" />
                  <span className="hidden lg:inline">{currentLanguageLabel}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t('界面语言')}</DropdownMenuLabel>
                {languageOptions.map((item) => (
                  <DropdownMenuItem
                    key={item.value}
                    onClick={() => {
                      setLanguage(item.value);
                      // 服务端元数据文案随语言变化，整页刷新最稳妥
                      setTimeout(() => window.location.reload(), 50);
                    }}
                  >
                    <span className={cn(item.value === language && 'font-semibold')}>{item.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          <Button variant="ghost" size="icon" onClick={toggleDark} title={darkMode ? t('浅色模式') : t('深色模式')} data-testid="theme-toggle">
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          {/* 用户菜单 */}
          <div className="relative">
            <Button variant="ghost" size="sm" className="gap-2" onClick={() => setUserMenuOpen(!userMenuOpen)} data-testid="user-menu">
              <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-muted">
                {userInfo?.avatar ? <img src={userInfo.avatar} alt="" className="h-6 w-6 object-cover" /> : <User className="h-4 w-4" />}
              </span>
              <span className="hidden max-w-24 truncate sm:inline">{userInfo?.displayName ?? userInfo?.name ?? t('用户')}</span>
            </Button>
            {userMenuOpen && (
              <div className="absolute right-0 top-full z-50 mt-1 w-56 rounded-md border bg-popover p-1 shadow-md" onMouseLeave={() => setUserMenuOpen(false)}>
                <div className="px-2 py-1.5">
                  <p className="truncate text-sm font-medium">{userInfo?.displayName || userInfo?.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{userInfo?.roleName || t('用户')}</p>
                </div>
                <div className="my-1 h-px bg-border" />
                <button className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent" onClick={() => { setUserMenuOpen(false); navigate('/profile'); }}>
                  <User className="h-4 w-4" />{t('个人中心')}
                </button>
                <button className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent" onClick={() => { setUserMenuOpen(false); navigate('/profile/security'); }}>
                  <ShieldCheck className="h-4 w-4" />{t('安全中心')}
                </button>
                <button className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent" onClick={handleLogout} data-testid="logout">
                  <LogOut className="h-4 w-4" />{t('退出登录')}
                </button>
              </div>
            )}
          </div>

          {/* 租户切换 */}
          {tenants.length > 0 && (
            <select
              className="hidden h-8 max-w-36 rounded-md border border-input bg-background px-2 text-sm md:block"
              title={t('租户切换')}
              value={String(userInfo?.tenantId ?? 0)}
              onChange={(e) => void switchTenant(Number(e.target.value))}
            >
              {userInfo?.isSystemAdmin && <option value="0">{t('管理后台')}</option>}
              {tenants.map((tenant) => (
                <option key={tenant.id} value={String(tenant.id)}>
                  {tenant.name || tenant.code || tenant.id}
                </option>
              ))}
            </select>
          )}
        </header>

        {/* 标签页 */}
        {tabs.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1" data-testid="tabs">
            {tabs.map((tab) => (
              <span
                key={tab.id}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs',
                  tab.id === activeTabId ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
                )}
              >
                <button type="button" onClick={() => activateTab(tab)}>{tab.title}</button>
                {tab.closable ? (
                  <button
                    type="button"
                    data-testid="tab-close"
                    className="opacity-70 hover:opacity-100"
                    onClick={() => closeTabAndNavigate(tab.id)}
                    aria-label={t('关闭')}
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ))}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => closeOthers(activeTabId)}>
                {t('关闭其他')}
              </Button>
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={closeAll}>
                {t('关闭全部')}
              </Button>
            </div>
          </div>
        )}

        {/* 内容 */}
        <main className="flex-1 overflow-auto p-2 md:p-4">
          <Outlet />
        </main>
      </div>

      <AiAssistant />
    </div>
  );
}

/** 递归侧边栏 */
function SidebarItems({
  menus, collapsed, currentPath, onNavigate, depth = 0,
}: {
  menus: CubeMenuItem[];
  collapsed: boolean;
  currentPath: string;
  onNavigate: (url: string) => void;
  depth?: number;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});

  useEffect(() => {
    // 默认展开当前路径所在的分组
    const next: Record<number, boolean> = {};
    const walk = (list: CubeMenuItem[]): boolean => {
      let hit = false;
      for (const item of list) {
        const path = item.url?.startsWith('/') ? item.url : `/${item.url}`;
        if (item.children?.length && walk(item.children)) {
          next[item.id] = true;
          hit = true;
        } else if (path && currentPath.toLowerCase() === path.toLowerCase()) {
          hit = true;
        }
      }
      return hit;
    };
    walk(menus);
    if (Object.keys(next).length) setOpen((prev) => ({ ...next, ...prev }));
  }, [menus, currentPath]);

  return (
    <ul className="space-y-0.5">
      {menus.filter((m) => m.visible !== false).map((m) => {
        const hasChildren = m.children?.length > 0;
        const path = m.url?.startsWith('/') ? m.url : `/${m.url}`;
        const isActive = currentPath.toLowerCase() === path.toLowerCase();

        return (
          <li key={m.id}>
            <button
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent',
                isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
              )}
              style={depth > 0 ? { paddingLeft: `${0.75 + depth}rem` } : undefined}
              onClick={() => {
                if (hasChildren) setOpen((p) => ({ ...p, [m.id]: !p[m.id] }));
                else onNavigate(path);
              }}
              title={collapsed ? m.displayName : undefined}
            >
              <span className="flex-1 truncate text-left">{collapsed ? '' : m.displayName}</span>
              {hasChildren && !collapsed && (open[m.id] ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
            </button>
            {hasChildren && open[m.id] && (
              <SidebarItems menus={m.children} collapsed={collapsed} currentPath={currentPath} onNavigate={onNavigate} depth={depth + 1} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
