// 字段呈现：搜索控件优先级、列表 ItemType 与统计格式化
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import {
  formatGmk,
  formatJsonText,
  formatNumber,
  formatPercent,
  formatStatValue,
  formatTimeSpan,
  groupFieldsByCategory,
  jsonPreview,
  resolveListControl,
  resolveSearchControl,
  splitSearchControls,
  validateJsonFields,
} from '@/lib/fieldControls';

function mapping(field: Record<string, unknown>, widget: FieldMapping['widget'] = 'text'): FieldMapping {
  return { widget, field: { name: String(field.name ?? 'F'), ...field } } as unknown as FieldMapping;
}

describe('JSON 字段', () => {
  it('格式化、摘要与非法保留', () => {
    expect(formatJsonText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formatJsonText('{bad')).toBe('{bad');
    expect(jsonPreview('{\n  "a": 1\n}', 5)).toBe('{"a":…');
  });

  it('非法 JSON 产生字段级错误', () => {
    const fields = [mapping({ name: 'Config', itemType: 'json' })];

    expect(validateJsonFields(fields, { Config: '{bad' }, 'JSON 格式不正确')).toEqual([
      { name: 'Config', message: 'JSON 格式不正确' },
    ]);
    expect(validateJsonFields(fields, { Config: '{"a":1}' }, 'JSON 格式不正确')).toEqual([]);
  });
});

describe('搜索控件', () => {
  it('带 dataSource 的整型字段渲染下拉而不是数值区间', () => {
    const control = resolveSearchControl(mapping({ name: 'RoleId', typeName: 'Int32', dataSource: { '1': '管理员', '2': '运营' } }));
    expect(control.type).toBe('single');
    expect(control.options).toHaveLength(2);
  });

  it('多选枚举与 dataSource 并集', () => {
    expect(resolveSearchControl(mapping({ name: 'Tags', itemType: 'multipleSelect', dataSource: { a: 'A' } })).type).toBe('multi');
  });

  it('布尔、日期区间与数值区间', () => {
    expect(resolveSearchControl(mapping({ name: 'Enable', typeName: 'Boolean' }, 'switch')).type).toBe('bool');

    const dateRange = resolveSearchControl(mapping({ name: 'Start', field: 'CreateTime', end: 'End', kind: 'range', typeName: 'DateTime' }));
    expect(dateRange).toMatchObject({ type: 'datetimeRange', name: 'Start', end: 'End' });

    const numberRange = resolveSearchControl(mapping({ name: 'Min', end: 'Max', kind: 'range', typeName: 'Decimal', scale: 2 }));
    expect(numberRange).toMatchObject({ type: 'numberRange', name: 'Min', end: 'Max', scale: 2 });
  });

  it('时长区间按字段描述推断单位', () => {
    const control = resolveSearchControl(
      mapping({ name: 'From', end: 'To', kind: 'range', typeName: 'TimeSpan', description: '耗时，单位毫秒' }, 'timeSpan'),
    );
    expect(control.type).toBe('timeSpanRange');
    expect(control.unit).toBe('milliseconds');
  });

  it('关键字、地区与 LOV', () => {
    expect(resolveSearchControl(mapping({ name: 'Q', kind: 'keyword' })).type).toBe('keyword');
    expect(resolveSearchControl(mapping({ name: 'AreaId', itemType: 'area3' }, 'area')).areaLevel).toBe(3);
    expect(resolveSearchControl(mapping({ name: 'City', lovCode: 'City' }, 'lov')).type).toBe('lov');
    expect(resolveSearchControl(mapping({ name: 'City', lovCode: 'City', multiple: true }, 'lovMulti')).type).toBe('lovMulti');
  });

  it('itemType=user 渲染远程用户选择', () => {
    const control = resolveSearchControl(mapping({ name: 'UserId', typeName: 'Int32', itemType: 'user' }));
    expect(control).toMatchObject({ type: 'user', name: 'UserId' });
  });

  it('字符串 dataSource 渲染下拉（日志类别/操作）', () => {
    const control = resolveSearchControl(
      mapping({ name: 'Category', typeName: 'String', dataSource: { Login: '登录', Logout: '退出' } }),
    );
    expect(control.type).toBe('single');
    expect(control.options).toEqual([
      { value: 'Login', label: '登录' },
      { value: 'Logout', label: '退出' },
    ]);
  });

  it('关键字项从普通条件中拆出，只有关键字时条件为空', () => {
    const keyword = mapping({ name: 'q', kind: 'keyword' });
    const name = mapping({ name: 'Name' });
    const parts = splitSearchControls([keyword, name]);
    expect(parts.keyword).toMatchObject({ control: { type: 'keyword', name: 'q' } });
    expect(parts.controls.map((item) => item.control.name)).toEqual(['Name']);
    expect(splitSearchControls([keyword]).controls).toEqual([]);
  });
});

