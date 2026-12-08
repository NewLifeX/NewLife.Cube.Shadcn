/**
 * 字段呈现规则：列表单元格、搜索控件与统计格式化
 *
 * 判定顺序与共享包 `resolveWidget` 保持一致（itemType → Map → lovCode → dataSource → CLR 类型），
 * 本文件只把抽象 widget / 元数据映射为「列表怎么画」「搜索怎么搜」「统计怎么显示」，
 * 不在皮肤里散落 type switch。
 */
import {
  asRecord,
  hasDataSource,
  resolveModelKey,
  timeSpanUnitOfDescription,
  type DataField,
  type FieldMapping,
  type FieldValidationError,
  type TimeSpanUnit,
} from '@newlifex/cube';
import { normalizeCron } from '@/lib/cron';

/** 搜索控件类型 */
export type SearchControlType =
  | 'keyword'
  | 'text'
  | 'bool'
  | 'single'
  | 'multi'
  | 'number'
  | 'numberRange'
  | 'dateRange'
  | 'datetimeRange'
  | 'timeRange'
  | 'area'
  | 'lov'
  | 'lovMulti'
  | 'timeSpanRange'
  | 'user'
  | 'map'
  | 'hidden';

/** 搜索控件描述 */
export interface SearchControl {
  type: SearchControlType;
  /** 提交参数名（区间取开始参数名） */
  name: string;
  /** 区间结束参数名 */
  end?: string;
  /** 是否为区间控件（单字段区间如数值区间为 true） */
  range?: boolean;
  /** 单选/多选选项 */
  options: { value: string; label: string }[];
  /** 时长存储单位 */
  unit?: TimeSpanUnit;
  /** 地区级联层级 */
  areaLevel?: number;
  /** 小数位（数值区间用） */
  scale?: number;
  /** 关联表信息（`map` 类型远程模糊搜索用） */
  provider?: MapProvider;
}

/**
 * 关联表信息（后端 `/meta.search` 的 `mapProvider`）
 *
 * 关联表大（用户、海量租户）时后端不下发 `dataSource`，前端按关键字远程检索，提交关联键。
 */
export interface MapProvider {
  /** 实体名，如 User / Tenant / Department */
  entity: string;
  /** 关联键字段名，如 Id */
  key: string;
  /** 关联表主显示字段名，如 Name */
  display: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
  /** 实体所属区域（后端按控制器命名空间反查 AreaBase 得出），如 Admin / Cube */
  area?: string;
}

/** 读取字段元数据里的关联表信息；缺失 entity 时返回 undefined */
export function mapProviderOf(field: DataField): MapProvider | undefined {
  const raw = metaOf(field, 'mapProvider');
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const entity = String(record.entity ?? record.Entity ?? '').trim();
  if (!entity) return undefined;
  return {
    entity,
    key: String(record.key ?? record.Key ?? 'Id').trim() || 'Id',
    display: String(record.display ?? record.Display ?? 'Name').trim() || 'Name',
    table: String(record.table ?? record.Table ?? '').trim() || undefined,
    // 新版后端下发 area（Admin / Cube）；旧版缺失时由 mapApiPath 回退静态表
    area: String(record.area ?? record.Area ?? '').trim() || undefined,
  };
}

/** 列表单元格类型 */
export type ListControlType =
  | 'key'
  | 'text'
  | 'bool'
  | 'enum'
  | 'tags'
  | 'link'
  | 'image'
  | 'file'
  | 'color'
  | 'icon'
  | 'number'
  | 'percent'
  | 'money'
  | 'gmk'
  | 'timespan'
  | 'date'
  | 'datetime'
  | 'time'
  | 'password'
  | 'html'
  | 'markdown'
  | 'json';

/** 列表单元格描述 */
export interface ListControl {
  type: ListControlType;
  /** 数据字典（枚举/映射） */
  dataSource?: Record<string, string>;
  /** 链接模板（支持 {Field} 占位） */
  url?: string;
  /** 链接目标 */
  target?: string;
  /** 链接文字（支持占位符） */
  linkText?: string;
  /** 悬浮提示模板 */
  title?: string;
  /** 超长截断字符数 */
  maxWidth?: number;
  /** 数值小数位 */
  scale?: number;
  /** 时长单位 */
  unit?: TimeSpanUnit;
  /** 单元格样式类 */
  className?: string;
  /** 链接是否走 AJAX 数据动作 */
  dataAction?: string;
}

