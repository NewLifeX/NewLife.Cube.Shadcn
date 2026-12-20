/**
 * 菜单 Store：菜单树扁平化、按路径匹配与模糊搜索（Ctrl+K）
 *
 * 拼音字段由后端 `/Cube/MenuTree` 按库中源文下发，隐藏菜单也参与搜索。
 */
import { create } from 'zustand';
import type { MenuItem } from '@newlifex/cube';

/** 扁平菜单项 */
export interface FlatMenuItem {
  id: string | number;
  name: string;
  /** 路由地址 */
  path: string;
  title?: string;
  /** 菜单备注（描述），用于列表页头右侧说明 */
  remark?: string;
  icon?: string;
  parentId?: string | number | null;
  visible?: boolean;
  /** 是否参与菜单搜索。仅显式 false 时排除；未下发按可搜索处理 */
  searchable?: boolean;
  newWindow?: boolean;
  /** 拼音全拼（后端计算，供菜单搜索） */
  pinYin?: string;
  /** 拼音首字母 */
  initials?: string;
  children?: FlatMenuItem[];
}

/** 树形菜单 → 扁平列表（保留隐藏菜单，供标签标题解析；导航按 visible 过滤） */
export function flattenMenu(tree: MenuItem[], parentId: string | number | null = null): FlatMenuItem[] {
  const result: FlatMenuItem[] = [];
  for (const item of tree) {
    const flat: FlatMenuItem = {
      id: item.id,
      name: item.name,
      path: item.url ?? '',
      title: item.displayName,
      remark: (item as MenuItem & { remark?: string }).remark,
      icon: item.icon,
      parentId,
      visible: item.visible,
      searchable: (item as MenuItem & { searchable?: boolean }).searchable,
      newWindow: item.newWindow,
      pinYin: item.pinYin,
      initials: item.initials,
    };
    result.push(flat);
    if (item.children?.length) {
      const kids = flattenMenu(item.children, item.id);
      if (kids.length) flat.children = kids;
      result.push(...kids);
    }
  }
  return result;
}

/**
 * 兼容历史菜单的站点根路径前缀：`~/Admin/User` 与 `/~/Admin/User` 都归一为 `/Admin/User`。
 * 查询串与哈希保持不变，供路由跳转继续使用。
 *
 * @param url 菜单或快捷入口地址
 * @returns 去掉历史 `~/` 前缀后的地址
 */
