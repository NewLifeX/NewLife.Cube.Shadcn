/**
 * 主布局（B-01/B-02/B-03/B-05/B-07/B-09/B-10）
 *
 * - 侧边 / 顶部两种布局，侧边可折叠；窄屏抽屉
 * - 菜单权限过滤、visible、newWindow、图标映射、当前高亮、面包屑
 * - 顶栏：菜单搜索（Ctrl K）、通知铃铛、语言、主题、租户、用户菜单
 * - 多标签：打开/切换/关闭；右键目标标签可刷新/关闭当前/关闭其他/关闭全部；首页不可关；sessionStorage 恢复
 * - AI 助手全局挂载（按站点开关显示）
 */
import {
  useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent,
} from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Bell, Building2, ChevronDown, ChevronRight, Globe2, LayoutDashboard, LogOut, Moon, PanelLeft, PanelLeftClose, Settings2,
  ShieldCheck, Sun, User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAppStore, useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { normalizeLegacyUrl, useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { resolveMenuIcon } from '@/lib/icons';
import MenuSearch from '@/components/MenuSearch';
import NotifyBell from '@/components/notify/NotifyBell';
import UserNav from '@/components/UserNav';
import AiAssistant from '@/components/ai/AiAssistant';
import TabContextMenu, { type TabMenuRequest } from '@/components/TabContextMenu';
import api from '@/api';
import { LANGUAGES } from '@/lib/i18n';
import { toast } from '@/lib/toast';
import { builtinTitleKey, resolveTabTitle } from '@/lib/tabTitles';
import type { TabMenuAction } from '@/lib/tabMenu';
import { isTenantSwitchBusy, isUnauthorizedError, tenantErrorMessage } from '@/lib/tenants';
import { matchAdminUserPath } from '@/lib/userNav';
import {
  closeAllTabs, closeOtherTabs, closeTab, createTab, isHomePath, openTab, shouldAutoCollapseSidebar, type TabItem,
} from '@newlifex/cube';
import type { MenuItem as CubeMenuItem } from '@newlifex/cube';

const TABS_KEY = 'cube-shadcn-tabs';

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

/** 路径归一：去掉结尾斜杠与查询串 */
function normalizePath(path: string): string {
  const clean = normalizeLegacyUrl(path).split('?')[0]!.split('#')[0]!;
  return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
}

/** 当前路径是否命中菜单（自身或后代） */
function isMenuActive(current: string, target: string): boolean {
  const now = normalizePath(current).toLowerCase();
  const path = normalizePath(target).toLowerCase();
  return !!path && (now === path || now.startsWith(`${path}/`));
}

/** 分组是否包含当前路径 */
function hasActiveChild(menu: CubeMenuItem, current: string): boolean {
  if (isMenuActive(current, menu.url ?? '')) return true;
  return (menu.children ?? []).some((child) => hasActiveChild(child, current));
}

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const {
    collapsed, toggleCollapse, darkMode, toggleDark, siteName, logo, setSite, language, setLanguage, siteLanguage, layout, setLayout,
  } = useAppStore();
  const { userInfo, fetchUserInfo, logout, switchTenant, switchingTenantId } = useUserStore();

  const [menus, setMenus] = useState<CubeMenuItem[]>([]);
  const setFlatMenus = useMenuStore((s) => s.setMenus);
  const flatMenus = useMenuStore((s) => s.flatMenus);

  // --- 多标签页 ---
  const [tabs, setTabs] = useState<TabItem[]>(() => loadTabs());
  const [activeTabId, setActiveTabId] = useState('');
  const [tabMenu, setTabMenu] = useState<TabMenuRequest | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [pendingRefresh, setPendingRefresh] = useState('');

  useEffect(() => {
    const isHome = isHomePath(location.pathname);
    // 根路径会被重定向到 /home，统一按首页建标签，避免出现两个“首页”
    const path = location.pathname === '/' ? '/home' : location.pathname;
    const title = resolveTabTitle(path, flatMenus, t, path);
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

  // 菜单加载完成和切换界面语言后，非激活标签也要同步标题；旧会话恢复的
  // 菜单名或内部标题不能继续显示过期文案。
  useEffect(() => {
    setTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        const title = resolveTabTitle(tab.path, flatMenus, t, tab.title);
        if (title === tab.title) return tab;
        changed = true;
        return { ...tab, title };
      });
      if (!changed) return prev;
      saveTabs(next);
      return next;
    });
  }, [flatMenus, t]);

  const activateTab = (tab: TabItem) => {
    if (tab.id === activeTabId) return;
    setPendingRefresh('');
    navigate(tab.fullPath);
  };

  const closeTabAndNavigate = (id: string) => {
    setPendingRefresh('');
    const result = closeTab(tabs, id, activeTabId);
    if (result.tabs.length === tabs.length) return;
    setTabs(result.tabs);
    saveTabs(result.tabs);
    if (result.nextActiveId) {
      setActiveTabId(result.nextActiveId);
      const next = result.tabs.find((item) => item.id === result.nextActiveId);
      if (next) navigate(next.fullPath);
    }
  };

  const closeAll = () => {
    setPendingRefresh('');
    const remaining = closeAllTabs(tabs);
    if (remaining.length === tabs.length) return;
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

  const closeOthersAndNavigate = (id: string) => {
    setPendingRefresh('');
    const remaining = closeOtherTabs(tabs, id);
    if (remaining.length === tabs.length) return;
    setTabs(remaining);
    saveTabs(remaining);
    const target = remaining.find((tab) => tab.id === id);
    if (target && target.id !== activeTabId) {
      setActiveTabId(target.id);
      navigate(target.fullPath);
    }
  };

  // 刷新目标标签：等路由切到目标后再重建内容，避免先重建旧页面再跳转。
  useEffect(() => {
    if (!pendingRefresh || activeTabId !== pendingRefresh) return;
    setPendingRefresh('');
    setRefreshVersion((value) => value + 1);
  }, [pendingRefresh, activeTabId]);

  const openTabMenu = (event: ReactMouseEvent | ReactKeyboardEvent, tab: TabItem) => {
    event.preventDefault();
    event.stopPropagation();
    let x = 0;
    let y = 0;
    if (event.type === 'contextmenu' && 'clientX' in event) {
      x = event.clientX;
      y = event.clientY;
    } else {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      x = rect.left + 4;
      y = rect.bottom;
    }
    setTabMenu({ tabId: tab.id, x, y });
  };

  const closeTabMenu = useCallback(() => setTabMenu(null), []);

  const handleTabMenuAction = (action: TabMenuAction, tab: TabItem) => {
    if (action === 'refresh') {
      if (tab.id !== activeTabId) navigate(tab.fullPath);
      setPendingRefresh(tab.id);
      return;
    }
    if (action === 'close') {
      closeTabAndNavigate(tab.id);
      return;
    }
    if (action === 'closeOthers') {
      closeOthersAndNavigate(tab.id);
      return;
    }
    closeAll();
  };

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLSpanElement>, tab: TabItem) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      openTabMenu(event, tab);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activateTab(tab);
    }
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
    api.site
      .getSite()
      .then((res) => {
        if (res.data) setSite(res.data);
      })
      .catch(() => {});
    // 登录后读取 Shadcn 皮肤默认主题：仅用户未主动选择主题时生效，失败静默回退
    void useAppStore.getState().fetchSkinSetting();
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

  /** 面包屑：从扁平菜单回溯父级 */
  const breadcrumb = useMemo(() => {
    const path = normalizePath(location.pathname);
    if (isHomePath(path)) return [{ title: t('首页'), path: '/home' }];
    const builtin = builtinTitleKey(path);
    if (builtin) return [{ title: t(builtin), path }];
    const hit = flatMenus.find((m) => normalizePath(m.path).toLowerCase() === path.toLowerCase())
      ?? flatMenus.find((m) => isMenuActive(path, m.path) && m.path);
    if (!hit) return [{ title: path, path }];
    const names: FlatMenuItem[] = [];
    const map = new Map(flatMenus.map((m) => [String(m.id), m]));
    let current: FlatMenuItem | undefined = hit;
    const visited = new Set<string>();
    while (current && !visited.has(String(current.id))) {
      visited.add(String(current.id));
      names.unshift(current);
      current = current.parentId != null ? map.get(String(current.parentId)) : undefined;
    }
    return names.map((item) => ({ title: item.title || item.name, path: item.path }));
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

  /** 租户切换：仅多租户用户可用。仅系统管理员在 /Auth/Info.tenants 为空但身处租户内（进入非成员租户）时仍显示，以便看到当前租户并返回；普通用户保持原行为 */
  const tenants = userInfo?.enableTenant ? userInfo.tenants ?? [] : [];
  // 系统管理员进入本人非成员租户时，可切换列表没有当前租户，补一项避免下拉误显示为“管理后台”（仅管理员）
  const currentTenantId = userInfo?.tenantId ?? 0;
  const extraCurrentTenant = userInfo?.enableTenant && userInfo.isSystemAdmin === true && currentTenantId > 0 && !tenants.some((tenant) => tenant.id === currentTenantId)
    ? userInfo?.tenantName || userInfo?.tenantCode || `#${currentTenantId}`
    : '';
  const showTenantSwitch = userInfo?.isSystemAdmin === true
    // 管理员始终可返回管理后台（tenantId=0），所以有可切换项或身处非成员租户时显示
    ? tenants.length > 0 || extraCurrentTenant !== ''
    // 普通用户只有存在“当前以外”的可切换租户才显示；仅当前项或为空时保持原行为不显示
    : tenants.some((tenant) => tenant.id !== currentTenantId);

  /** 切换租户：失败时用后端真实消息提示一次；401 保持全局未授权处理；已有切换在进行时静默忽略 */
  const handleSwitchTenant = async (tenantId: number) => {
    try {
      await switchTenant(tenantId);
    } catch (err) {
      if (isTenantSwitchBusy(err) || isUnauthorizedError(err)) return;
      toast.error(tenantErrorMessage(err, t('切换租户失败')));
    }
  };

  /** 菜单点击：newWindow 走新窗口，其余 SPA 跳转 */
  const goMenu = (menu: CubeMenuItem) => {
    const normalized = normalizeLegacyUrl(menu.url);
    const path = normalized && !normalized.startsWith('/') ? `/${normalized}` : normalized || '/';
    if (menu.newWindow) window.open(path, '_blank', 'noopener');
    else navigate(path);
  };

  const sidebarVisible = layout === 'side' && !isNarrow;

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* 侧边栏：宽屏常驻，窄屏为抽屉 */}
      {sidebarVisible && (
        <aside className={cn('flex flex-col border-r bg-sidebar-background transition-all duration-200', collapsed ? 'w-16' : 'w-60')}>
          <Link to="/" className="flex h-14 items-center gap-2 border-b px-4">
            {logo ? <img src={logo} alt="" className="h-7 w-7 shrink-0 rounded object-contain" /> : <LayoutDashboard className="h-5 w-5 shrink-0" />}
            {!collapsed && <span className="truncate text-base font-semibold">{siteName}</span>}
          </Link>
          <nav className="flex-1 overflow-y-auto py-2" aria-label={t('主导航')}>
            <SidebarItems menus={menus} collapsed={collapsed} currentPath={location.pathname} onNavigate={goMenu} />
          </nav>
        </aside>
      )}
      {isNarrow && mobileOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 flex w-64 max-w-[85vw] flex-col border-r bg-sidebar-background shadow-lg">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <span className="truncate text-lg font-semibold">{siteName}</span>
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label={t('关闭菜单')}>
                <PanelLeftClose className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 overflow-y-auto py-2" aria-label={t('主导航')}>
              <SidebarItems menus={menus} collapsed={false} currentPath={location.pathname} onNavigate={(menu) => { setMobileOpen(false); goMenu(menu); }} />
            </nav>
          </aside>
        </div>
      )}

      {/* 主区域 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 顶栏 */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 md:px-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => (isNarrow ? setMobileOpen(true) : toggleCollapse())}
            aria-label={t('折叠侧栏')}
            className={cn(layout === 'top' && !isNarrow && 'hidden')}
          >
            {!isNarrow && !collapsed ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </Button>

          {layout === 'top' && !isNarrow ? (
            <div className="flex min-w-0 items-center gap-2">
              <Link to="/" className="flex shrink-0 items-center gap-2">
                {logo ? <img src={logo} alt="" className="h-7 w-7 rounded object-contain" /> : <LayoutDashboard className="h-5 w-5" />}
                <span className="hidden max-w-40 truncate text-sm font-semibold lg:inline">{siteName}</span>
              </Link>
              <TopMenus menus={menus} currentPath={location.pathname} onNavigate={goMenu} />
            </div>
          ) : (
            <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-sm text-muted-foreground" aria-label={t('面包屑')}>
              {breadcrumb.map((item, index) => (
                <span key={`${item.path}-${index}`} className="flex min-w-0 items-center gap-1">
                  {index > 0 ? <ChevronRight className="h-3 w-3 shrink-0" /> : null}
                  {index === breadcrumb.length - 1 ? (
                    <span className="truncate text-foreground">{item.title}</span>
                  ) : (
                    <Link to={item.path || '/home'} className="max-w-40 truncate hover:text-foreground">{item.title}</Link>
                  )}
                </span>
              ))}
            </nav>
          )}

          <div className="flex flex-1 items-center justify-end gap-1">
            {showMenuSearch ? <MenuSearch /> : null}

            <NotifyBell />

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

            {/* 主题与布局 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" title={t('主题与布局')} data-testid="theme-toggle">
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t('外观')}</DropdownMenuLabel>
                <DropdownMenuItem onClick={toggleDark}>
                  {darkMode ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}
                  {darkMode ? t('浅色模式') : t('深色模式')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{t('布局')}</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setLayout('side')}>
                  <PanelLeft className="mr-2 h-4 w-4" />{t('侧边导航')}
                  {layout === 'side' ? <span className="ml-auto text-xs text-muted-foreground">✓</span> : null}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLayout('top')}>
                  <LayoutDashboard className="mr-2 h-4 w-4" />{t('顶部导航')}
                  {layout === 'top' ? <span className="ml-auto text-xs text-muted-foreground">✓</span> : null}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* 租户切换 */}
            {showTenantSwitch && (
              <select
                className="hidden h-8 max-w-32 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60 lg:block"
                title={t('租户切换')}
                data-testid="tenant-switch"
                value={String(currentTenantId)}
                disabled={switchingTenantId !== null}
                onChange={(e) => void handleSwitchTenant(Number(e.target.value))}
              >
                {userInfo?.isSystemAdmin && <option value="0">{t('管理后台')}</option>}
                {extraCurrentTenant && <option value={String(currentTenantId)}>{extraCurrentTenant}</option>}
                {tenants.map((tenant) => (
                  <option key={tenant.id} value={String(tenant.id)}>
                    {tenant.name || tenant.code || tenant.id}
                  </option>
                ))}
              </select>
            )}

            {/* 用户区 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2" data-testid="user-menu">
                  <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-muted">
                    {userInfo?.avatar ? <img src={userInfo.avatar} alt="" className="h-6 w-6 object-cover" /> : <User className="h-4 w-4" />}
                  </span>
                  <span className="hidden max-w-24 truncate sm:inline">{userInfo?.displayName ?? userInfo?.name ?? t('用户')}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-muted">
                    {userInfo?.avatar ? <img src={userInfo.avatar} alt="" className="h-8 w-8 object-cover" /> : <User className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{userInfo?.displayName || userInfo?.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{userInfo?.roleName ? t(userInfo.roleName) : t('用户')}</span>
                  </span>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/home')}>
                  <LayoutDashboard className="mr-2 h-4 w-4" />{t('工作台')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/profile')}>
                  <User className="mr-2 h-4 w-4" />{t('个人中心')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/profile/security')}>
                  <ShieldCheck className="mr-2 h-4 w-4" />{t('安全中心')}
                </DropdownMenuItem>
                {userInfo?.enableTenant ? (
                  <DropdownMenuItem onClick={() => navigate('/profile/tenants')} data-testid="menu-my-tenants">
                    <Building2 className="mr-2 h-4 w-4" />{t('我的租户')}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => navigate('/notify')}>
                  <Bell className="mr-2 h-4 w-4" />{t('消息中心')}
                </DropdownMenuItem>
                {userInfo?.isSystemAdmin ? (
                  <DropdownMenuItem onClick={() => navigate('/admin/settings')}>
                    <Settings2 className="mr-2 h-4 w-4" />{t('设置中心')}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void handleLogout()} data-testid="logout">
                  <LogOut className="mr-2 h-4 w-4" />{t('退出登录')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* 顶部布局：面包屑独立一行 */}
        {layout === 'top' && !isNarrow ? (
          <div className="flex items-center gap-1 border-b px-3 py-1 text-xs text-muted-foreground" aria-label={t('面包屑')}>
            {breadcrumb.map((item, index) => (
              <span key={`${item.path}-${index}`} className="flex min-w-0 items-center gap-1">
                {index > 0 ? <ChevronRight className="h-3 w-3 shrink-0" /> : null}
                {index === breadcrumb.length - 1 ? (
                  <span className="truncate text-foreground">{item.title}</span>
                ) : (
                  <Link to={item.path || '/home'} className="max-w-40 truncate hover:text-foreground">{item.title}</Link>
                )}
              </span>
            ))}
          </div>
        ) : null}

        {/* 标签页 */}
        {tabs.length > 0 && (
          <div
            className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1"
            data-testid="tabs"
            role="tablist"
            aria-label={t('标签页')}
          >
            {tabs.map((tab) => (
              <span
                key={tab.id}
                role="tab"
                tabIndex={0}
                aria-selected={tab.id === activeTabId}
                aria-haspopup="menu"
                data-testid="tab"
                data-tab-id={tab.id}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs outline-none',
                  tab.id === activeTabId ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
                  'focus-visible:ring-2 focus-visible:ring-ring',
                )}
                onClick={() => activateTab(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, tab)}
                onContextMenu={(event) => openTabMenu(event, tab)}
              >
                <span className="max-w-40 truncate">{tab.title}</span>
                {tab.closable ? (
                  <button
                    type="button"
                    data-testid="tab-close"
                    className="opacity-70 hover:opacity-100"
                    onClick={(event) => {
                      event.stopPropagation();
                      closeTabAndNavigate(tab.id);
                    }}
                    aria-label={t('关闭')}
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        )}

        {/* 内容：2K/4K 居中限宽，手机内边距收窄 */}
        <main className="flex-1 overflow-auto p-2 md:p-4">
          <div key={refreshVersion} className="mx-auto w-full max-w-[1680px] 2xl:max-w-[1800px]">
            {matchAdminUserPath(location.pathname) ? <UserNav /> : null}
            <Outlet />
          </div>
        </main>
      </div>

      <AiAssistant />
      <TabContextMenu tabs={tabs} request={tabMenu} onClose={closeTabMenu} onAction={handleTabMenuAction} />
    </div>
  );
}

/** 顶部导航：一级菜单 + 子菜单下拉 */
function TopMenus({
  menus, currentPath, onNavigate,
}: {
  menus: CubeMenuItem[];
  currentPath: string;
  onNavigate: (menu: CubeMenuItem) => void;
}) {
  return (
    <nav className="flex min-w-0 items-center gap-0.5 overflow-x-auto" aria-label="top-nav">
      {menus.filter((menu) => menu.visible !== false).map((menu) => {
        const Icon = resolveMenuIcon(menu.icon, menu.name);
        const children = (menu.children ?? []).filter((child) => child.visible !== false);
        const active = hasActiveChild(menu, currentPath);
        if (children.length) {
          return (
            <DropdownMenu key={menu.id}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className={cn('gap-1', active && 'bg-accent text-accent-foreground')}>
                  <Icon className="h-4 w-4" />
                  <span className="max-w-28 truncate">{menu.displayName}</span>
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {children.map((child) => (
                  <DropdownMenuItem key={child.id} onClick={() => onNavigate(child)}>
                    <span className={cn('truncate', isMenuActive(currentPath, child.url ?? '') && 'font-semibold')}>{child.displayName}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        }
        return (
          <Button key={menu.id} variant="ghost" size="sm" className={cn('gap-1', active && 'bg-accent text-accent-foreground')} onClick={() => onNavigate(menu)}>
            <Icon className="h-4 w-4" />
            <span className="max-w-28 truncate">{menu.displayName}</span>
          </Button>
        );
      })}
    </nav>
  );
}

/** 递归侧边栏 */
function SidebarItems({
  menus, collapsed, currentPath, onNavigate, depth = 0,
}: {
  menus: CubeMenuItem[];
  collapsed: boolean;
  currentPath: string;
  onNavigate: (menu: CubeMenuItem) => void;
  depth?: number;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});

  useEffect(() => {
    // 默认展开当前路径所在的分组
    const next: Record<number, boolean> = {};
    const walk = (list: CubeMenuItem[]): boolean => {
      let hit = false;
      for (const item of list) {
        if (item.children?.length && walk(item.children)) {
          next[item.id] = true;
          hit = true;
        } else if (isMenuActive(currentPath, item.url ?? '')) {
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
        const hasChildren = (m.children?.length ?? 0) > 0;
        const active = hasActiveChild(m, currentPath);
        const Icon = resolveMenuIcon(m.icon, m.name);

        return (
          <li key={m.id}>
            <button
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent',
                active && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
                collapsed && 'justify-center px-0',
              )}
              style={depth > 0 && !collapsed ? { paddingLeft: `${0.75 + depth}rem` } : undefined}
              onClick={() => {
                if (hasChildren) setOpen((p) => ({ ...p, [m.id]: !p[m.id] }));
                else onNavigate(m);
              }}
              title={collapsed ? m.displayName : undefined}
              aria-expanded={hasChildren ? !!open[m.id] : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="flex-1 truncate text-left">{m.displayName}</span>}
              {hasChildren && !collapsed && (open[m.id] ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
            </button>
            {hasChildren && open[m.id] && !collapsed && (
              <SidebarItems menus={m.children} collapsed={collapsed} currentPath={currentPath} onNavigate={onNavigate} depth={depth + 1} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
