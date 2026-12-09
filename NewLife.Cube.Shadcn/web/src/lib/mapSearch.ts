/**
 * 关联表远程模糊搜索（`mapProvider`）
 *
 * 外键搜索项在大基数关联（用户、海量租户）下没有快照 `dataSource`，
 * 前端按关键字远程检索并提交关联键，避免把外键渲染成「最小值/最大值」数字区间。
 *
 * 数据来源：
 * - 用户实体：`/Cube/UserSearch?key=`，按用户名、昵称、手机号模糊匹配；
 * - 其它实体：`GET /api/{area}/{entity}?key=&pageSize=20`，显示字段取 `mapProvider.display`。
 *
 * 实测（2026-12，`https://localhost:7116`）：
 * - `key` 是通用关键字参数（Department/Role/User/Tenant 均生效）；
 * - `q` 只有 `User`/`Area` 认，对 Department/Role/Tenant 一律返回 0 行且不报错（静默无结果），
 *   因此这里统一发 `key`，不发 `q`；
 * - 列表路由是 `/api/{area}/{entity}`，**不带 `/Index`**（带 `/Index` 报 500），
 *   `Area` 属 `Cube` 区域，其余实体在 `Admin` 区域。
 *
 * 本文件只做纯函数解析与接口调用，不依赖 DOM，便于单测。
 */
import {
  MAP_SEARCH_LIMIT,
  getFieldValue,
  getServiceBaseUrl,
  isUserProvider as isUserProviderShared,
  toMapKey,
  toMapOption as toMapOptionShared,
} from '@newlifex/cube';
import api, { API_BASE, silentApi } from '@/api';
import type { MapProvider } from '@/lib/fieldControls';

/** 远程搜索建议条数 */
export const MAP_SEARCH_PAGE_SIZE = MAP_SEARCH_LIMIT;

/** 已知归属 `Cube` 区域的实体（后端未下发 area 时的兜底表）；键为小写，值为规范实体名 */
const CUBE_AREA_ENTITIES: Record<string, string> = { area: 'Area', cronjob: 'CronJob', applog: 'AppLog', chat: 'Chat' };

/** 已知区域名（大小写规范化） */
function normalizeArea(value?: string): string | undefined {
  const text = (value ?? '').trim().toLowerCase();
  if (text === 'admin') return 'Admin';
  if (text === 'cube') return 'Cube';
  return undefined;
}

/** 下拉选项 */
export interface MapOption {
  /** 关联键（数字实体提交数字，其余保留字符串） */
  value: number | string;
  /** 显示文本 */
  label: string;
}

/**
 * 是否为用户实体（走专用模糊检索接口）。
 *
 * 判定已上收到 `@newlifex/cube`，各皮肤同一口径。
 *
 * @param provider 关联表信息
 * @returns 用户实体返回 true
 */
export function isUserProvider(provider?: MapProvider): boolean {
  return isUserProviderShared(provider);
}

/**
 * 关联表列表接口路径（区域感知）。
 *
 * 用户实体走 `/Cube/UserSearch` 服务接口；其余拼 `/api/{area}/{entity}`：
 * 1. 优先用后端下发的 `mapProvider.area`（新版后端按控制器命名空间反查 `AreaBase` 得出）；
 * 2. 缺失时回退静态表：`Area/CronJob/AppLog/Chat` 属 `Cube`，其余按 `Admin`；
 * 3. 实体名本身写了 `Admin/x`、`Cube/x` 时尊重声明。
 *
 * 不带 `/Index`：带 `/Index` 时后端报「要查看的数据[Index]不存在」（实测 code=500）。
 *
 * @param provider 关联表信息
 * @returns 接口相对地址
 * @example mapApiPath({ entity: 'Tenant', key: 'Id', display: 'Name', area: 'Admin' }) // '/Admin/Tenant'
 * @example mapApiPath({ entity: 'Area', key: 'Id', display: 'Name', area: 'Cube' }) // '/Cube/Area'
 * @example mapApiPath({ entity: 'Area', key: 'Id', display: 'Name' }) // '/Cube/Area'（回退静态表）
 */
export function mapApiPath(provider: MapProvider): string {
  if (isUserProvider(provider)) return '/Cube/UserSearch';
  const raw = provider.entity.replace(/^\/+/, '').replace(/^api\//i, '');
  // 显式声明了区域时尊重声明（如 'Admin/Tenant'、'Cube/Area'）
  if (/^(Admin|Cube)\//i.test(raw)) return `/${raw}`;
  // 后端新下发的 area 优先
  const declared = normalizeArea(provider.area);
  if (declared) return `/${declared}/${raw}`;
  const cubeEntity = CUBE_AREA_ENTITIES[raw.toLowerCase()];
  if (cubeEntity) return `/Cube/${cubeEntity}`;
  return `/Admin/${raw}`;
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
 * 键与显示字段的归一走共享包；本皮肤额外认 `title` 作为显示字段的兜底。
 *
 * @param provider 关联表信息
 * @param raw 后端行（兼容 PascalCase / camelCase）
 * @returns 选项；键缺失时返回 null
 */
export function toMapOption(provider: MapProvider, raw: unknown): MapOption | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const keyValue = getFieldValue(row, provider.key);
  if (keyValue === undefined || keyValue === null || keyValue === '') return null;

  const one = toMapOptionShared(provider, row);
  if (one) return { value: one.value, label: one.label || textOf(row, 'title') || String(toMapKey(keyValue)) };

  const value = toMapKey(keyValue);
  if (value === undefined) return null;
  return { value, label: textOf(row, 'title') ?? String(value) };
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
 * 远程搜索请求参数。
 *
 * 统一使用 `key`（实测通用）；**不要**再带 `q`：部分实体认 `q` 且与 `key` 同时出现时，
 * 空 `key` 会覆盖 `q` 造成结果互相干扰（实测 Tenant 上 `q=Default&key=Default` 得 0 行）。
 *
 * @param keyword 关键字
 * @returns 请求参数（无关键字时返回空对象，取首屏）
 * @example mapSearchParams('默认') // { key: '默认', pageSize: 20 }
 */
export function mapSearchParams(keyword?: string): Record<string, unknown> {
  const key = keyword?.trim();
  return key ? { key, pageSize: MAP_SEARCH_PAGE_SIZE } : { pageSize: MAP_SEARCH_PAGE_SIZE };
}

/**
 * 按关键字远程搜索关联项；空关键字返回首屏建议。
 *
 * @param provider 关联表信息
 * @param keyword 关键字（用户名、租户名等）
 * @returns 建议列表；请求失败由调用方转为空列表
 */
export async function searchMapOptions(provider: MapProvider, keyword?: string): Promise<MapOption[]> {
  const params = mapSearchParams(keyword);
  if (isUserProvider(provider)) {
    const res = await api.client.request<unknown>({
      url: '/Cube/UserSearch',
      method: 'get',
      params: { key: params.key },
      baseURL: getServiceBaseUrl(API_BASE),
    });
    return normalizeMapOptions(provider, res.data);
  }
  const res = await silentApi.page.getList<Record<string, unknown>>(mapApiPath(provider), {
    pageIndex: 1,
    ...params,
  });
  return normalizeMapOptions(provider, res.data);
}
