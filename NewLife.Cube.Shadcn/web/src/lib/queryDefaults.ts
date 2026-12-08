/**
 * 新增表单查询参数预填（SPA-63r）
 *
 * 从租户列表「成员管理」或其它入口带 `tenantId=1` 进入时，新增表单应把该值预填到同名字段，
 * 避免用户再手填编号。只对表单里真实存在的字段生效，编辑与详情不预填（以服务端数据为准）。
 */
import { asRecord, resolveModelKey, type FieldMapping } from '@newlifex/cube';

/** 读取查询参数（大小写不敏感，取第一个非空值） */
function readQuery(search: string, name: string): string | undefined {
  const params = new URLSearchParams((search ?? '').replace(/^\?/, ''));
  const direct = params.get(name);
  if (direct !== null && direct !== '') return direct;
  const lower = name.toLowerCase();
  for (const [key, value] of params.entries()) {
    if (key.toLowerCase() === lower && value !== '') return value;
  }
  return undefined;
}

/**
 * 按查询串为新增表单补默认值。
 *
 * 只填模型里尚不存在的字段；数值型字段输出数字，避免后端模型绑定失败。
 *
 * @param fields 新增表单字段
 * @param model 当前模型
 * @param search 当前查询串（可带前导 `?`）
 * @returns 合并后的模型；无匹配参数时原样返回
 * @example applyQueryDefaults(fields, {}, '?tenantId=3') // { TenantId: 3 }
 */
export function applyQueryDefaults(
  fields: FieldMapping[],
  model: Record<string, unknown>,
  search: string,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const mapping of fields) {
    const name = String(asRecord(mapping.field).name ?? '');
    if (!name) continue;
    const value = readQuery(search, name);
    if (value === undefined) continue;
    const key = resolveModelKey(mapping.field, model);
    if (key in model) continue;
    const type = String(mapping.field.typeName ?? '').toLowerCase();
    const numeric = ['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal'].includes(type);
    const num = Number(value);
    patch[key] = numeric && Number.isFinite(num) ? num : value;
  }
  return Object.keys(patch).length ? { ...model, ...patch } : model;
}
