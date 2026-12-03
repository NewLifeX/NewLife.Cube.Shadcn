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
  icon?: string;
  parentId?: string | number | null;
  visible?: boolean;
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
      icon: item.icon,
      parentId,
      visible: item.visible,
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

/** 按路径匹配菜单（大小写不敏感，endsWith） */
function matchMenu(menus: FlatMenuItem[], path: string): FlatMenuItem | undefined {
  const lower = (path || '').toLowerCase();
  if (!lower) return undefined;
  return menus.find((m) => m.path && lower.endsWith(m.path.toLowerCase()));
}

/** 按路径解析菜单标题 */
export function resolveMenuTitle(menus: FlatMenuItem[], path: string, fallback = ''): string {
  const m = matchMenu(menus, path);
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

/** 是否可导航：隐藏菜单仍可被搜索打开，仅过滤区域根（~）与无路径分类节点 */
function isSearchable(menu: FlatMenuItem): boolean {
  const path = menu.path;
  return !!path && path !== '~' && !path.startsWith('~/');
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

  findMenu: (path) => matchMenu(get().flatMenus, path),

  resolveTitle: (path, fallback = '') => resolveMenuTitle(get().flatMenus, path, fallback),

  reset: () => set({ flatMenus: [] }),
}));

export default useMenuStore;
