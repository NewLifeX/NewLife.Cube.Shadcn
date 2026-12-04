/**
 * 值集（LOV）选项加载
 *
 * 后端 `GET /Cube/Lookup?codes=` 按枚举类型全名返回 `{ code: [{ Label, Value }] }`。
 * 同一会话内按 code 缓存，避免每个字段每次挂载都请求。
 */
import { getFieldValue, getServiceBaseUrl } from '@newlifex/cube';
import api, { API_BASE } from '@/api';

/** 选项 */
export interface LovOption {
  value: string;
  label: string;
}

const cache = new Map<string, Promise<LovOption[]>>();

/** 归一化单条选项 */
function normalizeOption(raw: unknown): LovOption | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const value = getFieldValue(row, 'value');
  const label = getFieldValue(row, 'label') ?? getFieldValue(row, 'name') ?? value;
  if (value === null || value === undefined || value === '') return null;
  return { value: String(value), label: String(label ?? value) };
}

/**
 * 加载值集选项（带缓存与失败回退）
 *
 * @param code 值集编码（枚举类型全名）
 * @returns 选项列表；失败返回空数组且不缓存，允许下次重试
 */
export function loadLovOptions(code: string): Promise<LovOption[]> {
  if (!code) return Promise.resolve([]);
  const hit = cache.get(code);
  if (hit) return hit;

  const promise = api.client
    .request<{ data?: Record<string, unknown> }>({
      url: '/Cube/Lookup',
      method: 'get',
      params: { codes: code },
      // /Cube/Lookup 是服务接口，不带 /api 前缀
      baseURL: getServiceBaseUrl(API_BASE),
    })
    .then((res) => {
      const all = (res.data?.data ?? {}) as Record<string, unknown>;
      const raw = all[code] ?? Object.values(all)[0];
      return (Array.isArray(raw) ? raw : []).map(normalizeOption).filter((item): item is LovOption => !!item);
    })
    .catch(() => {
      cache.delete(code);
      return [];
    });
  cache.set(code, promise);
  return promise;
}

/** 清空值集缓存（切换语言/租户后调用） */
export function clearLovCache() {
  cache.clear();
}
