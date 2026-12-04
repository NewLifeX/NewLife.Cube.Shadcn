/**
 * 树选择（父级字段）纯逻辑
 *
 * 在 `lib/treeData` 的树结构上提供选择器所需函数：
 * 标签字段推断、标签取值、关键字搜索（保留命中节点的祖先链）、
 * 排除自身分支（编辑时不能把父级选成自己或后代）与已选路径回填。
 */
import { getFieldValue } from '@newlifex/cube';
import type { TreeRow } from '@/lib/treeData';

/** 归一化键值：null/undefined 视为空串 */
function keyOf(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/** 标签字段候选（大小写不敏感，按优先级） */
const LABEL_CANDIDATES = ['name', 'displayname', 'title', 'label', 'text', 'fullname', 'code', 'key'];

/**
 * 推断树节点用于展示的字段。
 *
 * 优先命中常见名称字段（name/displayName/title…），否则取第一个非主键的文本字段；
 * 都没有时退回主键字段。
 *
 * @param rows 树行集（或扁平行集）
 * @param keyField 主键字段名
 */
export function resolveTreeLabelField(rows: Record<string, unknown>[], keyField: string): string {
  const key = keyField.toLowerCase();
  for (const candidate of LABEL_CANDIDATES) {
    for (const row of rows) {
      const hit = Object.keys(row).find((name) => name.toLowerCase() === candidate);
      if (hit && hit.toLowerCase() !== key) return hit;
    }
  }
  for (const row of rows) {
    const hit = Object.keys(row).find((name) => {
      if (name.toLowerCase() === key || name === 'children') return false;
      const value = row[name];
      return typeof value === 'string' && value.trim() !== '';
    });
    if (hit) return hit;
  }
  return keyField;
}

/** 节点标签文本 */
export function treeLabelOf(row: Record<string, unknown>, labelField: string, keyField: string): string {
  const label = getFieldValue(row, labelField);
  if (label !== null && label !== undefined && String(label) !== '') return String(label);
  return keyOf(getFieldValue(row, keyField));
}

/**
 * 排除自身分支（含全部后代）。
 *
 * 编辑记录时父级不能选自己，也不能选自己的后代，否则会形成环。
 *
 * @param rows 树行集
 * @param keyField 主键字段名
 * @param excludeKey 要排除的节点键（空值不排除）
 * @returns 新的树（不修改入参）
 */
export function excludeTreeBranch(rows: TreeRow[], keyField: string, excludeKey?: string | null): TreeRow[] {
  const target = keyOf(excludeKey);
  if (!target) return rows;
  const walk = (list: TreeRow[]): TreeRow[] =>
    list
      .filter((row) => keyOf(getFieldValue(row, keyField)) !== target)
      .map((row) => (row.children?.length ? { ...row, children: walk(row.children) } : { ...row }));
  return walk(rows);
}

/**
 * 关键字搜索树。
 *
 * 命中节点自身或其任一后代匹配时保留；命中后返回的树可直接全量展开。
 *
 * @param rows 树行集
 * @param keyField 主键字段名
 * @param labelField 标签字段名
 * @param keyword 关键字（空值返回原树）
 */
export function searchTreeRows(rows: TreeRow[], keyField: string, labelField: string, keyword?: string | null): TreeRow[] {
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text) return rows;
  const walk = (list: TreeRow[]): TreeRow[] => {
    const result: TreeRow[] = [];
    for (const row of list) {
      const children = row.children?.length ? walk(row.children) : [];
      const hit = treeLabelOf(row, labelField, keyField).toLowerCase().includes(text);
      if (hit || children.length) result.push({ ...row, children: children.length ? children : undefined });
    }
    return result;
  };
  return walk(rows);
}

/**
 * 回填已选值的祖先路径。
 *
 * @param rows 树行集
 * @param keyField 主键字段名
 * @param value 已选值
 * @returns 从根到该节点的节点序列；未命中返回空数组
 */
export function findTreePath(rows: TreeRow[], keyField: string, value: unknown): TreeRow[] {
  const target = keyOf(value);
  if (!target) return [];
  const walk = (list: TreeRow[], trail: TreeRow[]): TreeRow[] | null => {
    for (const row of list) {
      const next = [...trail, row];
      if (keyOf(getFieldValue(row, keyField)) === target) return next;
      if (row.children?.length) {
        const hit = walk(row.children, next);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(rows, []) ?? [];
}

/** 已选路径的展示文本（“根 / 子 / 孙”） */
export function treePathText(path: TreeRow[], labelField: string, keyField: string): string {
  return path.map((row) => treeLabelOf(row, labelField, keyField)).join(' / ');
}

/** 树的全部节点键（搜索时用于自动展开） */
export function collectAllTreeKeys(rows: TreeRow[], keyField: string): Set<string> {
  const keys = new Set<string>();
  const walk = (list: TreeRow[]) => {
    for (const row of list) {
      keys.add(keyOf(getFieldValue(row, keyField)));
      if (row.children?.length) walk(row.children);
    }
  };
  walk(rows);
  return keys;
}
