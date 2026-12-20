/**
 * 标签页标题解析。
 *
 * 菜单异步加载或界面语言变化后，后台标签的标题也必须重算；旧会话恢复的标签
 * 不能用过期的菜单名，也不能退成 `/Admin/Role` 这类路径。
 */
import { isHomePath } from '@newlifex/cube';
import { findMenuByPath, normalizeMenuPath, type FlatMenuItem } from '@/stores/menu';

/** 内置路由的标题词条键（与菜单树无关的固定页面） */
export const BUILTIN_TITLE_KEYS: Record<string, string> = {
  '/home': '首页',
  '/profile': '个人中心',
  '/profile/security': '安全中心',
  '/profile/tenants': '我的租户',
  '/notify': '消息中心',
  '/admin/role-permission': '角色权限',
  '/admin/user-roles': '用户角色',
  '/admin/settings': '设置中心',
  '/admin/files': '文件管理',
  '/admin/ops': '运维工具',
};

/** 路径命中的内置标题词条键；无匹配返回 undefined */
export function builtinTitleKey(path?: string | null): string | undefined {
  const clean = normalizeMenuPath(path);
  return BUILTIN_TITLE_KEYS[clean] ?? BUILTIN_TITLE_KEYS[clean.toLowerCase()];
}

/**
 * 解析标签标题：首页/内置页优先词条，其次菜单显示名，最后保留旧标题或路径。
 *
 * @param path 标签路径（可含 query/hash）
 * @param menus 扁平菜单
 * @param t 界面翻译函数
 * @param fallback 菜单暂未加载时保留的旧标题
 * @returns 当前语言下的稳定标题
 */
export function resolveTabTitle(
  path: string,
  menus: FlatMenuItem[],
  t: (text: string) => string,
  fallback = '',
): string {
  const clean = normalizeMenuPath(path);
  if (isHomePath(clean)) return t('首页');

  const builtin = builtinTitleKey(clean);
  if (builtin) return t(builtin);

  const menu = findMenuByPath(menus, clean);
  const title = (menu?.title || menu?.name || '').trim();
  return title || fallback || clean || path;
}
