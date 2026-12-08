/**
 * 成员管理数据层与纯函数（SPA-63r）
 *
 * 租户成员的真实数据在 `TenantUser`（`/Admin/TenantUser`），新增/移除/启停走专用动作
 * `AddMember` / `RemoveMember` / `ToggleMember`；保护规则与后端一致：租户管理员不可停用或移除、不可移除自己。
 *
 * 本文件只放纯函数与接口调用，便于单测。
 */
import { getFieldValue } from '@newlifex/cube';
import { silentApi } from '@/api';

/** 成员行 */
export interface TenantMember {
  /** 成员关系编号 */
  id: number;
  /** 用户编号 */
  userId: number;
  /** 用户名 */
  userName: string;
  /** 显示名 */
  displayName?: string;
  /** 角色名 */
  roleNames?: string;
  /** 是否启用 */
  enable: boolean;
  /** 加入时间 */
  createTime?: string;
}

/** 租户信息（成员管理页头） */
export interface TenantInfo {
  id: number;
  name: string;
  /** 租户管理员用户编号 */
  managerId: number;
  /** 租户可用角色编号 */
  roleIds: number[];
}

/** 成员操作限制原因 */
export type MemberGuard = 'admin' | 'self' | null;

/** 读取数字（兼容大小写） */
function numberField(row: Record<string, unknown>, name: string): number {
  const value = Number(getFieldValue(row, name));
  return Number.isFinite(value) ? value : 0;
}

/** 读取文本（兼容大小写） */
function textField(row: Record<string, unknown>, name: string): string {
  const value = getFieldValue(row, name);
  return value === null || value === undefined ? '' : String(value);
}

/** 布尔归一（后端可能回传 0/1/"1"/"true"） */
export function toMemberFlag(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'True';
}

/**
 * 后端成员行 → 成员视图；编号缺失的行丢弃。
 *
 * @param raw 后端行（兼容 PascalCase / camelCase）
 * @returns 成员行；无效时返回 null
 */
export function toTenantMember(raw: unknown): TenantMember | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const id = numberField(row, 'id');
  const userId = numberField(row, 'userId');
  if (!id || !userId) return null;
  return {
    id,
    userId,
    userName: textField(row, 'userName') || textField(row, 'name') || `#${userId}`,
    displayName: textField(row, 'displayName') || undefined,
    roleNames: textField(row, 'roleNames') || undefined,
    enable: toMemberFlag(getFieldValue(row, 'enable')),
    createTime: textField(row, 'createTime') || undefined,
  };
}

/**
 * 列表响应 → 成员列表。
 *
 * @param body 响应体（分页信封或数组）
 */
export function normalizeMembers(body: unknown): TenantMember[] {
  const payload = Array.isArray(body)
    ? body
    : body && typeof body === 'object'
      ? ((body as Record<string, unknown>).data ?? (body as Record<string, unknown>).Data)
      : undefined;
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? ((payload as Record<string, unknown>).rows ?? (payload as Record<string, unknown>).Rows)
      : undefined;
  if (!Array.isArray(rows)) return [];
  return rows.map(toTenantMember).filter((item): item is TenantMember => item !== null);
}

/**
 * 成员操作保护：租户管理员与当前用户自己不可随意移除/停用。
 *
 * @param memberUserId 成员用户编号
 * @param managerId 租户管理员用户编号
 * @param selfId 当前登录用户编号
 * @returns 保护原因；可自由操作时返回 null
 */
export function memberGuard(memberUserId: number, managerId: number, selfId: number): MemberGuard {
  if (managerId > 0 && memberUserId === managerId) return 'admin';
  if (selfId > 0 && memberUserId === selfId) return 'self';
  return null;
}

/**
 * 租户可用角色：只保留租户启用的角色；未声明可用角色时全部可选。
 *
 * @param roles 角色列表
 * @param tenantRoleIds 租户启用角色编号
 */
export function filterTenantRoles(roles: { id: number; name: string }[], tenantRoleIds?: number[]): { id: number; name: string }[] {
  if (!tenantRoleIds || !tenantRoleIds.length) return roles;
  const allowed = new Set(tenantRoleIds);
  return roles.filter((role) => allowed.has(role.id));
}

/**
 * 读取租户信息；缺失字段按空处理。
 *
 * @param body 响应体（`/api/Admin/Tenant/{id}` 详情）
 */
export function toTenantInfo(body: unknown): TenantInfo {
  const wrapper = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const source = (wrapper.data && typeof wrapper.data === 'object' ? (wrapper.data as Record<string, unknown>) : wrapper);
  const roleRaw = getFieldValue(source, 'roleIds');
  const roleIds = Array.isArray(roleRaw)
    ? roleRaw.map(Number).filter((item) => Number.isFinite(item))
    : String(roleRaw ?? '')
        .split(',')
        .map((item) => Number(item.trim()))
        .filter((item) => Number.isFinite(item) && item > 0);
  return {
    id: numberField(source, 'id'),
    name: textField(source, 'name'),
    managerId: numberField(source, 'managerId'),
    roleIds,
  };
}

/** 成员页/成员操作使用的实体路径。后端实体路由固定为 `/api/{area}/{controller}`，区域段不能丢 */
export const TENANT_USER_ENDPOINT = '/Admin/TenantUser';

/** 拉取所有成员（接口分页，逐页拉完，避免只拿第一页当全部） */
export async function fetchMembers(tenantId: number, pageSize = 200): Promise<TenantMember[]> {
  const rows: TenantMember[] = [];
  let pageIndex = 1;
  let total = 0;
  while (pageIndex <= 50) {
    // 必须走 PageApi：它按区域拼出 `/api/Admin/TenantUser` 并沿用 VITE_API_URL 的 host 与子路径；
    // 直接 api.client.request('/TenantUser') 会落到 `/api/TenantUser`（缺 /Admin 段，实测 404）
    const res = await silentApi.page.getList<Record<string, unknown>>(TENANT_USER_ENDPOINT, { tenantId, pageIndex, pageSize });
    const page = normalizeMembers(res.data);
    total = Number(res.page?.totalCount ?? total) || total;
    rows.push(...page);
    if (page.length < pageSize) break;
    if (total > 0 && rows.length >= total) break;
    pageIndex += 1;
  }
  return rows;
}

/** 新增成员（按用户编号加入租户，可同时分配角色） */
export async function addMember(tenantId: number, userId: number, roleIds: number[] = []): Promise<void> {
  await silentApi.client.request({
    url: `${TENANT_USER_ENDPOINT}/AddMember`,
    method: 'post',
    params: { tenantId, userId, roleIds: roleIds.join(',') },
  });
}

/** 启用/停用成员 */
export async function toggleMember(id: number, enable: boolean): Promise<void> {
  await silentApi.client.request({ url: `${TENANT_USER_ENDPOINT}/ToggleMember`, method: 'post', params: { id, enable } });
}

/** 移除成员 */
export async function removeMember(id: number): Promise<void> {
  await silentApi.client.request({ url: `${TENANT_USER_ENDPOINT}/RemoveMember`, method: 'post', params: { id } });
}
