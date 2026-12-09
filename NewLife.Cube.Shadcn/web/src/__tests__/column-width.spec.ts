// 列宽最小最大自适应（SPA-21s）
import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { columnWidthHint, resolveColumnWidthRange } from '@/lib/fieldControls';

/** 构造字段元数据（后端已下发 minWidth / columnMaxWidth，共享包类型尚未收录） */
function field(meta: Record<string, unknown>): DataField {
  return meta as unknown as DataField;
}

describe('列宽区间（SPA-21s）', () => {
  it('读取 minWidth / columnMaxWidth', () => {
    expect(resolveColumnWidthRange(field({ name: 'Remark', minWidth: 320, columnMaxWidth: 640 }))).toEqual({ min: 320, max: 640 });
    expect(resolveColumnWidthRange(field({ name: 'Action', minWidth: 120, columnMaxWidth: 220 }))).toEqual({ min: 120, max: 220 });
  });

  it('未声明区间时返回 undefined（保持原列宽）', () => {
    expect(resolveColumnWidthRange(field({ name: 'Name', typeName: 'String' }))).toBeUndefined();
    // 只声明上限时以默认下限 120 兜底
    expect(resolveColumnWidthRange(field({ name: 'Code', columnMaxWidth: 200 }))).toEqual({ min: 120, max: 200 });
  });

  it('区间相等等价固定宽度，写反的区间自动交换', () => {
    expect(columnWidthHint(resolveColumnWidthRange(field({ name: 'X', minWidth: 90, columnMaxWidth: 90 })))).toEqual({ minWidth: 90, maxWidth: 90 });
    expect(columnWidthHint(resolveColumnWidthRange(field({ name: 'Y', minWidth: 120, columnMaxWidth: 60 })))).toEqual({ minWidth: 60, maxWidth: 120 });
  });

  it('严格使用声明区间，不做 80/640 兜底', () => {
    expect(columnWidthHint({ min: 320, max: 640 })).toEqual({ minWidth: 320, maxWidth: 640 });
    expect(columnWidthHint({ min: 120, max: 220 })).toEqual({ minWidth: 120, maxWidth: 220 });
    expect(columnWidthHint(undefined)).toEqual({});
  });

  it('后端真实列宽（日志）逐组落在声明区间内', () => {
    // 实测 GET /api/Admin/Log/meta：Remark 320-640、Action 120-220、TraceId 80-160、CreateTime 90-160
    const cases: [string, number, number][] = [
      ['Remark', 320, 640],
      ['Action', 120, 220],
      ['TraceId', 80, 160],
      ['CreateTime', 90, 160],
    ];
    for (const [name, min, max] of cases) {
      expect(columnWidthHint(resolveColumnWidthRange(field({ name, minWidth: min, columnMaxWidth: max })))).toEqual({ minWidth: min, maxWidth: max });
    }
  });
});