/** 数值型 CLR 类型 */
const NUMBER_TYPES = new Set(['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal']);

/** 读取字段元数据的字符串属性（兼容 PascalCase） */
function metaOf(field: DataField, key: string): unknown {
  const raw = asRecord(field);
  if (raw[key] !== undefined) return raw[key];
  const pascal = key.charAt(0).toUpperCase() + key.slice(1);
  return raw[pascal];
}

/** 字段 ItemType（小写） */
export function itemTypeOf(field: DataField): string {
  return String(field.itemType ?? '').trim().toLowerCase();
}

/**
 * 提交前归一 Cron 表达式（星期英文缩写 → 数字）
 *
 * 与 `resolveWidget` 同口径：`itemType=cron` 的字段无论表单如何输入，提交前都归一一次。
 *
 * @param field 字段元数据
 * @param value 表单值
 * @returns 归一后的表达式；非 Cron 字段原样返回
 */
export function normalizeCronValue(field: DataField, value: unknown): unknown {
  if (itemTypeOf(field) !== 'cron') return value;
  if (value === null || value === undefined) return value;
  const text = String(value).trim();
  return text ? normalizeCron(text) : value;
}

/** 字段 CLR 类型（小写） */
export function typeNameOf(field: DataField): string {
  return String(field.typeName ?? '').trim().toLowerCase();
}

/** 是否数值类型 */
export function isNumericField(field: DataField): boolean {
  return NUMBER_TYPES.has(typeNameOf(field));
}

/** 是否布尔类型 */
export function isBooleanField(field: DataField): boolean {
  const type = typeNameOf(field);
  const itemType = itemTypeOf(field);
  return type === 'boolean' || type === 'bool' || itemType === 'switch' || itemType === 'boolean' || itemType === 'checkbox';
}

/** 数据字典选项 */
export function optionListOf(field: DataField): { value: string; label: string }[] {
  const dataSource = field.dataSource ?? (metaOf(field, 'dataSource') as Record<string, string> | undefined);
  if (!dataSource) return [];
  return Object.entries(dataSource).map(([value, label]) => ({ value, label: String(label) }));
}

/**
 * 解析搜索控件
 *
 * 优先级：`kind=keyword` 统一关键字 → `kind=range` 区间 → dataSource/枚举 → LOV → Map → CLR 类型。
 * 带 `dataSource` 的整型字段必须渲染下拉，不能落成数值区间；
 * 带 `mapProvider` 的外键在无 dataSource 时渲染远程模糊搜索（`map`），提交关联键；
 * 无数据源、无映射的纯数值列返回 `hidden`，调用方不渲染该条件。
 *
 * @param mapping 字段映射
 * @returns 搜索控件描述
 * @example resolveSearchControl({ widget: 'mapSelect', field: { name: 'RoleId', dataSource: { '1': '管理员' } } })
 */
