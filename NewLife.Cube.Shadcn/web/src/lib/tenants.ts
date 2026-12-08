/**
 * 我的租户（/Auth/Tenants）数据归一、判定与错误提取
 *
 * 后端 SwitchTenant(Int32 tenantId) 是简单参数，按查询字符串绑定，tenantId=0 是合法的“管理后台”值。
 * 服务端租户解析优先级为 X-Tenant 头 > X-Tenant-Id 头 > 查询参数 > Cookie，
 * 因此切换请求发出前必须移除这两个头，由服务端写入的 HttpOnly Cookie 决定刷新后的租户。
 * 本文件只含纯函数，不依赖请求层与 DOM，便于单测。
 */

/** 租户成员关系（对齐 /Auth/Tenants 的 items） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code?: string;
  /** 租户名称 */
  name?: string;
  /** 成员关系是否启用 */
  enable?: boolean;
  /** 租户是否启用 */
  tenantEnable?: boolean;
  /** 租户内角色名称 */
  roleNames?: string;
  /** 加入时间 */
  joinTime?: string;
  /** 是否当前租户 */
  isCurrent?: boolean;
  /** 是否允许切换，以后端为准（系统管理员即使成员关系停用，只要租户启用即为 true） */
  canSwitch?: boolean;
}

/** /Auth/Tenants 响应 */
export interface TenantMembershipResult {
  /** 是否启用多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId: number;
  /** 租户模式 */
  tenantMode: number;
  /** 是否系统管理员 */
  isSystemAdmin: boolean;
  /** 当前用户全部成员关系（含停用关系与停用租户） */
  items: TenantMembership[];
}

/** /Auth/Info 中与本功能相关的用户字段 */
export interface TenantUserLike {
  tenantId?: number;
  tenantName?: string;
  tenantCode?: string;
}

/** 当前租户展示信息 */
export interface TenantCurrentView {
  name: string;
  code: string;
  /** 当前处于管理后台（tenantId=0） */
  isAdminConsole: boolean;
}

/** 停用状态。ok=成员关系与租户均启用 */
export type TenantDisabledKind = 'ok' | 'member' | 'tenant' | 'both';

/** 切换请求配置：查询参数携带 tenantId */
export interface TenantSwitchRequest {
  params: { tenantId: number };
}

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** 归一化 /Auth/Tenants 响应，容忍空数据、缺失集合与非法条目 */
export function normalizeTenantResult(value?: Partial<TenantMembershipResult> | null): TenantMembershipResult {
  const current = toNumber(value?.currentTenantId);
  const items = Array.isArray(value?.items)
    ? value.items.filter((item): item is TenantMembership => !!item && typeof item === 'object' && Number.isFinite(Number(item.tenantId)))
    : [];
  return {
    enableTenant: value?.enableTenant === true,
    currentTenantId: current > 0 ? current : 0,
    tenantMode: toNumber(value?.tenantMode),
    isSystemAdmin: value?.isSystemAdmin === true,
    items: items.map((item) => ({ ...item, tenantId: Number(item.tenantId) })),
  };
}

/**
 * 响应体不符合约定（204、HTML、空体、缺 data、data 不是预期值等）。
 * 一律按失败处理；message 只携带后端明确给出的消息，没有则为空，由页面回退通用文案。
 */
export class TenantInvalidResponseError extends Error {
  /** 后端消息（可能为空） */
  readonly backendMessage: string;

