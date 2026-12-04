// 列偏好：列序、隐藏覆盖与主键保护
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { applyColumnPrefs, fieldNameOf, visibleFields, type ColumnPrefs } from '@/lib/columnPrefs';

function field(name: string, extra: Record<string, unknown> = {}): FieldMapping {
  return {
    widget: 'text',
    field: { name, displayName: name, ...extra },
  } as FieldMapping;
}

const fields = [field('Id', { primaryKey: true }), field('Name'), field('Hidden', { visible: false }), field('Mail')];

describe('列偏好', () => {
  it('按用户列序重排，未列出的字段保持元数据原序', () => {
    const prefs: ColumnPrefs = { order: ['Mail', 'Name'], hidden: [] };
    const result = applyColumnPrefs(fields, prefs);
    expect(result.map(fieldNameOf)).toEqual(['Mail', 'Name', 'Id', 'Hidden']);
  });

  it('用户保留的列覆盖 visible=false；用户隐藏的列不可见', () => {
    const prefs: ColumnPrefs = { order: ['Hidden', 'Name'], hidden: ['Mail'] };
    const result = applyColumnPrefs(fields, prefs);
    expect(result.find((f) => fieldNameOf(f) === 'Hidden')?.field.visible).toBe(true);
    expect(result.find((f) => fieldNameOf(f) === 'Mail')?.field.visible).toBe(false);
    expect(visibleFields(result).map(fieldNameOf)).toEqual(['Hidden', 'Name', 'Id']);
  });

  it('主键列即使被隐藏也强制显示', () => {
    const result = applyColumnPrefs(fields, { order: [], hidden: ['id'] });
    expect(result.find((f) => fieldNameOf(f) === 'Id')?.field.visible).toBe(true);
  });

  it('固定列写入字段元数据', () => {
    const result = applyColumnPrefs(fields, { order: [], hidden: [], fixed: { Name: 'left', Mail: 'right' } });
    expect(result.find((f) => fieldNameOf(f) === 'Name')?.field.fixed).toBe('left');
    expect(result.find((f) => fieldNameOf(f) === 'Mail')?.field.fixed).toBe('right');
    expect(result.find((f) => fieldNameOf(f) === 'Id')?.field.fixed).toBeUndefined();
  });
});