export function resolveSearchControl(mapping: FieldMapping): SearchControl {
  const field = mapping.field;
  // 查询参数名取搜索项自身名称（如 dtStart）；meta.field 是区间对应的实体字段（如 UpdateTime），不能当参数名用
  const name = String(field.name);
  const end = metaOf(field, 'end') as string | undefined;
  const kind = metaOf(field, 'kind') as string | undefined;
  const options = optionListOf(field);
  const scale = typeof field.scale === 'number' ? field.scale : undefined;

  if (kind === 'keyword') return { type: 'keyword', name, options: [] };

  const numeric = isNumericField(field);
  // 关联表映射优先于数值区间：外键绝不能退化成「最小值/最大值」数字区间
  const provider = mapProviderOf(field);
  if (provider) return { type: 'map', name, options: [], provider, ...(end ? { end, range: true } : {}) };

  if (kind === 'range') {
    if (end) {
      const type = typeNameOf(field);
      if (type === 'datetime' || type === 'datetimeoffset') return { type: 'datetimeRange', name, end, options };
      if (type === 'date' || type === 'dateonly') return { type: 'dateRange', name, end, options };
      if (type === 'time') return { type: 'timeRange', name, end, options };
      if (type === 'timespan' || itemTypeOf(field).startsWith('timespan')) {
        return { type: 'timeSpanRange', name, end, options, unit: timeSpanUnitOfDescription(field.description) };
      }
      return numeric ? { type: 'numberRange', name, end, options, scale, range: true } : { type: 'text', name, end, options };
    }
    return numeric ? { type: 'numberRange', name, options, scale, range: true } : { type: 'text', name, options };
  }

  // 大基数关联（用户等）：远程模糊选择，提交关联编号
  if (itemTypeOf(field) === 'user') return { type: 'user', name, options: [] };

  if (isBooleanField(field)) return { type: 'bool', name, options: [] };

  if (options.length) {
    const multiple = field.multiple === true || itemTypeOf(field) === 'multipleselect' || itemTypeOf(field) === 'checkbox';
    return { type: multiple ? 'multi' : 'single', name, options };
  }

  if (field.lovCode) {
    const multiple = field.multiple === true || mapping.widget === 'lovMulti';
    return { type: multiple ? 'lovMulti' : 'lov', name, options };
  }

  const widget = mapping.widget;
  if (widget === 'area') {
    const level = Number((mapping.props?.areaLevel as number | undefined) ?? 3) || 3;
    return { type: 'area', name, options: [], areaLevel: level };
  }
  if (widget === 'mapSelect' || widget === 'select') {
    return { type: field.multiple ? 'multi' : 'single', name, options };
  }
  if (widget === 'date') return { type: 'dateRange', name, options };
  if (widget === 'datetime') return { type: 'datetimeRange', name, options };
  if (widget === 'time') return { type: 'timeRange', name, options };
  if (widget === 'number' || widget === 'mapInput') {
    // 已声明 kind/end 的数值区间在上方处理；这里只剩无区间的单值：同样按约定不渲染
    if (numeric) return { type: 'hidden', name, options };
    return { type: 'text', name, options };
  }
  if (widget === 'timeSpan') {
    return { type: 'timeSpanRange', name, options, unit: timeSpanUnitOfDescription(field.description) };
  }
  // 无数据源、无映射的纯数值列：区间查询对运维无意义，按约定不渲染该搜索项
  if (numeric) return { type: 'hidden', name, options };
  return { type: 'text', name, options };
}

/** 搜索字段与其控件描述 */
export interface SearchControlItem {
  field: FieldMapping;
  control: SearchControl;
}

/**
 * 拆分搜索项：关键字单独取出，其余条件保持原顺序。
 *
 * 关键字由页面固定在「搜索」按钮左侧渲染，不作为普通条件显示标签；
 * 只有关键字、没有其它条件时仍返回 keyword，调用方据此保留搜索区。
 *
 * @param fields 搜索字段元数据
 * @returns 关键字项与普通条件项
 * @example splitSearchControls([{ field: { name: 'q', kind: 'keyword' } }]).controls // []
 */
export function splitSearchControls(fields: FieldMapping[]): { keyword?: SearchControlItem; controls: SearchControlItem[] } {
  const controls: SearchControlItem[] = [];
  let keyword: SearchControlItem | undefined;
  for (const field of fields) {
    const control = resolveSearchControl(field);
    if (control.type === 'keyword') {
      keyword ??= { field, control };
      continue;
    }
    // 纯数值列约定不提供搜索项，直接不渲染
    if (control.type === 'hidden') continue;
    controls.push({ field, control });
  }
  return { keyword, controls };
}

/**
 * 解析列表单元格控件
 *
 * @param mapping 字段映射
 * @returns 单元格描述
 */
