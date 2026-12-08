// 列宽最小最大自适应（SPA-21s）
import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { columnWidthHint, resolveColumnWidthRange } from '@/lib/fieldControls';

/** 构造字段元数据（后端已下发 minWidth / columnMaxWidth，共享包类型尚未收录） */
function field(meta: Record<string, unknown>): DataField {
  return meta as unknown as DataField;
}

describe('列宽区间（SPA-21s）', () => {
  it('读取 minWidth / columnMaxWidth 并兼容 PascalCase', () => {
    expect(resolveColumnWidthRange(field({ name: 'Remark', minWidth: 320, columnMaxWidth: 640 }))).toEqual({ min: 320, max: 640 });
    expect(resolveColumnWidthRange(field({ name: 'Action', MinWidth: 120, ColumnMaxWidth: 220 }))).toEqual({ min: 120, max: 220 });
  });

  it('未声明 minWidth 时返回 undefined（保持原列宽）', () => {
    expect(resolveColumnWidthRange(field({ name: 'Name', typeName: 'String' }))).toBeUndefined();
    expect(resolveColumnWidthRange(field({ name: 'Code', columnMaxWidth: 200 }))).toBeUndefined();
  });

  it('区间相等等价固定宽度，上限小于下限按固定宽度处理', () => {
    expect(columnWidthHint(resolveColumnWidthRange(field({ name: 'X', minWidth: 90, columnMaxWidth: 90 })))).toEqual({ minWidth: 90, maxWidth: 90 });
    expect(columnWidthHint(resolveColumnWidthRange(field({ name: 'Y', minWidth: 120, columnMaxWidth: 60 })))).toEqual({ minWidth: 120, maxWidth: 120 });
  });

  it('宽列只做上限约束，窄列只做下限约束', () => {
    expect(columnWidthHint({ min: 320, max: 640 })).toEqual({ minWidth: 80, maxWidth: 640 });
    expect(columnWidthHint({ min: 40, max: 160 })).toEqual({ minWidth: 40, maxWidth: 640 });
    expect(columnWidthHint(undefined)).toEqual({});
  });
});
