/**
 * 动态页 URL 作用域参数
 *
 * 入口链接可能携带 `tenantId`（如 `/Admin/TenantUser?tenantId=1`）。它属于页面作用域，
 * 不是用户筛选条件：筛选、重置、分页、排序和导出都必须继续携带，且不能被搜索表单覆盖。
 */

/** 页面作用域：目前只包含租户，后续新增入口参数在此扩展 */
export interface PageScope {
  /** 入口租户编号；仅接受正整数，缺省表示未携带 */
  tenantId?: string;
}

/** 视图作用域快照：确认与异步操作启动时绑定 */
export interface ViewOperation {
  /** 路由 + 入口 tenantId */
  viewKey: string;
  /** 作用域代数；A→B→A 后旧操作也不会命中 */
  epoch: number;
}

/**
 * 操作是否仍属于当前视图作用域
 *
 * @param operation 启动时捕获的操作快照
 * @param viewKey 当前路由 + tenantId
 * @param epoch 当前作用域代数
 */
export function isSameViewOperation(operation: ViewOperation, viewKey: string, epoch: number): boolean {
  return operation.viewKey === viewKey && operation.epoch === epoch;
}

/** 是否租户参数键（大小写不敏感） */
function isTenantParamKey(key: string): boolean {
  return key.trim().toLowerCase() === 'tenantid';
}

/**
 * 是否为租户成员入口路径
 *
 * 现有路由契约为 `/Admin/TenantUser`；ASP.NET 路由大小写不敏感，这里同样忽略大小写与结尾斜杠。
 *
 * @param path 当前路由路径
 */
export function isTenantMemberPath(path?: string | null): boolean {
  const clean = (path ?? '')
    .split('?')[0]!
    .split('#')[0]!
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  return clean.toLowerCase() === '/admin/tenantuser';
}

/** 解析正整数编号；空、0、负数、小数、非数字均视为未提供 */
function normalizeId(raw: string | null | undefined): string | undefined {
  const text = (raw ?? '').trim();
  if (!text || !/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
}

/**
 * 从 `location.search` 解析页面作用域
 *
 * @param search 查询串（可带前导 `?`）
 * @returns 仅包含有效 tenantId 的作用域
 */
export function parsePageScope(search?: string | null): PageScope {
  const params = new URLSearchParams((search ?? '').trim().replace(/^\?/, ''));
  const tenantId = normalizeId(params.get('tenantId'));
  return tenantId ? { tenantId } : {};
}

/**
 * 作用域键：同路由下 tenantId 变化时必须刷新并丢弃旧租户状态
 *
 * @param scope 页面作用域
 */
export function pageScopeKey(scope: PageScope): string {
  return scope.tenantId ? `tenantId=${scope.tenantId}` : '';
}

/** 列表查询参数合并选项 */
export interface ListParamOptions {
  /** 用户筛选条件 */
  search?: Record<string, unknown> | null;
  /** 当前排序 */
  sort?: { field: string; desc: boolean } | null;
  /** 分页等附加参数 */
  extra?: Record<string, unknown> | null;
}

/**
 * 合并查询参数：多选数组统一为后端约定的逗号串，空数组直接移除。
 *
 * 控件层已把多选转为逗号串；这里再兜底一次，避免未来新控件或外部调用
 * 传入数组时被序列化成 `roleId[0]=...`。
 */
function mergeListValues(target: Record<string, unknown>, source?: Record<string, unknown> | null) {
  if (!source) return;
  for (const [key, value] of Object.entries(source)) {
    if (Array.isArray(value)) {
      const joined = value.map(String).join(',');
      if (joined) target[key] = joined;
      else delete target[key];
    } else {
      target[key] = value;
    }
  }
}

/**
 * 合并列表查询参数，并强制保留入口作用域
 *
 * 作用域最后写入，搜索表单或附加参数中的同名项不能覆盖入口 tenantId。
 *
 * @param scope 页面作用域
 * @param options 筛选、排序与附加参数
 * @returns 可直接传给 PageLogic.loadData 的查询参数
 */
export function buildListParams(scope: PageScope, options: ListParamOptions = {}): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  mergeListValues(params, options.search);
  if (options.sort) {
    params.sort = options.sort.field;
    params.desc = options.sort.desc;
  }
  mergeListValues(params, options.extra);
  if (scope.tenantId) {
    // 真实 /meta 可能下发 TenantId 搜索项；路由作用域存在时先剔除所有大小写变体，只保留唯一 tenantId
    for (const key of Object.keys(params)) {
      if (isTenantParamKey(key)) delete params[key];
    }
    params.tenantId = scope.tenantId;
  }
  return params;
}

/** 始终不作为独立业务筛选的键：分页与排序 */
const NON_BUSINESS_FILTER_KEYS = new Set(['pageindex', 'pagesize', 'sort', 'desc']);

/** 独立业务筛选判断选项 */
export interface BusinessFilterOptions {
  /** 是否排除租户参数；仅租户成员页需要，普通实体页的 TenantId 是有效业务筛选 */
  excludeTenant?: boolean;
}

/** 是否有值的独立业务筛选 */
function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

/**
 * 是否存在至少一个独立业务筛选
 *
 * 分页与排序始终不计；租户成员页额外排除 TenantId 大小写变体，普通实体页的 TenantId 仍算有效筛选。
 *
 * @param params 搜索/删除参数
 * @param options 业务筛选选项
 */
export function hasIndependentBusinessFilter(
  params?: Record<string, unknown> | null,
  options: BusinessFilterOptions = {},
): boolean {
  if (!params) return false;
  return Object.entries(params).some(([key, value]) => {
    const name = key.trim().toLowerCase();
    if (NON_BUSINESS_FILTER_KEYS.has(name)) return false;
    if (options.excludeTenant && isTenantParamKey(key)) return false;
    return hasValue(value);
  });
}