  constructor(backendMessage = '') {
    super(backendMessage || 'Invalid tenant response.');
    this.name = 'TenantInvalidResponseError';
    this.backendMessage = backendMessage;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function messageOf(value: unknown): string {
  return isRecord(value) && typeof value.message === 'string' ? value.message.trim() : '';
}

/**
 * 严格解析 /Auth/Tenants 响应：必须 code===0、data 为对象、enableTenant 为布尔；
 * enableTenant=true 时 items 必须是数组且每项带整数 tenantId。
 * 任何不符都抛 TenantInvalidResponseError，不得退化成“未启用多租户”或“没有加入租户”。
 */
export function parseTenantsResponse(res: unknown): TenantMembershipResult {
  if (!isRecord(res) || res.code !== 0) throw new TenantInvalidResponseError(messageOf(res));

  const data = res.data;
  if (
    !isRecord(data)
    || typeof data.enableTenant !== 'boolean'
    || typeof data.isSystemAdmin !== 'boolean'
    || !Number.isInteger(data.currentTenantId) || (data.currentTenantId as number) < 0
  ) {
    // 必需字段缺失不得默认成 0/false，否则会误判成“管理后台”或“非管理员”
    throw new TenantInvalidResponseError(messageOf(res));
  }

  if (data.enableTenant) {
    const items = data.items;
    if (!Array.isArray(items) || !items.every((item) => isRecord(item) && Number.isInteger(item.tenantId))) {
      throw new TenantInvalidResponseError(messageOf(res));
    }
  }
  return normalizeTenantResult(data as Partial<TenantMembershipResult>);
}

/** 切换成功必须 code===0 且 data===true；204、HTML、空体、data=false、code!=0 都按失败 */
export function assertSwitchSucceeded(res: unknown): void {
  if (!isRecord(res) || res.code !== 0 || res.data !== true) throw new TenantInvalidResponseError(messageOf(res));
}

/** 判定当前租户：后端 isCurrent 优先，其次比较编号 */
export function isCurrentTenant(item: TenantMembership, currentTenantId?: number): boolean {
  if (item.isCurrent === true) return true;
  const current = toNumber(currentTenantId);
  return current > 0 && item.tenantId === current;
}

/** 是否可切换：当前租户不可再切；其余必须后端 canSwitch 为 true */
export function canSwitchTenant(item: TenantMembership, currentTenantId?: number): boolean {
  return !isCurrentTenant(item, currentTenantId) && item.canSwitch === true;
}

/** 停用类型（缺省字段按启用处理，兼容旧响应） */
export function tenantDisabledKind(item: TenantMembership): TenantDisabledKind {
  const member = item.enable === false;
  const tenant = item.tenantEnable === false;
  if (member && tenant) return 'both';
  if (tenant) return 'tenant';
  if (member) return 'member';
  return 'ok';
}

/** 停用原因词条键（中文原文）；启用时返回空串，调用方再经 t() 翻译 */
export function tenantDisabledReasonKey(item: TenantMembership): string {
  switch (tenantDisabledKind(item)) {
    case 'both': return '成员关系与租户均已停用';
    case 'tenant': return '租户已停用';
    case 'member': return '成员关系已停用';
    default: return '';
  }
}

/** 租户显示名称：名称 → 编码 → #编号 */
export function tenantNameOf(item: TenantMembership): string {
  return item.name || item.code || `#${item.tenantId}`;
}

/** 加入时间文本：空值与 0001 年占位显示为 -，其余去掉 T 与小数秒 */
export function formatJoinTime(value?: string | null): string {
  const text = (value ?? '').trim();
  if (!text || text.startsWith('0001-')) return '-';
  return text.replace('T', ' ').replace(/\.\d+/, '').replace(/(Z|[+-]\d{2}:\d{2})$/, '');
}

/** 当前租户的成员关系；管理后台或系统管理员进入非成员租户时返回 null */
export function findCurrentMembership(value: TenantMembershipResult): TenantMembership | null {
  return value.items.find((item) => isCurrentTenant(item, value.currentTenantId)) ?? null;
}

/**
 * 解析当前租户展示信息。
 *
 * 系统管理员可进入本人不是成员的租户，此时 /Auth/Tenants 的 items 没有对应条目，
 * 必须回退 /Auth/Info 的 tenantName（其次 tenantCode），不能显示空白。
 */
export function resolveCurrentTenant(value: TenantMembershipResult, user?: TenantUserLike | null): TenantCurrentView {
  const item = findCurrentMembership(value);
  if (item) return { name: tenantNameOf(item), code: item.code || '', isAdminConsole: false };

  const current = value.currentTenantId > 0 ? value.currentTenantId : toNumber(user?.tenantId);
  if (current <= 0) return { name: '', code: '', isAdminConsole: true };

  return {
    name: user?.tenantName || user?.tenantCode || `#${current}`,
    code: user?.tenantCode || '',
    isAdminConsole: false,
  };
}

/** 系统管理员身处租户内时显示“返回管理后台”入口 */
export function showReturnAdminConsole(value: TenantMembershipResult): boolean {
  return value.enableTenant && value.isSystemAdmin && value.currentTenantId !== 0;
}

/**
 * 构造切换请求。tenantId=0 必须原样保留（不能按真值过滤）。
 *
 * 旧租户头由请求钩子 stripTenantHeadersOnSwitch 在发出前移除，不在这里置空：
 * 空值头仍会出现在请求上，不如直接不发送。
 */
export function buildSwitchTenantRequest(tenantId: number): TenantSwitchRequest {
  if (!Number.isInteger(tenantId) || tenantId < 0) throw new RangeError(`Invalid tenantId: ${tenantId}`);
  return { params: { tenantId } };
}

/**
 * 请求钩子：切换租户请求发出前移除 X-Tenant / X-Tenant-Id。
 *
 * 服务端优先级为 X-Tenant > X-Tenant-Id > 查询参数 > Cookie，任何来源（附加请求头、旧会话）
 * 带上这两个头都会让本次请求仍按旧租户执行，覆盖 tenantId 与新写入的 Cookie。
 * 其他请求（如 /Auth/Tenants）保持原样，不改变既有行为。
 */
export function stripTenantHeadersOnSwitch<T extends { url?: string; headers?: unknown }>(config: T): T {
  if (!/\/Auth\/SwitchTenant(?:\?|$)/i.test(config.url ?? '')) return config;

  const headers = config.headers as Record<string, unknown> | undefined;
  if (headers) {
    for (const key of Object.keys(headers)) {
      if (/^x-tenant(-id)?$/i.test(key)) delete headers[key];
    }
  }
  return config;
}

/** 已有租户切换在进行：同一时刻只接受一次切换，重复调用直接拒绝 */
export class TenantSwitchBusyError extends Error {
  constructor() {
    super('A tenant switch is already in progress.');
    this.name = 'TenantSwitchBusyError';
  }
}

/** 是否为“切换进行中”拒绝；调用方应静默忽略 */
export function isTenantSwitchBusy(error: unknown): boolean {
  return error instanceof TenantSwitchBusyError;
}

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  response?: { status?: unknown; code?: unknown; message?: unknown; data?: unknown } | null;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 响应体取消息：业务 message 优先，兼容 ProblemDetails；HTML 错误页不当作消息 */
function messageFromBody(body: unknown): string {
  if (typeof body === 'string') {
    const text = body.trim();
    return text.startsWith('<') ? '' : text;
  }
  if (!body || typeof body !== 'object') return '';

  const data = body as Record<string, unknown>;
  for (const key of ['message', 'detail', 'title', 'error']) {
    const text = toText(data[key]);
    if (text) return text;
  }
  return '';
}

/** 401 或业务码 401/4001：保持全局未授权处理，页面不再重复提示 */
export function isUnauthorizedError(error: unknown): boolean {
  const e = error as ErrorLike | null;
  const response = e?.response;
  if (response?.status === 401) return true;
  // 只认数字业务码（与请求层的全局未授权判断一致）；字符串 "401" 等非预期形态按普通错误在页内显示
  const code = response?.code ?? e?.code;
  return code === 401 || code === 4001;
}

/**
 * 提取用户可读的错误消息。
 *
 * 共享包对业务码错误抛 ApiError（消息位于 response.message），对 HTTP 非 2xx 保留 AxiosError
 * （消息位于 response.data.message）。通用的 “status code / Network Error” 文案不对用户展示，
 * 一律回退到 fallback。
 */
export function tenantErrorMessage(error: unknown, fallback: string): string {
  // 响应形态不符合约定：只展示后端明确给出的消息，否则用页面文案，不暴露内部英文提示
  if (error instanceof TenantInvalidResponseError) return error.backendMessage || fallback;

  const e = error as ErrorLike | null;
  const fromData = messageFromBody(e?.response?.data);
  if (fromData) return fromData;

  const fromResponse = toText(e?.response?.message);
  if (fromResponse) return fromResponse;

  if (error instanceof Error) {
    const message = error.message.trim();
    if (message && !/status code|network error|failed to fetch|timeout of|^canceled$/i.test(message)) return message;
  }
  return fallback;
}
