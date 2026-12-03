/**
 * 树形列表工具
 *
 * 魔方树形实体（菜单/部门/地区）后端返回**扁平**行集，父字段是自引用外键。
 * 前端按父字段重建树，渲染缩进与展开/收起。
 */
import type { FieldMapping } from '@newlifex/cube';
import { asRecord, getFieldValue } from '@newlifex/cube';

/** 归一化键值：null/undefined 视为空串，其余转字符串 */
function normalizeKey(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/** 树节点（保留原始行字段并附加 children） */
export type TreeRow = Record<string, unknown> & { children?: TreeRow[] };

/**
 * 扁平行集 → 树形行集（不修改入参，返回浅拷贝节点）
 *
 * 父键为空、`0`、`-1` 或找不到对应父行的节点视为根节点；
 * 出现环导致无根时回退为原始扁平数据，避免整表消失。
 *
 * @param rows 后端返回的扁平行集
 * @param keyField 主键字段名
 * @param parentField 父字段名
 */
export function buildTreeRows(rows: Record<string, unknown>[], keyField: string, parentField: string): TreeRow[] {
  if (!rows.length) return [];

  const nodes = new Map<string, TreeRow>();
  for (const row of rows) {
    const key = normalizeKey(getFieldValue(row, keyField));
    // 同键重复（分页拼接等）保留首个，避免互相覆盖
    if (!nodes.has(key)) nodes.set(key, { ...row });
  }

  const roots: TreeRow[] = [];
  for (const node of nodes.values()) {
    const parentKey = normalizeKey(getFieldValue(node, parentField));
    // 0 / -1 是魔方约定的「无父」标记
    const isRootKey = !parentKey || parentKey === '0' || parentKey === '-1';
    const parent = isRootKey ? undefined : nodes.get(parentKey);
    if (parent && parent !== node) {
      (parent.children ??= []).push(node);
    } else {
      roots.push(node);
    }
  }

  // 环或无根时回退扁平，保证数据可见
  return roots.length ? roots : rows.map((row) => ({ ...row }));
}

/** 视为树形父字段的候选名（大小写不敏感） */
const TREE_PARENT_NAMES = ['parentid', 'parent', 'parentkey', 'pid'];

/**
 * 自动识别树形父字段
 *
 * 命中条件：列表字段中存在与主键不同名的父字段候选，且不是级联下拉映射字段。
 *
 * @param fields 列表字段
 * @param keyField 主键字段名
 * @returns 父字段名；非树形实体返回 undefined
 */
export function detectTreeField(fields: FieldMapping[], keyField: string): string | undefined {
  const key = (keyField || '').toLowerCase();
  for (const name of TREE_PARENT_NAMES) {
    const hit = fields.find((f) => String(asRecord(f.field).name ?? '').toLowerCase() === name);
    if (!hit) continue;
    const meta = asRecord(hit.field);
    if (meta.parentField) continue;
    if (String(meta.name ?? '').toLowerCase() === key) continue;
    const typeName = String(meta.typeName ?? '');
    if (/^(Int32|Int64|String|Guid)$/i.test(typeName) || typeName === '') return String(meta.name ?? '');
  }
  return undefined;
}

/**
 * 扁平化树节点（用于表格渲染）
 *
 * @param rows 树形行集
 * @param expanded 已展开节点键集合
 * @returns 带层级与是否可展开标记的行序列
 */
export function flattenTreeRows(
  rows: TreeRow[],
  expanded: Set<string>,
  keyField: string,
): { row: TreeRow; level: number; hasChildren: boolean }[] {
  const result: { row: TreeRow; level: number; hasChildren: boolean }[] = [];

  const walk = (list: TreeRow[], level: number) => {
    for (const row of list) {
      const hasChildren = !!row.children?.length;
      result.push({ row, level, hasChildren });
      if (hasChildren && expanded.has(normalizeKey(getFieldValue(row, keyField)))) walk(row.children!, level + 1);
    }
  };

  walk(rows, 0);
  return result;
}

/** 收集全部含子节点的节点键（默认全部展开） */
export function collectExpandableKeys(rows: TreeRow[], keyField: string): Set<string> {
  const keys = new Set<string>();
  const walk = (list: TreeRow[]) => {
    for (const row of list) {
      if (row.children?.length) {
        keys.add(normalizeKey(getFieldValue(row, keyField)));
        walk(row.children);
      }
    }
  };
  walk(rows);
  return keys;
}

/** 节点主键 */
export function treeKeyOf(row: TreeRow, keyField: string): string {
  return normalizeKey(getFieldValue(row, keyField));
}
