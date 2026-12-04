/**
 * LOV 表格选择加载器
 *
 * 复用后端既有 `GET /api/Admin/Lov/Meta` 与 `POST /api/Admin/Lov/ListData`；
 * 元数据缺失时回退 `/Cube/Lookup`（与 LovSelect 同源），保证旧值集仍可选。
 */
import api from '@/api';
import { loadLovOptions } from '@/lib/lov';
import {
  enumMetaOf,
  filterLovRows,
  normalizeLovMeta,
  paginateRows,
  toLovRows,
  type LovOptionRow,
  type LovTableMeta,
} from '@/lib/lovTable';

/** 大小写不敏感取字段 */
function pick(source: unknown, name: string): unknown {
  const row = (source ?? {}) as Record<string, unknown>;
  if (row[name] !== undefined) return row[name];
  const lower = name.toLowerCase();
  const hit = Object.keys(row).find((key) => key.toLowerCase() === lower);
  return hit ? row[hit] : undefined;
}

/** 数组字段归一 */
function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** 加载值集元数据；失败时回退 `/Cube/Lookup` 枚举选项 */
export async function loadLovTableMeta(code: string): Promise<LovTableMeta | null> {
  if (!code) return null;
  try {
    const res = await api.client.request<Record<string, unknown>>({
      url: '/Admin/Lov/Meta',
      method: 'get',
      params: { lovCode: code },
    });
    const meta = normalizeLovMeta(code, res.data);
    if (meta) return meta;
  } catch {
    /* 后端未注册该值集时回退枚举接口 */
  }
  const options = await loadLovOptions(code);
  return options.length ? enumMetaOf(code, options) : null;
}

/** 表格查询参数 */
export interface LovQuery {
  keyword?: string;
  page: number;
  pageSize: number;
}

/** 查询结果 */
export interface LovQueryResult {
  rows: LovOptionRow[];
  total: number;
  /** 是否由后端分页（true 时页码需由调用方重新请求） */
  serverPaged: boolean;
}

/**
 * 加载表格行。
 *
 * LIST 且服务端分页：把关键字映射到首个搜索字段（缺省 `q`）后请求 ListData；
 * 其余情况本地过滤 + 分页。
 */
export async function loadLovRows(meta: LovTableMeta, query: LovQuery): Promise<LovQueryResult> {
  const keyword = (query.keyword ?? '').trim();
  if (meta.type === 'ENUM') {
    const filtered = filterLovRows(meta.enumRows, keyword);
    const page = paginateRows(filtered, query.page, query.pageSize);
    return { rows: page.rows, total: page.total, serverPaged: false };
  }

  if (!meta.pageable) {
    const all = await fetchListRows(meta, {}, 1, 500);
    const rows = filterLovRows(all.rows, keyword);
    const page = paginateRows(rows, query.page, query.pageSize);
    return { rows: page.rows, total: page.total, serverPaged: false };
  }

  const params: Record<string, unknown> = {};
  if (keyword) params[meta.searchFields[0]?.field || 'q'] = keyword;
  const result = await fetchListRows(meta, params, query.page, query.pageSize);
  return { rows: result.rows, total: result.total || result.rows.length, serverPaged: true };
}

/** 请求 ListData；失败返回空结果 */
async function fetchListRows(
  meta: LovTableMeta,
  params: Record<string, unknown>,
  page: number,
  pageSize: number,
): Promise<{ rows: LovOptionRow[]; total: number }> {
  try {
    const res = await api.client.request<Record<string, unknown>>({
      url: '/Admin/Lov/ListData',
      method: 'post',
      data: { lovCode: meta.code, params, pageNum: page, pageSize },
    });
    const rows = toLovRows(meta, arrayOf(pick(res.data, 'data')));
    return { rows, total: Number(pick(res.data, 'total')) || rows.length };
  } catch {
    return { rows: [], total: 0 };
  }
}
