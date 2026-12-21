// 列表字段级链接（SPA-63r 行内入口）
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { fieldHref, fieldLinkText, linkTemplateHasValue } from '@/components/items/CellValue';

function mapping(field: Record<string, unknown>): FieldMapping {
  return { widget: 'text', field: { name: String(field.name ?? 'F'), ...field } } as unknown as FieldMapping;
}

describe('字段级链接（虚拟列）', () => {
  // 实测 GET /api/Admin/Tenant/meta：Members 列 displayName=成员、url=/Admin/TenantUser/Manage?tenantId={Id}
  const members = mapping({ name: 'Members', displayName: '成员', url: '/Admin/TenantUser/Manage?tenantId={Id}', target: '_self' });

  it('{Id} 占位替换为行值', () => {
    expect(fieldHref(members, { Id: 7, id: 7 })).toBe('/Admin/TenantUser/Manage?tenantId=7');
    expect(fieldHref(members, { id: 12 })).toBe('/Admin/TenantUser/Manage?tenantId=12');
  });

  it('虚拟列无值时段落文字回落到显示名', () => {
    expect(fieldLinkText(members, { Id: 7 })).toBe('成员');
  });

  it('未声明 url 的字段不产生链接', () => {
    expect(fieldHref(mapping({ name: 'Name' }), { Name: '总部' })).toBeUndefined();
  });

  it('声明 text 模板时优先使用模板文字', () => {
    const view = mapping({ name: 'Trace', displayName: '追踪', url: 'https://x/{TraceId}', text: '查看 {Id}' });
    expect(fieldLinkText(view, { Id: 3, TraceId: 'abc' })).toBe('查看 3');
    expect(fieldHref(view, { Id: 3, TraceId: 'abc' })).toBe('https://x/abc');
  });

  it('占位字段为空时不生成链接，空 TraceId 不再拼出坏地址', () => {
    const trace = mapping({ name: 'TraceId', displayName: '追踪', url: 'https://x/trace?id={TraceId}', text: '追踪' });
    expect(fieldHref(trace, { TraceId: '' })).toBeUndefined();
    expect(fieldHref(trace, {})).toBeUndefined();
    expect(fieldHref(trace, { TraceId: 'abc' })).toBe('https://x/trace?id=abc');
    expect(linkTemplateHasValue('/Admin/TenantUser/Manage?tenantId=1', {})).toBe(true);
  });
});
