// 租户成员管理与新增表单查询参数预填（SPA-63r）
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { filterTenantRoles, memberGuard, normalizeMembers, TENANT_USER_ENDPOINT, toMemberFlag, toTenantInfo, toTenantMember } from '@/lib/tenantMembers';
import { applyQueryDefaults } from '@/lib/queryDefaults';

function mapping(field: Record<string, unknown>): FieldMapping {
  return { widget: 'text', field: { name: String(field.name ?? 'F'), ...field } } as unknown as FieldMapping;
}

describe('成员行归一', () => {
  it('兼容 PascalCase 与布尔字符串', () => {
    const member = toTenantMember({ Id: 9, UserId: 3, UserName: 'alice', DisplayName: '爱丽丝', RoleNames: '管理员', Enable: '1', CreateTime: '2026-01-02T03:04:05' });
    expect(member).toMatchObject({ id: 9, userId: 3, userName: 'alice', displayName: '爱丽丝', roleNames: '管理员', enable: true });
    expect(toMemberFlag(0)).toBe(false);
    expect(toMemberFlag('true')).toBe(true);
  });

  it('缺编号的行被丢弃，信封/分页两种形态都能解包', () => {
    expect(toTenantMember({ UserId: 3 })).toBeNull();
    const list = normalizeMembers({ data: [{ id: 1, userId: 2, userName: 'a' }, { id: 2 }] });
    expect(list).toHaveLength(1);
    expect(normalizeMembers({ data: { rows: [{ id: 3, userId: 4 }] } })[0]).toMatchObject({ id: 3, userId: 4 });
  });

  it('租户信息读取管理员与启用角色', () => {
    expect(toTenantInfo({ data: { Id: 5, Name: '总部', ManagerId: 1, RoleIds: '2,3' } })).toEqual({
      id: 5,
      name: '总部',
      managerId: 1,
      roleIds: [2, 3],
    });
    expect(filterTenantRoles([{ id: 1, name: 'A' }, { id: 2, name: 'B' }], [2])).toEqual([{ id: 2, name: 'B' }]);
  });
});

describe('成员操作保护', () => {
  it('租户管理员与自己不可随意移除', () => {
    expect(memberGuard(1, 1, 9)).toBe('admin');
    expect(memberGuard(9, 1, 9)).toBe('self');
    expect(memberGuard(5, 1, 9)).toBeNull();
  });

  it('成员请求打到带区域段的 /Admin/TenantUser（实测 /api/TenantUser 404）', () => {
    expect(TENANT_USER_ENDPOINT).toBe('/Admin/TenantUser');
    expect(TENANT_USER_ENDPOINT.startsWith('/Admin/')).toBe(true);
  });
});

describe('新增表单查询参数预填', () => {
  const fields = [mapping({ name: 'TenantId', typeName: 'Int32' }), mapping({ name: 'Remark', typeName: 'String' })];

  it('同名字段按类型预填，未匹配的保持不变', () => {
    expect(applyQueryDefaults(fields, {}, '?tenantId=3')).toEqual({ TenantId: 3 });
    expect(applyQueryDefaults(fields, {}, '?remark=hi')).toEqual({ Remark: 'hi' });
  });

  it('已有模型值不覆盖，空查询原样返回', () => {
    const model = { TenantId: 8 };
    expect(applyQueryDefaults(fields, model, '?tenantId=3')).toBe(model);
    expect(applyQueryDefaults(fields, model, '')).toBe(model);
  });
});
