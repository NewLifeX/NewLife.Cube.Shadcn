/**
 * 关联表远程模糊搜索（`mapProvider`）
 *
 * 外键搜索项在大基数关联（用户、海量租户）下没有快照 `dataSource`，
 * 前端按关键字远程检索并提交关联键，避免把外键渲染成「最小值/最大值」数字区间。
 *
 * 数据来源：
 * - 用户实体：`/Cube/UserSearch?key=`，按用户名、昵称、手机号模糊匹配；
 * - 其它实体：`GET /api/{entity}?q=` 取前 20 条，显示字段取 `mapProvider.display`。
 *
 * 本文件只做纯函数解析与接口调用，不依赖 DOM，便于单测。
 */
import { getFieldValue, getServiceBaseUrl } from '@newlifex/cube';
import api, { API_BASE } from '@/api';
import type { MapProvider } from '@/lib/fieldControls';
/** 远程搜索建议条数 */
export const MAP_SEARCH_PAGE_SIZE = 20;

/** 下拉选项 */
export interface MapOption {
  /** 关联键（数字实体提交数字，其余保留字符串） */
  value: number | string;
  /** 显示文本 */
  label: string;
}

/** 是否为用户实体（走专用模糊检索接口） */
export function isUserProvider(provider?: MapProvider): boolean {
  return (provider?.entity ?? '').trim().toLowerCase() === 'user';
}

/**
 * 关联表列表接口地址。
 *
 * 用户实体走 `/Cube/UserSearch` 服务接口，其余按实体名推导到实体接口 `/api/{entity}`；
 * 由共享包的 `resolveRequestUrl` 解析成最终地址（补全 `/api` 前缀），这里不重复拼接。
 *
 * @param provider 关联表信息
 * @returns 接口相对地址
 */
export function mapApiPath(provider: MapProvider): string {
  if (isUserProvider(provider)) return '/Cube/UserSearch';
  return `/${provider.entity.replace(/^\/+/, '')}`;
}

/** 读取非空字符串 */
function textOf(row: Record<string, unknown>, name: string): string | undefined {
  const value = getFieldValue(row, name);
  return value === null || value === undefined || value === '' ? undefined : String(value);
}

/** 解包列表响应：兼容 `{ code, data: [...] }` 信封、直接数组与分页 rows */
function rowsOf(body: unknown): Record<string, unknown>[] {
  const payload = Array.isArray(body)
    ? body
    : body && typeof body === 'object'
      ? (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).Data
      : undefined;
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  // 分页信封可能是 { data: { rows: [...] } }
  if (payload && typeof payload === 'object') {
    const nested = (payload as Record<string, unknown>).rows ?? (payload as Record<string, unknown>).Rows;
    if (Array.isArray(nested)) return nested as Record<string, unknown>[];
  }
  return [];
}

/**
 * 后端关联行 → 下拉选项。
 *
 * 键取值按 `mapProvider.key`，显示值按 `mapProvider.display`；显示缺失时退回常见名称字段或键本身。
 *
 * @param provider 关联表信息
 * @param raw 后端行（兼容 PascalCase / camelCase）
 * @returns 选项；键缺失时返回 null
 */
export function toMapOption(provider: MapProvider, raw: unknown): MapOption | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const keyValue = getFieldValue(row, provider.key);
  if (keyValue === undefined || keyValue === null || keyValue === '') return null;

  const label =
    textOf(row, provider.display) ??
    textOf(row, 'displayName') ??
    textOf(row, 'name') ??
    textOf(row, 'title') ??
    String(keyValue);

  const num = Number(keyValue);
  const value = Number.isFinite(num) && String(keyValue).trim() !== '' ? num : String(keyValue);
  return { value, label };
}

/**
 * 响应体 → 选项列表（去重、剔除无效键）。
 *
 * @param provider 关联表信息
 * @param body 响应体
 * @returns 有效选项
 */
export function normalizeMapOptions(provider: MapProvider, body: unknown): MapOption[] {
  const seen = new Set<string>();
  const list: MapOption[] = [];
  for (const row of rowsOf(body)) {
    const option = toMapOption(provider, row);
    if (!option) continue;
    const key = String(option.value);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(option);
  }
  return list;
}

/**
 * 按关键字远程搜索关联项；空关键字返回首屏建议。
 *
 * @param provider 关联表信息
 * @param keyword 关键字（用户名、租户名等）
 * @returns 建议列表；请求失败由调用方转为空列表
 */
export async function searchMapOptions(provider: MapProvider, keyword?: string): Promise<MapOption[]> {
  const key = keyword?.trim() || undefined;
  const isUser = isUserProvider(provider);
  const res = await api.client.request<unknown>({
    url: mapApiPath(provider),
    method: 'get',
    params: isUser ? { key } : { q: key, pageSize: MAP_SEARCH_PAGE_SIZE },
    ...(isUser ? { baseURL: getServiceBaseUrl(API_BASE) } : {}),
  });
  return normalizeMapOptions(provider, res.data);
}
