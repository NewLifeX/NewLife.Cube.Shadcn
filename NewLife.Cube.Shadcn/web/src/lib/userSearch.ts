/**
 * 用户模糊搜索（服务路由 `/Cube/UserSearch`）
 *
 * 用于日志等大基数关联搜索：只取前 20 条建议，不预加载全量用户。
 * 服务接口不带 `/api` 前缀，基址由 `getServiceBaseUrl(API_BASE)` 派生。
 */
import { getFieldValue, getServiceBaseUrl } from '@newlifex/cube';
import api, { API_BASE } from '@/api';

/** 用户搜索建议 */
export interface UserSearchItem {
  id: number;
  code?: string;
  name?: string;
  displayName?: string;
}

/** 下拉选项（值为用户编号） */
export interface UserOption {
  value: number;
  label: string;
}

/** 读取非空字符串字段 */
function textOf(row: Record<string, unknown>, name: string): string | undefined {
  const value = getFieldValue(row, name);
  return value === null || value === undefined || value === '' ? undefined : String(value);
}

/**
 * 后端用户行 → 搜索项；编号缺失或非法时返回 null。
 *
 * @param raw 后端用户行（兼容 PascalCase / camelCase）
 * @returns 归一后的用户项
 */
export function toUserSearchItem(raw: unknown): UserSearchItem | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const id = Number(getFieldValue(row, 'id'));
  if (!Number.isFinite(id) || id <= 0) return null;

  const code = textOf(row, 'code');
  const name = textOf(row, 'name');
  const displayName = textOf(row, 'displayName');
  return {
    id,
    ...(code ? { code } : {}),
    ...(name ? { name } : {}),
    ...(displayName ? { displayName } : {}),
  };
}

/**
 * 用户项 → 下拉选项；名称优先昵称，附带代码便于区分同名。
 *
 * @param item 用户项
 * @returns 下拉选项
 */
export function toUserOption(item: UserSearchItem): UserOption {
  const name = item.displayName ?? item.name ?? item.code ?? '';
  const code = item.code ?? '';
  const label = name && code && name !== code ? `${name}（${code}）` : name || code || `#${item.id}`;
  return { value: item.id, label };
}

/**
 * 解包 `/Cube/UserSearch` 响应：兼容 `{ code, data: [...] }` 信封与直接数组。
 *
 * @param body 响应体
 * @returns 有效用户项列表
 */
export function normalizeUserSearchBody(body: unknown): UserSearchItem[] {
  const payload =
    Array.isArray(body)
      ? body
      : body && typeof body === 'object'
        ? (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).Data
        : undefined;
  if (!Array.isArray(payload)) return [];

  const list: UserSearchItem[] = [];
  for (const raw of payload) {
    const item = toUserSearchItem(raw);
    if (item) list.push(item);
  }
  return list;
}

/**
 * 按关键字搜索用户；空关键字返回前 20 条。
 *
 * @param keyword 用户名 / 昵称 / 手机号等关键字
 * @returns 用户建议列表；请求失败由调用方转为空列表
 */
export async function searchUsers(keyword?: string): Promise<UserSearchItem[]> {
  const res = await api.client.request<unknown>({
    url: '/Cube/UserSearch',
    method: 'get',
    params: { key: keyword?.trim() || undefined },
    // /Cube/UserSearch 是服务接口，不带 /api 前缀
    baseURL: getServiceBaseUrl(API_BASE),
  });
  return normalizeUserSearchBody(res.data);
}