describe('列表单元格', () => {
  it('主键、布尔、枚举、图片、文件与链接', () => {
    expect(resolveListControl(mapping({ name: 'Id', primaryKey: true })).type).toBe('key');
    expect(resolveListControl(mapping({ name: 'Enable', typeName: 'Boolean' })).type).toBe('bool');
    expect(resolveListControl(mapping({ name: 'State', dataSource: { '1': '启用' } })).type).toBe('enum');
    expect(resolveListControl(mapping({ name: 'Avatar', itemType: 'image' })).type).toBe('image');
    expect(resolveListControl(mapping({ name: 'File', itemType: 'file' })).type).toBe('file');
    expect(resolveListControl(mapping({ name: 'Detail', url: '/Admin/User/{Id}' })).type).toBe('link');
  });

  it('数值语义类型与时间类型', () => {
    expect(resolveListControl(mapping({ name: 'Rate', typeName: 'Double', itemType: 'Percent', scale: 2 })).type).toBe('percent');
    expect(resolveListControl(mapping({ name: 'Price', typeName: 'Decimal', itemType: 'Money' })).type).toBe('money');
    expect(resolveListControl(mapping({ name: 'Size', typeName: 'Int64', itemType: 'GMK' })).type).toBe('gmk');
    expect(resolveListControl(mapping({ name: 'Cost', typeName: 'Int32', itemType: 'TimeSpan', description: '单位秒' })).type).toBe('timespan');
    expect(resolveListControl(mapping({ name: 'Time', typeName: 'DateTime' })).type).toBe('datetime');
  });
});

describe('格式化', () => {
  it('千分位与固定小数', () => {
    expect(formatNumber(1234567.891, 2)).toBe('1,234,567.89');
    expect(formatNumber(-1234)).toBe('-1,234');
    expect(formatNumber('abc')).toBe('abc');
  });

  it('百分比按描述缩放', () => {
    expect(formatPercent(0.1234)).toBe('12.34%');
    expect(formatPercent(50, 2, '百分之一')).toBe('50%');
    expect(formatPercent(500, 2, '千分之一')).toBe('50%');
  });

  it('容量与时长', () => {
    expect(formatGmk(1536)).toBe('1.5K');
    expect(formatGmk(1024 ** 3)).toBe('1G');
    expect(formatTimeSpan(3725)).toBe('01:02:05');
    expect(formatTimeSpan(90061)).toBe('1.01:01:01');
    expect(formatTimeSpan(1500, 'milliseconds')).toBe('00:00:02');
  });

  it('统计行主键列显示“总计”，其余按 ItemType 格式化', () => {
    expect(formatStatValue(mapping({ name: 'Id', primaryKey: true }), 100)).toBe('总计');
    expect(formatStatValue(mapping({ name: 'Amount', typeName: 'Decimal', itemType: 'Money' }), 1234.5)).toBe('¥1,234.50');
    expect(formatStatValue(mapping({ name: 'Rate', typeName: 'Double', itemType: 'Percent', scale: 0 }), 0.5)).toBe('50%');
  });
});

describe('表单分组', () => {
  it('无分类字段归入默认组并置首，其余按首次出现顺序', () => {
    const groups = groupFieldsByCategory([
      mapping({ name: 'Name', category: '基本' }),
      mapping({ name: 'Enable' }),
      mapping({ name: 'Secret', category: ' 扩展 ' }),
      mapping({ name: 'Remark', category: '基本' }),
    ]);
    expect(groups.map(([category]) => category)).toEqual(['', '基本', '扩展']);
    expect(groups[0]?.[1].map((x) => x.field.name)).toEqual(['Enable']);
    expect(groups[1]?.[1].map((x) => x.field.name)).toEqual(['Name', 'Remark']);
  });

  it('全部无分类时只有一个默认组', () => {
    const groups = groupFieldsByCategory([mapping({ name: 'A' }), mapping({ name: 'B', category: '  ' })]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.[0]).toBe('');
  });
});
