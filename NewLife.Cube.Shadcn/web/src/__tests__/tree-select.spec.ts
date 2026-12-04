// 树选择：标签推断、排除自身分支、搜索保留祖先链、回填路径
import { describe, expect, it } from 'vitest';
import { buildTreeRows } from '@/lib/treeData';
import {
  collectAllTreeKeys,
  excludeTreeBranch,
  findTreePath,
  resolveTreeLabelField,
  searchTreeRows,
  treeLabelOf,
  treePathText,
} from '@/lib/treeSelect';

const rows = [
  { id: 1, parentId: 0, name: '根' },
  { id: 2, parentId: 1, name: '研发' },
  { id: 3, parentId: 1, name: '销售' },
  { id: 4, parentId: 2, name: '前端' },
];
const tree = buildTreeRows(rows, 'id', 'parentId');

describe('树选择工具', () => {
  it('推断标签字段并取值（缺字段回退主键）', () => {
    expect(resolveTreeLabelField(rows, 'id')).toBe('name');
    expect(resolveTreeLabelField([{ id: 1, title: 'T' }], 'id')).toBe('title');
    expect(resolveTreeLabelField([{ id: 1, amount: 5 }], 'id')).toBe('id');
    expect(treeLabelOf(rows[0]!, 'name', 'id')).toBe('根');
    expect(treeLabelOf({ id: 9 }, 'name', 'id')).toBe('9');
  });

  it('排除自身分支（连同后代），空键不排除', () => {
    const filtered = excludeTreeBranch(tree, 'id', '2');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.children!.map((child) => child.name)).toEqual(['销售']);
    expect(excludeTreeBranch(tree, 'id', '')).toBe(tree);
    // 不修改原树
    expect(tree[0]!.children).toHaveLength(2);
  });

  it('关键字搜索保留命中节点的祖先链', () => {
    const result = searchTreeRows(tree, 'id', 'name', '前端');
    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe('根');
    expect(result[0]!.children![0]!.name).toBe('研发');
    expect(result[0]!.children![0]!.children![0]!.name).toBe('前端');
    expect(searchTreeRows(tree, 'id', 'name', '')).toBe(tree);
    expect(searchTreeRows(tree, 'id', 'name', '不存在')).toEqual([]);
  });

  it('回填已选路径并可展示路径文本', () => {
    const path = findTreePath(tree, 'id', 4);
    expect(path.map((node) => node.name)).toEqual(['根', '研发', '前端']);
    expect(treePathText(path, 'name', 'id')).toBe('根 / 研发 / 前端');
    expect(findTreePath(tree, 'id', 99)).toEqual([]);
    expect([...collectAllTreeKeys(tree, 'id')].sort()).toEqual(['1', '2', '3', '4']);
  });
});