export function resolveListControl(mapping: FieldMapping): ListControl {
  const field = mapping.field;
  const itemType = itemTypeOf(field);
  const typeName = typeNameOf(field);
  const dataSource = field.dataSource;
  const url = field.url;
  const scale = typeof field.scale === 'number' ? field.scale : undefined;
  const base: ListControl = {
    type: 'text',
    title: metaOf(field, 'title') as string | undefined,
    maxWidth: typeof field.maxWidth === 'number' ? field.maxWidth : undefined,
    className: metaOf(field, 'class') as string | undefined,
    dataAction: metaOf(field, 'dataAction') as string | undefined,
    scale,
  };

  if (field.primaryKey) return { ...base, type: 'key' };
  if (itemType.startsWith('image') || itemType === 'avatar' || itemType === 'photo') return { ...base, type: 'image' };
  if (itemType.startsWith('file') || itemType === 'attachment' || itemType === 'files' || itemType === 'upload') {
    return { ...base, type: 'file' };
  }
  if (itemType === 'color') return { ...base, type: 'color' };
  if (itemType === 'icon') return { ...base, type: 'icon' };
  if (itemType === 'password') return { ...base, type: 'password' };
  if (itemType === 'html' || itemType === 'richtext') return { ...base, type: 'html' };
  if (itemType === 'markdown') return { ...base, type: 'markdown' };
  if (itemType === 'json') return { ...base, type: 'json' };
  if (isBooleanField(field)) return { ...base, type: 'bool' };
  if (url) {
    return {
      ...base,
      type: 'link',
      url,
      target: String(metaOf(field, 'target') ?? '_self'),
      linkText: metaOf(field, 'text') as string | undefined,
    };
  }
  if (dataSource && Object.keys(dataSource).length) {
    const multiple = field.multiple === true || itemType === 'multipleselect';
    return { ...base, type: multiple ? 'tags' : 'enum', dataSource };
  }
  if (field.mapField && (field.mapTypeName === 'String' || typeName === 'string')) return base;
  if (itemType === 'percent' || itemType === 'percentage') return { ...base, type: 'percent' };
  if (itemType === 'money') return { ...base, type: 'money' };
  if (itemType === 'gmk') return { ...base, type: 'gmk' };
  if (itemType.startsWith('timespan') || typeName === 'timespan') {
    return { ...base, type: 'timespan', unit: timeSpanUnitOfDescription(field.description) };
  }
  if (typeName === 'date' || typeName === 'dateonly') return { ...base, type: 'date' };
  if (typeName === 'datetime' || typeName === 'datetimeoffset') return { ...base, type: 'datetime' };
  if (typeName === 'time') return { ...base, type: 'time' };
  if (isNumericField(field) || mapping.widget === 'number' || mapping.widget === 'mapInput') return { ...base, type: 'number' };
  if (mapping.widget === 'switch') return { ...base, type: 'bool' };
  if (hasDataSource(field)) return { ...base, type: 'enum', dataSource: field.dataSource };
  return base;
}

// ── 格式化 ───────────────────────────────────────────────────────────

/**
 * 列宽区间：`minWidth` / `columnMaxWidth`
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 只对声明了区间的列生效；
 * 两值相等等价于固定宽度，未声明的列保持原宽度。
 */
export interface ColumnWidthRange {
  min: number;
  max: number;
}

