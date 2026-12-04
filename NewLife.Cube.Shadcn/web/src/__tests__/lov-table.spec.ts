// LOV 表格选择：元数据归一、关键字过滤、分页收敛、多选切换
import { describe, expect, it } from 'vitest';
import {
  enumMetaOf,
  filterLovRows,
  lovValuesOf,
  normalizeLovMeta,
  paginateRows,
  toLovRows,
  toggleLovValue,
  type LovOptionRow,
} from '@/lib/lovTable';

const listPayload = {
  meta: [
    {
      lovCode: 'List.User',
      type: 'LIST',
      name: '用户',
      valueField: 'id',
      labelField: 'name',
      listConfig: { pageable: true },
      searchFields: [{ field: 'name', title: '姓名' }],
      tableColumns: [
        { field: 'account', title: '账号' },
        { field: 'name', title: '姓名' },
      ],
    },
  ],
};

const enumPayload = {
  meta: [
    {
      lovCode: 'Enum.Status',
      type: 'ENUM',
      name: '状态',
      options: [
        { value: '0', label: '草稿' },
        { value: '1', label: '发布' },
      ],
    },
  ],
};

describe('LOV 表格选择', () => {
  it('归一化 LIST 元数据（字段、列、搜索字段、分页）', () => {
    const meta = normalizeLovMeta('List.User', listPayload)!;
    expect(meta.type).toBe('LIST');
    expect(meta.name).toBe('用户');
    expect(meta.valueField).toBe('id');
    expect(meta.labelField).toBe('name');
    expect(meta.pageable).toBe(true);
    expect(meta.columns.map((column) => column.field)).toEqual(['account', 'name']);
    expect(meta.searchFields[0]!.field).toBe('name');
    expect(normalizeLovMeta('x', {})).toBeNull();
  });

  it('归一化 ENUM 选项并构造选项行', () => {
    const meta = normalizeLovMeta('Enum.Status', enumPayload)!;
    expect(meta.type).toBe('ENUM');
    expect(meta.enumRows.map((row) => row.label)).toEqual(['草稿', '发布']);
    expect(enumMetaOf('Enum.X', [{ value: 'a', label: 'A' }]).enumRows[0]!.value).toBe('a');
  });

  it('关键字过滤匹配标签、值以及行内其它标量字段', () => {
    const meta = normalizeLovMeta('List.User', listPayload)!;
    const rows = toLovRows(meta, [
      { id: 1, name: '张三', account: 'zhang' },
      { id: 2, name: '李四', account: 'li' },
    ]);
    expect(filterLovRows(rows, '张').map((row) => row.value)).toEqual(['1']);
    expect(filterLovRows(rows, 'zhang').map((row) => row.value)).toEqual(['1']);
    expect(filterLovRows(rows, 'li').map((row) => row.value)).toEqual(['2']);
    expect(filterLovRows(rows, '')).toBe(rows);
  });

  it('分页收敛越界页码并返回总数', () => {
    const rows: LovOptionRow[] = Array.from({ length: 25 }, (_, index) => ({
      value: String(index),
      label: String(index),
      raw: {},
    }));
    const page = paginateRows(rows, 3, 10);
    expect(page).toMatchObject({ total: 25, pages: 3, page: 3 });
    expect(page.rows).toHaveLength(5);
    expect(paginateRows(rows, 99, 10).page).toBe(3);
    expect(paginateRows(rows, 0, 10).page).toBe(1);
    expect(paginateRows([], 1, 10)).toEqual({ rows: [], total: 0, pages: 1, page: 1 });
  });

  it('多选切换与逗号串解析', () => {
    expect(toggleLovValue(['1', '2'], '3', true)).toEqual(['1', '2', '3']);
    expect(toggleLovValue(['1', '2'], '1', false)).toEqual(['2']);
    expect(lovValuesOf('1, 2,,3')).toEqual(['1', '2', '3']);
    expect(lovValuesOf([1, 2])).toEqual(['1', '2']);
    expect(lovValuesOf(null)).toEqual([]);
  });
});
