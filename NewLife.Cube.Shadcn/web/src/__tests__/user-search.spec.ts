// 远程用户搜索：响应解包、大小写兼容与下拉标签
import { describe, expect, it } from 'vitest';
import { normalizeUserSearchBody, toUserOption, toUserSearchItem } from '@/lib/userSearch';

describe('用户模糊搜索', () => {
  it('归一用户行并兼容 PascalCase', () => {
    const item = toUserSearchItem({ Id: 7, Code: 'alice', Name: 'alice', DisplayName: '爱丽丝' });
    expect(item).toEqual({ id: 7, code: 'alice', name: 'alice', displayName: '爱丽丝' });
    expect(toUserOption(item!)).toEqual({ value: 7, label: '爱丽丝（alice）' });
  });

  it('名称缺失时回退代码或编号', () => {
    expect(toUserOption({ id: 8, code: 'bob' })).toEqual({ value: 8, label: 'bob' });
    expect(toUserOption({ id: 9 })).toEqual({ value: 9, label: '#9' });
  });

  it('解包信封并丢弃编号非法的行', () => {
    expect(normalizeUserSearchBody({ code: 0, data: [{ id: 1, name: 'A' }, { id: 0, name: 'bad' }] })).toEqual([
      { id: 1, name: 'A' },
    ]);
    expect(normalizeUserSearchBody([{ Id: 2, Name: 'B' }])).toEqual([{ id: 2, name: 'B' }]);
    expect(normalizeUserSearchBody(null)).toEqual([]);
  });

  it('非法编号返回 null', () => {
    expect(toUserSearchItem({ id: 0 })).toBeNull();
    expect(toUserSearchItem({ name: 'A' })).toBeNull();
  });
});
