/**
 * 列偏好（用户级持久化）
 *
 * `/meta` 的 `list` 是全部可用列，`visible:false` 仅表示默认不显示；
 * 用户勾选与排序保存在浏览器，**用户偏好覆盖 `visible=false`**。
 * 新字段（未参与过配置）沿用 `/meta` 的 `visible` 默认值，避免升级后列凭空消失。
 */
import type { FieldMapping } from '@newlifex/cube';
import { asRecord } from '@newlifex/cube';

/** 列偏好：列序、隐藏列与固定列（字段名，大小写不敏感） */
export interface ColumnPrefs {
  /** 列序；未列出的字段按元数据原序排在后面 */
  order: string[];
  /** 隐藏列 */
  hidden: string[];
  /** 固定列：`left`/`right`，未列出的不固定 */
  fixed?: Record<string, 'left' | 'right'>;
}

const PREFIX = 'cube-columns:';

/** 字段元数据（兼容 camelCase / PascalCase） */
function fieldMeta(field: FieldMapping): { name: string; visible?: boolean; primaryKey?: boolean } {
  const raw = asRecord(field.field);
  return {
    name: String(raw.name ?? raw.Name ?? ''),
    visible: (raw.visible ?? raw.Visible) as boolean | undefined,
    primaryKey: (raw.primaryKey ?? raw.PrimaryKey) as boolean | undefined,
  };
}

/**
 * 列偏好存储键：按用户 + 页面路径分桶
 *
 * @param type 实体路径前缀（如 `/Admin/User`）
 * @param userKey 用户标识（编号或名称）；未登录时为空
 */
export function columnPrefsKey(type: string, userKey?: string | number | null): string {
  const user = userKey ? String(userKey) : 'guest';
  return `${PREFIX}${user}:${(type || '/').toLowerCase()}`;
}

/** 取存储介质；隐私模式/被禁用时返回 null */
function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * 读取列偏好
 *
 * @param type 实体路径前缀
 * @param userKey 用户标识
 * @returns 偏好；未配置或解析失败返回 null
 */
export function loadColumnPrefs(type: string, userKey?: string | number | null): ColumnPrefs | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(columnPrefsKey(type, userKey));
    if (!raw) return null;
    const obj = JSON.parse(raw) as Partial<ColumnPrefs>;
    return {
      order: Array.isArray(obj.order) ? obj.order.map(String) : [],
      hidden: Array.isArray(obj.hidden) ? obj.hidden.map(String) : [],
      fixed: obj.fixed && typeof obj.fixed === 'object' ? { ...obj.fixed } : {},
    };
  } catch {
    return null;
  }
}

/**
 * 保存列偏好
 *
 * @param type 实体路径前缀
 * @param prefs 列序与隐藏列
 * @param userKey 用户标识
 */
export function saveColumnPrefs(type: string, prefs: ColumnPrefs, userKey?: string | number | null): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(
      columnPrefsKey(type, userKey),
      JSON.stringify({ order: prefs.order ?? [], hidden: prefs.hidden ?? [], fixed: prefs.fixed ?? {} }),
    );
  } catch {
    /* 配额不足/隐私模式：仅本次生效，不打断页面 */
  }
}

/**
 * 清除列偏好（恢复默认）
 *
 * @param type 实体路径前缀
 * @param userKey 用户标识
 */
export function clearColumnPrefs(type: string, userKey?: string | number | null): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(columnPrefsKey(type, userKey));
  } catch {
    /* 忽略 */
  }
}

/** 克隆字段并覆盖可见性（保持 FieldMapping 其它属性不变） */
function withVisible(field: FieldMapping, visible: boolean): FieldMapping {
  if (fieldMeta(field).visible === visible) return field;
  return { ...field, field: { ...field.field, visible } };
}

/**
 * 应用列偏好：按用户列序重排，并覆盖显隐
 *
 * - 用户隐藏的列 → `visible=false`；
 * - 用户保留（在 order 中）的列 → `visible=true`，即浏览器偏好覆盖 `/meta` 的 `visible=false`；
 * - 未参与过配置的新字段 → 沿用 `/meta` 的 `visible`。
 *
 * 主键列始终保留，避免勾错后无法定位记录。
 *
 * @param fields `/meta.list` 全量字段
 * @param prefs 列偏好；为空时原样返回
 * @returns 应用偏好后的字段数组（新对象，不修改入参）
 */
export function applyColumnPrefs(fields: FieldMapping[], prefs: ColumnPrefs | null): FieldMapping[] {
  if (!prefs) return fields;

  const lower = (s: string) => s.toLowerCase();
  const hidden = new Set(prefs.hidden.map(lower));
  const order = prefs.order.map(lower);
  const known = new Set(order);
  const byName = new Map(fields.map((f) => [lower(fieldMeta(f).name), f]));
  const ordered: FieldMapping[] = [];

  for (const name of order) {
    const field = byName.get(name);
    if (field) {
      ordered.push(field);
      byName.delete(name);
    }
  }
  for (const field of fields) {
    if (byName.has(lower(fieldMeta(field).name))) ordered.push(field);
  }

  return ordered.map((field) => {
    const meta = fieldMeta(field);
    const name = lower(meta.name);
    const fixed = prefs.fixed?.[meta.name] ?? prefs.fixed?.[name];
    const withFixed = fixed && field.field.fixed !== fixed ? { ...field, field: { ...field.field, fixed } } : field;
    if (meta.primaryKey) return withVisible(withFixed, true);
    if (hidden.has(name)) return withVisible(withFixed, false);
    if (known.has(name)) return withVisible(withFixed, true);
    return withFixed;
  });
}

/** 过滤出可见字段（主键列强制显示） */
export function visibleFields(fields: FieldMapping[]): FieldMapping[] {
  return fields.filter((f) => {
    const meta = fieldMeta(f);
    return meta.primaryKey || meta.visible !== false;
  });
}

/** 读取字段名（供列设置组件使用，大小写不敏感） */
export function fieldNameOf(field: FieldMapping): string {
  return fieldMeta(field).name;
}

/** 读取字段显示名 */
export function fieldLabelOf(field: FieldMapping): string {
  const raw = asRecord(field.field);
  return String(raw.displayName ?? raw.DisplayName ?? fieldNameOf(field));
}

/** 是否主键字段 */
export function isPrimaryKeyField(field: FieldMapping): boolean {
  return fieldMeta(field).primaryKey === true;
}
