/**
 * 用户导航（UserNav）上下文判定与链接生成。
 *
 * 纯函数：不发起请求、不读写存储；只根据路由、查询串与用户信息回答“当前是否显示、显示哪组、哪项激活”。
 */

export type UserNavContext = 'self' | 'admin';

export type UserNavIcon = 'user' | 'shield' | 'building' | 'link' | 'key' | 'globe' | 'log' | 'bell';

/** 判定用户导航只需要用户信息上的两个开关 */
export interface UserNavUser {
  isSystemAdmin?: boolean;
  enableTenant?: boolean;
}

export interface UserNavInput {
  /** 当前路由 pathname（不含查询串） */
  path: string;
  /** 当前路由 params；含 id 时优先于查询串 */
  params?: Record<string, unknown>;
  /** 当前路由 query（URLSearchParams 已转成普通对象） */
  query?: Record<string, unknown>;
  /** 当前登录用户信息；null/undefined 表示尚未加载 */
  user?: UserNavUser | null;
}

export interface UserNavItem {
  key: string;
  labelKey: string;
  icon: UserNavIcon;
  /** React Router Link 的站内地址：只携带目标 id 与该页固定参数 */
  to: string;
  active: boolean;
}

export interface UserNavState {
  context: UserNavContext;
  targetId: number | null;
  activeKey: string;
  items: UserNavItem[];
}

interface SelfItemDef {
  key: string;
  path: string;
  labelKey: string;
  icon: UserNavIcon;
}

const SELF_ITEMS: SelfItemDef[] = [
  { key: 'profile', path: '/profile', labelKey: '资料', icon: 'user' },
  { key: 'security', path: '/profile/security', labelKey: '账号安全', icon: 'shield' },
  { key: 'tenants', path: '/profile/tenants', labelKey: '我的租户', icon: 'building' },
];

type AdminKind = 'detail' | 'edit' | 'connects' | 'token' | 'oauth' | 'log' | 'notify';

const ADMIN_MAP: Record<string, AdminKind> = {
  '/admin/user/detail': 'detail',
  '/admin/user/edit': 'edit',
  '/admin/userconnect': 'connects',
  '/admin/usertoken': 'token',
  '/admin/oauthlog': 'oauth',
  '/admin/log': 'log',
  '/admin/notificationrecord': 'notify',
};

const DETAIL_EDIT_PATHS: Record<string, 'detail' | 'edit'> = {
  '/admin/user/detail': 'detail',
  '/admin/user/edit': 'edit',
};

interface AdminItemDef {
  key: AdminKind;
  labelKey: string;
  icon: UserNavIcon;
}

const ADMIN_ITEMS: AdminItemDef[] = [
  { key: 'detail', labelKey: '资料详情', icon: 'user' },
  { key: 'connects', labelKey: '关联账号', icon: 'link' },
  { key: 'token', labelKey: '令牌', icon: 'key' },
  { key: 'oauth', labelKey: 'OAuth 日志', icon: 'globe' },
  { key: 'log', labelKey: '操作日志', icon: 'log' },
  { key: 'notify', labelKey: '通知记录', icon: 'bell' },
];

/** 归一化路径：去查询/片段/尾斜杠，小写，保证以 / 开头 */
export function normalizeUserNavPath(path: string): string {
  const raw = (String(path ?? '').split(/[?#]/)[0] ?? '').trim();
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  const trimmed = withSlash.replace(/\/+$/, '');
  return (trimmed || '/').toLowerCase();
}

/** 仅接受正整数（十进制、无前导零、非数组、安全整数） */
export function parsePositiveId(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[1-9]\d*$/.test(text)) return null;
  const num = Number(text);
  return Number.isSafeInteger(num) ? num : null;
}

interface Present {
  found: boolean;
  value?: unknown;
}

/** 大小写不敏感地取参数（参数名按约定为 userId / Id / id） */
function pickParam(source: Record<string, unknown> | undefined, names: string[]): Present {
  if (!source) return { found: false };
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(source, name) && source[name] !== undefined) {
      return { found: true, value: source[name] };
    }
    const lower = name.toLowerCase();
    for (const key of Object.keys(source)) {
      if (key.toLowerCase() === lower && source[key] !== undefined) return { found: true, value: source[key] };
    }
  }
  return { found: false };
}