/** 读取正数元数据（兼容 PascalCase） */
function positiveNumber(field: DataField, key: string): number | undefined {
  const value = Number(metaOf(field, key));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * 解析列宽区间
 *
 * @param field 列表字段元数据
 * @returns 有效区间；未声明 `minWidth` 时返回 undefined（保持原列宽）
 * @example resolveColumnWidthRange({ name: 'Remark', minWidth: 320, columnMaxWidth: 640 }) // { min: 320, max: 640 }
 */
export function resolveColumnWidthRange(field: DataField): ColumnWidthRange | undefined {
  const min = positiveNumber(field, 'minWidth');
  if (min === undefined) return undefined;
  const declaredMax = positiveNumber(field, 'columnMaxWidth');
  // 上限小于最小值是无效声明，按最小值固定
  const max = declaredMax !== undefined && declaredMax >= min ? declaredMax : min;
  return { min, max };
}

/**
 * 列宽提示：严格使用声明的最小/最大宽度。
 *
 * 声明了区间的列必须落在区间内——短内容不缩到下限以下、长内容不撑到上限以上；
 * 区间相等即固定宽度。未声明区间的列返回空对象，由调用方保持原定宽。
 *
 * @param range 列宽区间
 * @returns 可直接用于样式的最小/最大宽度
 * @example columnWidthHint({ min: 320, max: 640 }) // { minWidth: 320, maxWidth: 640 }
 */
export function columnWidthHint(range?: ColumnWidthRange): { minWidth?: number; maxWidth?: number } {
  if (!range) return {};
  return { minWidth: range.min, maxWidth: range.max };
}

/** 千分位数字（固定小数位，四舍五入） */
export function formatNumber(value: unknown, scale?: number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value === null || value === undefined || value === '' ? '' : String(value);
  const digits = Math.min(Math.max(scale ?? 0, 0), 10);
  const fixed = Math.abs(num).toFixed(digits);
  const [intPart = '0', frac] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${num < 0 ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

/** 百分比缩放倍数（对齐 MVC `GetPercentDivisor`） */
export function percentDivisor(description?: string | null): number {
  const text = description ?? '';
  if (text.includes('万分之一') || text.includes('1/10000')) return 10000;
  if (text.includes('千分之一') || text.includes('1/1000')) return 1000;
  if (text.includes('百分之一') || text.includes('1/100')) return 100;
  if (text.includes('十分之一') || text.includes('1/10')) return 10;
  return 1;
}

/**
 * 百分比格式化（0.1234 → 12.34%）
 *
 * 存储值默认是 0~1 的小数；字段描述声明「百分之一/千分之一…」时按对应倍数还原。
 * 小数位对齐 MVC：字段精度 ≥2 时取 `精度-2`，否则取整；未声明精度时保留两位。
 */
export function formatPercent(value: unknown, scale?: number, description?: string | null): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const divisor = percentDivisor(description);
  const digits = scale === undefined ? 2 : Math.min(Math.max(scale - 2, 0), 10);
  return `${((num / divisor) * 100).toFixed(digits)}%`;
}

/** 金额格式化（¥1,234.56） */
export function formatMoney(value: unknown, scale = 2): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return `¥${formatNumber(num, Math.max(scale, 0))}`;
}

/**
 * 容量格式化（GMK）：1024 进制，K/M/G/T 后缀
 *
 * @param value 字节数
 * @example formatGmk(1536) // '1.5K'
 */
export function formatGmk(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const abs = Math.abs(num);
  const units = [
    { limit: 1024 ** 4, suffix: 'T' },
    { limit: 1024 ** 3, suffix: 'G' },
    { limit: 1024 ** 2, suffix: 'M' },
    { limit: 1024, suffix: 'K' },
  ];
  for (const unit of units) {
    if (abs >= unit.limit) {
      const scaled = num / unit.limit;
      return `${Math.abs(scaled) >= 10 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '')}${unit.suffix}`;
    }
  }
  return String(Math.trunc(num));
}

/** 时长格式化（对齐 .NET TimeSpan.ToString：`d.hh:mm:ss` / `hh:mm:ss`） */
export function formatTimeSpan(value: unknown, unit: TimeSpanUnit = 'seconds'): string {
  let seconds = Number(value);
  if (!Number.isFinite(seconds)) return '';
  if (unit === 'milliseconds') seconds /= 1000;
  else if (unit === 'minutes') seconds *= 60;
  else if (unit === 'hours') seconds *= 3600;

  const negative = seconds < 0;
  let rest = Math.round(Math.abs(seconds));
  const days = Math.floor(rest / 86400);
  rest -= days * 86400;
  const hours = Math.floor(rest / 3600);
  rest -= hours * 3600;
  const minutes = Math.floor(rest / 60);
  const secs = rest - minutes * 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const body = `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
  return `${negative ? '-' : ''}${days > 0 ? `${days}.` : ''}${body}`;
}

/** 按列控件格式化文本（统计行、详情、导出预览共用） */export function formatListValue(control: ListControl, field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  switch (control.type) {
    case 'bool':
      return Number(value) !== 0 && value !== false ? 'true' : 'false';
    case 'enum':
    case 'tags': {
      const dict = control.dataSource ?? {};
      return String(value)
        .split(',')
        .map((key) => dict[key.trim()] ?? key.trim())
        .join(', ');
    }
    case 'number':
      return formatNumber(value, control.scale);
    case 'percent':
      return formatPercent(value, control.scale, field.description);
    case 'money':
      return formatMoney(value, control.scale ?? 2);
    case 'gmk':
      return formatGmk(value);
    case 'timespan':
      return formatTimeSpan(value, control.unit);
    case 'date':
      return String(value).replace('T', ' ').slice(0, 10);
    case 'datetime':
      return String(value).replace('T', ' ').slice(0, 19);
    case 'time':
      return String(value).slice(0, 8);
    default:
      return String(value);
  }
}

/** 统计行显示：主键列“总计”，其余按 ItemType 格式化 */
export function formatStatValue(mapping: FieldMapping, value: unknown): string {
  const control = resolveListControl(mapping);
  if (control.type === 'key') return '总计';
  return formatListValue(control, mapping.field, value);
}

/** 数值 CLR 类型（后端按数字绑定） */
const NUMERIC_TYPE_NAMES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte',
  'single', 'double', 'decimal', 'float', 'intptr', 'uintptr',
]);

/**
 * 表单值规范化：UI 控件输出字符串，后端按 CLR 类型绑定
 *
 * 数值、数值键枚举与数值映射键转 Number，多选合并为逗号串；
 * 否则提交会得到「JSON 值无法转换为 Int32/SexKinds」错误。
 */
export function normalizeFormValue(field: DataField, value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string' && value.trim() === '') return '';
  if (Array.isArray(value)) return value.map(String).join(',');

  const type = (field.typeName ?? '').trim().toLowerCase();
  let numeric = NUMERIC_TYPE_NAMES.has(type);
  const dataSource = field.dataSource;
  if (!numeric && dataSource && Object.keys(dataSource).length) {
    // 数据源键全为数字时，后端按数值枚举解析
    numeric =
      Object.keys(dataSource).every((key) => /^-?\d+$/.test(key)) &&
      !['string', 'boolean', 'datetime', 'guid', 'date', 'timespan'].includes(type);
  }
  if (!numeric && field.mapField && NUMERIC_TYPE_NAMES.has((field.mapTypeName ?? '').toLowerCase())) numeric = true;
  if (numeric) {
    const n = Number(value);
    return Number.isNaN(n) ? value : n;
  }
  if (type === 'boolean' || type === 'bool') {
    return value === true || value === 'true' || value === 1 || value === '1';
  }
  return value;
}

/**
 * 组装提交数据：按表单元数据取模型值，映射字段落到关联键
 *
 * @param fields 当前表单字段（新增或编辑）
 * @param model 表单模型
 * @param pkField 主键字段名
 * @param isEdit 是否编辑（携带主键）
 */
export function buildSubmitData(
  fields: FieldMapping[],
  model: Record<string, unknown>,
  pkField: string,
  isEdit: boolean,
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const mapping of fields) {
    const field = mapping.field;
    const key = resolveModelKey(field, model);
    if (!(key in model)) continue;
    const submitKey = field.mapField || field.name;
    data[submitKey] = normalizeCronValue(field, normalizeFormValue(field, model[key]));
  }
  if (isEdit) {
    const pkKey = resolveModelKey({ name: pkField }, model);
    const pkValue = model[pkKey] ?? model[pkField] ?? model[pkField.toLowerCase()];
    if (pkValue !== undefined && pkValue !== null && data[pkField] === undefined) data[pkField] = pkValue;
  }
  return data;
}

/**
 * 按字段 Category 分组：无分类字段归入默认组（键为空串）并置首，其余分类按首次出现顺序。
 *
 * @param fields 字段映射
 * @returns [分类, 字段列表] 数组；全部无分类时只有一个默认组
 */
export function groupFieldsByCategory(fields: FieldMapping[]): [string, FieldMapping[]][] {
  const defaults: FieldMapping[] = [];
  const map = new Map<string, FieldMapping[]>();
  for (const field of fields) {
    const value = asRecord(field.field).category;
    const key = value ? String(value).trim() : '';
    if (!key) {
      defaults.push(field);
      continue;
    }
    const list = map.get(key) ?? [];
    list.push(field);
    map.set(key, list);
  }
  const groups = [...map.entries()];
  if (defaults.length) groups.unshift(['', defaults]);
  return groups;
}

/**
 * 校验 JSON 字段语法。非空且无法解析时返回字段级错误。
 *
 * @param fields 表单字段
 * @param model 当前模型
 * @param message 错误文案
 * @returns 字段级错误
 */
export function validateJsonFields(fields: FieldMapping[], model: Record<string, unknown>, message: string): FieldValidationError[] {
  const errors: FieldValidationError[] = [];
  for (const mapping of fields) {
    const field = mapping.field;
    if ((field.itemType ?? '').toLowerCase() !== 'json') continue;

    const key = resolveModelKey(field, model);
    const value = model[key];
    if (value === null || value === undefined || String(value).trim() === '') continue;

    try {
      JSON.parse(String(value));
    } catch {
      errors.push({ name: field.name, message });
    }
  }
  return errors;
}

/** 格式化 JSON 文本用于只读详情；非法原文原样返回 */
export function formatJsonText(value: unknown, indent = 2): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  if (!text.trim()) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, Math.max(0, indent)) ?? text;
  } catch {
    return text;
  }
}

/** 列表单行摘要 */
export function jsonPreview(value: unknown, maxLength = 120): string {
  if (maxLength <= 0) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  let line = text.trim();
  try {
    line = JSON.stringify(JSON.parse(line));
  } catch {
    /* 非法原文按原样处理 */
  }
  line = line.replace(/[\r\n\t]+/g, ' ');
  return line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;
}
