// 树形列表：父子重建、展开扁平化与环回退
import { describe, expect, it } from 'vitest';
import { buildTreeRows, collectExpandableKeys, detectTreeField, flattenTreeRows } from '@/lib/treeData';
import type { FieldMapping } from '@newlifex/cube';

const rows = [
  { id: 1, parentId: 0, name: '根' },
  { id: 2, parentId: 1, name: '子一' },
  { id: 3, parentId: 1, name: '子二' },
  { id: 4, parentId: 2, name: '孙' },
];

describe('树形列表', () => {
  it('按父字段重建树并保留全部节点', () => {
    const tree = buildTreeRows(rows, 'id', 'parentId');
    expect(tree).toHaveLength(1);
    expect(tree[0]!.children).toHaveLength(2);
    expect(tree[0]!.children![0]!.children![0]!.name).toBe('孙');
  });

  it('展开状态决定扁平化行数与层级', () => {
    const tree = buildTreeRows(rows, 'id', 'parentId');
    const all = collectExpandableKeys(tree, 'id');
    expect([...all].sort()).toEqual(['1', '2']);

    expect(flattenTreeRows(tree, new Set(), 'id')).toHaveLength(1);
    expect(flattenTreeRows(tree, all, 'id')).toHaveLength(4);
    const grandchild = flattenTreeRows(tree, all, 'id').find((item) => item.row.name === '孙');
    expect(grandchild?.level).toBe(2);
  });

  it('父键缺失或成环时回退扁平数据，避免整表消失', () => {
    const cycle = [
      { id: 1, parentId: 2, name: 'A' },
      { id: 2, parentId: 1, name: 'B' },
    ];
    expect(buildTreeRows(cycle, 'id', 'parentId')).toHaveLength(2);
    expect(buildTreeRows([], 'id', 'parentId')).toEqual([]);
  });

  it('自动识别 ParentId 字段，排除普通映射字段', () => {
    const mappings = [
      { widget: 'text', field: { name: 'Id', typeName: 'Int32' } },
      { widget: 'select', field: { name: 'ParentId', typeName: 'Int32' } },
      { widget: 'select', field: { name: 'AreaId', typeName: 'Int32', parentField: 'ParentId' } },
    ] as FieldMapping[];
    expect(detectTreeField(mappings, 'Id')).toBe('ParentId');
    expect(detectTreeField([mappings[0]!], 'Id')).toBeUndefined();
  });
});
