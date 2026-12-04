/**
 * LOV 表格选择纯逻辑
 *
 * ENUM 值集在浏览器内做关键字过滤 + 分页；LIST 值集由后端分页查询。
 * 本文件不依赖网络，便于单元测试；加载器见 `lib/lovTableApi`。
 */
import { getFieldValue } from '@newlifex/cube';

/** 选项行（表格一行） */
export interface LovOptionRow {
  value: string;
  label: string;
  raw: Record<string, unknown>;
}

/** 表格列 */
export interface LovColumn {
  field: string;
  title: string;
  width?: number;
}

/** 值集表格元数据 */
export interface LovTableMeta {
  code: string;
  name: string;
  type: 'ENUM' | 'LIST';
  valueField: string;
  labelField: string;
  /** LIST 是否支持服务端分页 */
  pageable: boolean;
  columns: LovColumn[];
  searchFields: { field: string; title: string }[];
  /** ENUM 选项（LIST 为空数组） */
  enumRows: LovOptionRow[];
}

/** 大小写不敏感取字段 */
function pick(source: unknown, name: string): unknown {
  const row = (source ?? {}) as Record<string, unknown>;
  if (row[name] !== undefined) return row[name];
  const lower = name.toLowerCase();
  const hit = Object.keys(row).find((key) => key.toLowerCase() === lower);
  return hit ? row[hit] : undefined;
}

/** 取字符串数组字段 */
function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * 归一化 LOV 元数据响应。
 *
 * @param code 值集编码
 * @param payload `/Admin/Lov/Meta` 响应体（`{ meta: [...] }`）
 * @returns 元数据；未找到返回 null
 */
export function normalizeLovMeta(code: string, payload: unknown): LovTableMeta | null {
  const list = arrayOf(pick(payload, 'meta'));
  const item = list.find((entry) => String(pick(entry, 'lovCode') ?? '') === code) ?? list[0];
  if (!item) return null;

  const type = String(pick(item, 'type') ?? 'ENUM').toUpperCase() === 'LIST' ? 'LIST' : 'ENUM';
  const valueField = String(pick(item, 'valueField') ?? 'id');
  const labelField = String(pick(item, 'labelField') ?? 'name');
  const listConfig = (pick(item, 'listConfig') ?? {}) as Record<string, unknown>;
  const pageable = pick(listConfig, 'pageable') === true;

  const columns = arrayOf(pick(item, 'tableColumns')).map((column) => ({
    field: String(pick(column, 'field') ?? ''),
    title: String(pick(column, 'title') ?? pick(column, 'field') ?? ''),
    width: Number(pick(column, 'width')) || undefined,
  })).filter((column) => !!column.field);

  const searchFields = arrayOf(pick(item, 'searchFields')).map((field) => ({
    field: String(pick(field, 'field') ?? ''),
    title: String(pick(field, 'title') ?? pick(field, 'field') ?? ''),
  })).filter((field) => !!field.field);

  const enumRows = arrayOf(pick(item, 'options'))
    .map((option) => ({
      value: String(pick(option, 'value') ?? ''),
      label: String(pick(option, 'label') ?? pick(option, 'value') ?? ''),
      raw: (option ?? {}) as Record<string, unknown>,
    }))
    .filter((row) => row.value !== '');

  return {
    code: String(pick(item, 'lovCode') ?? code),
    name: String(pick(item, 'name') ?? code),
    type,
    valueField,
    labelField,
    pageable: pageable || !columns.length,
    columns,
    searchFields,
    enumRows,
  };
}

/** 归一化 ENUM 选项为表格行 */
export function enumMetaOf(code: string, options: { value: string; label: string }[]): LovTableMeta {
  return {
    code,
    name: code,
    type: 'ENUM',
    valueField: 'value',
    labelField: 'label',
    pageable: true,
    columns: [
      { field: 'label', title: '名称' },
      { field: 'value', title: '值', width: 120 },
    ],
    searchFields: [],
    enumRows: options.map((option) => ({ value: option.value, label: option.label, raw: { ...option } })),
  };
}

/** 数据行 → 选项行 */
export function toLovRows(meta: LovTableMeta, data: unknown[]): LovOptionRow[] {
  return data.map((item) => {
    const raw = (item ?? {}) as Record<string, unknown>;
    const value = getFieldValue(raw, meta.valueField);
    const label = getFieldValue(raw, meta.labelField);
    return { value: String(value ?? ''), label: String(label ?? value ?? ''), raw };
  });
}

/**
 * 关键字过滤（ENUM / 客户端分页的 LIST）。
 *
 * 匹配标签、值以及行内的任意标量字段。
 */
export function filterLovRows(rows: LovOptionRow[], keyword?: string | null): LovOptionRow[] {
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text) return rows;
  return rows.filter((row) => {
    if (row.label.toLowerCase().includes(text) || row.value.toLowerCase().includes(text)) return true;
    return Object.values(row.raw).some((value) => {
      if (typeof value === 'string' || typeof value === 'number') return String(value).toLowerCase().includes(text);
      return false;
    });
  });
}

/**
 * 客户端分页（页码从 1 开始，越界自动收敛）。
 *
 * @returns 当前页行、总行数、总页数与收敛后的页码
 */
export function paginateRows<T>(rows: T[], page: number, pageSize: number): { rows: T[]; total: number; pages: number; page: number } {
  const size = Math.max(1, Math.floor(pageSize) || 10);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  return { rows: rows.slice(start, start + size), total, pages, page: current };
}

/** 多选切换（返回新数组） */
export function toggleLovValue(current: string[], value: string, checked: boolean): string[] {
  const set = new Set(current);
  if (checked) set.add(value);
  else set.delete(value);
  return [...set];
}

/** 逗号串 / 数组 → 字符串数组 */
export function lovValuesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