export function normalizeLegacyUrl(url?: string | null): string {
  const raw = (url ?? '').trim().replace(/\\/g, '/');
  if (!raw || /^(?:https?:)?\/\//i.test(raw)) return raw;

  const cut = raw.search(/[?#]/);
  let path = cut >= 0 ? raw.slice(0, cut) : raw;
  const suffix = cut >= 0 ? raw.slice(cut) : '';
  path = path.replace(/\/{2,}/g, '/');
  if (path.startsWith('/~/')) path = path.slice(2);
  else if (path.startsWith('~/')) path = path.slice(1);
  return path + suffix;
}

/**
 * 路径归一：去查询串/哈希、反斜杠、重复斜杠与结尾斜杠（保留根路径）。
 *
 * Cube 历史菜单可能保存 `~/Admin/User` 站点相对地址，后端 WebHelper/MenuHelper
 * 同样按站点根处理；归一后与前端路由 `/Admin/User` 一致，不能作为无效菜单排除。
 */
export function normalizeMenuPath(path?: string | null): string {
  const clean = normalizeLegacyUrl(path).split(/[?#]/)[0]!;
  return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
}

/** 菜单是否可访问（空地址、站点根 ~ / ~/ 不参与页面匹配） */
function isPageMenu(menu: FlatMenuItem): boolean {
  const path = normalizeMenuPath(menu.path);
  return !!path && path !== '/' && path !== '~';
}

/** 是否为分组菜单（存在子菜单）；分组只允许精确命中，不参与页头兜底 */
function isGroupMenu(menu: FlatMenuItem): boolean {
  return !!menu.children?.length;
}

/**
 * 页面路径匹配菜单。
 *
 * 精确 URL 优先；精确匹配内部可见菜单优先、隐藏菜单兜底。
 * 无精确项时仅在叶子菜单中按后缀或前缀匹配，取最长路径，避免短路径抢先命中。
 * 分组菜单只允许精确命中，避免 `/Admin` 分组抢占不存在的 `/Admin/Ghost` 页头。
 *
 * @param menus 扁平菜单
 * @param path 当前页面路径
 * @returns 命中的菜单；无匹配返回 undefined
 */
export function findMenuByPath(menus: FlatMenuItem[] | undefined, path: string): FlatMenuItem | undefined {
  const target = normalizeMenuPath(path).toLowerCase();
  if (!target || !menus?.length) return undefined;

  const candidates = menus
    .map((menu, index) => ({ menu, index, path: normalizeMenuPath(menu.path).toLowerCase() }))
    .filter((item) => isPageMenu(item.menu));

  const exact = candidates.filter((item) => item.path === target);
  if (exact.length) return (exact.find((item) => item.menu.visible !== false) ?? exact[0])!.menu;

  const loose = candidates
    .filter((item) => !isGroupMenu(item.menu))
    .map((item) => ({
      ...item,
      // 后缀与前缀同级；后续按路径长度降序，短路径不会抢占长路径
      loose: target.endsWith(item.path) || target.startsWith(`${item.path}/`),
    }))
    .filter((item) => item.loose);
  loose.sort(
    (a, b) =>
      b.path.length - a.path.length ||
      Number(b.menu.visible !== false) - Number(a.menu.visible !== false) ||
      a.index - b.index,
  );
  return loose[0]?.menu;
}

/** 列表页头信息：左侧菜单显示名，右侧菜单备注 */
export interface ListHeaderInfo {
  /** 左侧标题；菜单不存在或名称为纯空白时回退 fallbackTitle */
  title: string;
  /** 右侧备注；不存在或纯空白时为空字符串 */
  remark: string;
  /** 命中的菜单 */
  menu?: FlatMenuItem;
}

/**
 * 解析列表页头标题与备注。
 *
 * @param menus 扁平菜单
 * @param path 当前页面路径
 * @param fallbackTitle 菜单不可用时的回退标题（实体显示名或路径末段）
 */
export function resolveListHeader(
  menus: FlatMenuItem[] | undefined,
  path: string,
  fallbackTitle = '',
): ListHeaderInfo {
  const menu = findMenuByPath(menus, path);
  const title = (menu?.title || '').trim() || (menu?.name || '').trim() || fallbackTitle.trim();
  const remark = (menu?.remark || '').trim();
  return { title, remark, menu };
}

/** 按路径解析菜单标题 */
export function resolveMenuTitle(menus: FlatMenuItem[], path: string, fallback = ''): string {
  const m = findMenuByPath(menus, path);
  return m?.title || m?.name || fallback;
}

/** 菜单搜索结果 */
export interface MenuSearchResult {
  menu: FlatMenuItem;
  path: string;
}

/** 关键词切分：忽略大小写，空白分隔 */
export function getSearchTokens(keyword?: string): string[] {
  return (keyword ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

/** 是否可导航：隐藏菜单仍可被搜索打开，仅过滤区域根（~）、无路径分类节点与显式 searchable=false */
function isSearchable(menu: FlatMenuItem): boolean {
  // 控制器显式 Menu(Searchable = false)：页面只能从业务入口进入，不参与菜单搜索；未下发的隐藏菜单沿用原行为
  if (menu.searchable === false) return false;

  const path = normalizeMenuPath(menu.path);
  return !!path && path !== '~' && path !== '/';
}

/** 沿 parentId 回溯出显示名路径与拼音 */
function getMenuPathInfo(map: Map<string, FlatMenuItem>, menu: FlatMenuItem) {
  const names: string[] = [];
  const pinyins: string[] = [];
  const initials: string[] = [];
  const visited = new Set<string>();
  let current: FlatMenuItem | undefined = menu;

  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    if (current.title || current.name) names.unshift(current.title || current.name);
    if (current.pinYin) pinyins.unshift(current.pinYin);
    if (current.initials) initials.unshift(current.initials);
    current = current.parentId != null ? map.get(String(current.parentId)) : undefined;
  }

  return { path: names.join(' › '), pinYin: pinyins.join(' '), initials: initials.join(' ') };
}

/**
 * 获取菜单完整层级路径
 *
 * @param menus 扁铺菜单
 * @param menu 当前菜单
 * @returns 层级路径，如 `系统管理 › 用户`
 */
export function getMenuPath(menus: FlatMenuItem[], menu: FlatMenuItem): string {
  return getMenuPathInfo(new Map(menus.map((item) => [String(item.id), item])), menu).path;
}

/** 匹配优先级：0 完全相同 … 9 其它 */
function scoreMenu(menu: FlatMenuItem, keyword: string, pathInfo: { path: string; pinYin: string; initials: string }): number {
  const title = (menu.title || '').toLowerCase();
  const name = (menu.name || '').toLowerCase();
  const path = (menu.path || '').toLowerCase();
  const initials = (menu.initials || '').toLowerCase();
  const pinyin = (menu.pinYin || '').toLowerCase();
  const pathPy = pathInfo.pinYin.toLowerCase();
  const pathIni = pathInfo.initials.toLowerCase();

  if (title === keyword) return 0;
  if (title.startsWith(keyword)) return 1;
  if (initials.startsWith(keyword)) return 2;
  if (pinyin.startsWith(keyword)) return 3;
  if (name.startsWith(keyword)) return 4;
  if (title.includes(keyword)) return 5;
  if (name.includes(keyword)) return 6;
  if (pathIni.startsWith(keyword) || pathPy.startsWith(keyword)) return 7;
  if (path.includes(keyword)) return 8;
  return 9;
}

/**
 * 菜单模糊搜索
 *
 * 空格分隔多关键字时要求全部命中；显示名、菜单名、地址、拼音与父级路径任一命中即可。
 *
 * @param menus 扁平菜单
 * @param keyword 搜索关键字
 * @param limit 最大返回条数
 */
export function searchMenus(menus: FlatMenuItem[] | undefined, keyword: string, limit = 10): MenuSearchResult[] {
  const tokens = getSearchTokens(keyword);
  if (!tokens.length || !menus?.length) return [];

  const pathMap = new Map(menus.map((item) => [String(item.id), item]));
  const candidates: { menu: FlatMenuItem; info: ReturnType<typeof getMenuPathInfo> }[] = [];
  for (const menu of menus) {
    if (!isSearchable(menu)) continue;
    const info = getMenuPathInfo(pathMap, menu);
    const haystack = [menu.title, menu.name, menu.path, menu.pinYin, menu.initials, info.path, info.pinYin, info.initials]
      .join(' ')
      .toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    candidates.push({ menu, info });
  }

  const first = tokens[0] ?? '';
  candidates.sort((a, b) => {
    const scoreA = scoreMenu(a.menu, first, a.info);
    const scoreB = scoreMenu(b.menu, first, b.info);
    return scoreA !== scoreB ? scoreA - scoreB : a.info.path.length - b.info.path.length;
  });

  return candidates.slice(0, limit).map(({ menu, info }) => ({ menu, path: info.path }));
}

interface MenuState {
  flatMenus: FlatMenuItem[];
  setMenus: (menus: MenuItem[]) => void;
  findMenu: (path: string) => FlatMenuItem | undefined;
  resolveTitle: (path: string, fallback?: string) => string;
  reset: () => void;
}

export const useMenuStore = create<MenuState>((set, get) => ({
  flatMenus: [],

  setMenus: (menus) => set({ flatMenus: flattenMenu(menus) }),

  findMenu: (path) => findMenuByPath(get().flatMenus, path),

  resolveTitle: (path, fallback = '') => resolveMenuTitle(get().flatMenus, path, fallback),

  reset: () => set({ flatMenus: [] }),
}));

export default useMenuStore;