export interface AdminMatch {
  kind: 'detail' | 'edit' | AdminKind;
  /** `/Admin/User/Detail/123` 这类路径式 id 的原始文本 */
  pathParam?: string;
}

/** 识别系统管理员查看用户的路径；Detail/Edit 额外接受 `/{id}` 后缀 */
export function matchAdminUserPath(path: string): AdminMatch | null {
  const normalized = normalizeUserNavPath(path);
  if (ADMIN_MAP[normalized]) return { kind: ADMIN_MAP[normalized] };
  for (const [base, kind] of Object.entries(DETAIL_EDIT_PATHS)) {
    if (normalized.startsWith(`${base}/`)) {
      const rest = normalized.slice(base.length + 1);
      if (rest && !rest.includes('/')) return { kind, pathParam: rest };
    }
  }
  return null;
}

/**
 * 解析管理员用户上下文的目标 id。
 *
 * 优先级：路由参数 → userId → Id / id（后两者仅 Detail/Edit）。
 * 某个来源“出现但非法”时直接判无目标，不继续取后面的来源，避免混合参数被误解释为他人。
 */
export function resolveAdminTargetId(
  match: AdminMatch,
  params?: Record<string, unknown>,
  query?: Record<string, unknown>,
): number | null {
  let picked: Present = { found: false };
  if (match.pathParam !== undefined) {
    picked = { found: true, value: match.pathParam };
  } else {
    picked = pickParam(params, ['id']);
  }
  if (!picked.found) picked = pickParam(query, ['userId']);
  if (!picked.found && (match.kind === 'detail' || match.kind === 'edit')) {
    picked = pickParam(query, ['Id']);
    if (!picked.found) picked = pickParam(query, ['id']);
  }
  return picked.found ? parsePositiveId(picked.value) : null;
}

export function adminLink(kind: AdminKind, id: number): string {
  switch (kind) {
    case 'detail':
      return `/Admin/User/Detail?Id=${id}`;
    case 'connects':
      return `/Admin/UserConnect?userId=${id}`;
    case 'token':
      return `/Admin/UserToken?userId=${id}`;
    case 'oauth':
      return `/Admin/OAuthLog?userId=${id}`;
    case 'log':
      return `/Admin/Log?userId=${id}`;
    case 'notify':
      return `/Admin/NotificationRecord?userId=${id}&channel=InApp`;
    default:
      return `/Admin/User/Detail?Id=${id}`;
  }
}

/**
 * 解析当前路由应显示的 UserNav。
 *
 * @returns null 表示整条不渲染（无关页面、非系统管理员、无目标或目标非法）
 */
export function resolveUserNav(input: UserNavInput): UserNavState | null {
  const path = normalizeUserNavPath(input.path);

  const selfHit = SELF_ITEMS.find((item) => item.path === path);
  if (selfHit) {
    const items: UserNavItem[] = SELF_ITEMS.filter(
      (item) => item.key !== 'tenants' || input.user?.enableTenant === true || selfHit.key === 'tenants',
    ).map((item) => ({
      key: item.key,
      labelKey: item.labelKey,
      icon: item.icon,
      to: item.path,
      active: item.key === selfHit.key,
    }));
    return { context: 'self', targetId: null, activeKey: selfHit.key, items };
  }

  const match = matchAdminUserPath(path);
  if (!match) return null;
  if (input.user?.isSystemAdmin !== true) return null;

  const targetId = resolveAdminTargetId(match, input.params, input.query);
  if (targetId == null) return null;

  const activeKey = match.kind === 'edit' ? 'detail' : match.kind;
  const items: UserNavItem[] = ADMIN_ITEMS.map((item) => ({
    key: item.key,
    labelKey: item.labelKey,
    icon: item.icon,
    to: adminLink(item.key, targetId),
    active: item.key === activeKey,
  }));
  return { context: 'admin', targetId, activeKey, items };
}

/** 用户信息尚未就绪时，只在可能出现 UserNav 的路径显示等高骨架，避免无关页面出现空条 */
export function shouldShowUserNavSkeleton(input: UserNavInput): boolean {
  if (input.user) return false;
  const path = normalizeUserNavPath(input.path);
  return SELF_ITEMS.some((item) => item.path === path) || !!matchAdminUserPath(path);
}
