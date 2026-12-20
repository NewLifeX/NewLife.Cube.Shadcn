// 动态页 URL 作用域：租户入口 tenantId 在筛选、重置、分页、排序与切换租户时的保留规则
import { describe, expect, it } from 'vitest';
import {
  buildListParams,
  hasIndependentBusinessFilter,
  isSameViewOperation,
  isTenantMemberPath,
  pageScopeKey,
  parsePageScope,
} from '@/lib/listScope';

describe('租户列表入口作用域', () => {
  const scope = parsePageScope('?tenantId=12');

  it('解析有效 tenantId，忽略空值、0、负数与非法文本', () => {
    expect(scope).toEqual({ tenantId: '12' });
    expect(parsePageScope('tenantId=012')).toEqual({ tenantId: '12' });
    expect(parsePageScope('?tenantId=')).toEqual({});
    expect(parsePageScope('?tenantId=0')).toEqual({});
    expect(parsePageScope('?tenantId=-1')).toEqual({});
    expect(parsePageScope('?tenantId=abc')).toEqual({});
    expect(parsePageScope('?tenantId=1.5')).toEqual({});
  });

  it('初次请求携带 tenantId', () => {
    expect(buildListParams(scope)).toEqual({ tenantId: '12' });
  });

  it('筛选与重置后仍保留 tenantId，重置只清空筛选条件', () => {
    expect(buildListParams(scope, { search: { q: '张三', enable: 'true' } })).toEqual({
      tenantId: '12',
      q: '张三',
      enable: 'true',
    });
    expect(buildListParams(scope, { search: {} })).toEqual({ tenantId: '12' });
  });

  it('分页与排序参数保留 tenantId', () => {
    expect(buildListParams(scope, { extra: { pageIndex: 2, pageSize: 50 } })).toEqual({
      tenantId: '12',
      pageIndex: 2,
      pageSize: 50,
    });
    expect(buildListParams(scope, { sort: { field: 'CreateTime', desc: true } })).toEqual({
      tenantId: '12',
      sort: 'CreateTime',
      desc: true,
    });
  });

  it('搜索表单或附加参数中的 tenantId 不能覆盖入口租户', () => {
    expect(buildListParams(scope, { search: { tenantId: '99' }, extra: { tenantId: '100' } })).toEqual({ tenantId: '12' });
  });

  it('同路由切换租户时作用域键变化，且新请求不携带旧租户', () => {
    const next = parsePageScope('?tenantId=13');

    expect(pageScopeKey(scope)).toBe('tenantId=12');
    expect(pageScopeKey(next)).toBe('tenantId=13');
    expect(pageScopeKey(scope)).not.toBe(pageScopeKey(next));
    expect(buildListParams(next, { search: {} })).toEqual({ tenantId: '13' });
    expect(buildListParams(next, { search: {} })).not.toHaveProperty('tenantId', '12');
  });

  it('缺 tenantId 时生成普通列表参数，由后端给出入口错误', () => {
    const empty = parsePageScope('');
    expect(pageScopeKey(empty)).toBe('');
    expect(buildListParams(empty, { search: { q: 'x' } })).toEqual({ q: 'x' });
  });

  it('多选数组归一为逗号串，空数组移除', () => {
    const params = buildListParams(parsePageScope('?tenantId=5'), {
      search: { RoleId: [5, 6], DepartmentId: [], Name: '小牧' },
      extra: { TagIds: [1, 2], Empty: [] },
    });

    expect(params).toEqual({
      RoleId: '5,6',
      Name: '小牧',
      TagIds: '1,2',
      tenantId: '5',
    });
    expect(Object.keys(params)).not.toContain('DepartmentId');
    expect(Object.keys(params)).not.toContain('Empty');
  });
});

describe('确认/异步操作作用域快照', () => {
  it('同一路由与租户代数内有效', () => {
    expect(isSameViewOperation({ viewKey: '/Admin/TenantUser|tenantId=12', epoch: 3 }, '/Admin/TenantUser|tenantId=12', 3)).toBe(true);
  });

  it('切换到其他租户或路由后失效', () => {
    const operation = { viewKey: '/Admin/TenantUser|tenantId=12', epoch: 3 };
    expect(isSameViewOperation(operation, '/Admin/TenantUser|tenantId=13', 4)).toBe(false);
    expect(isSameViewOperation(operation, '/Admin/User|tenantId=12', 4)).toBe(false);
  });

  it('A→B→A 后即使视图键相同，旧代数也失效', () => {
    const oldA = { viewKey: '/Admin/TenantUser|tenantId=12', epoch: 3 };
    expect(isSameViewOperation(oldA, '/Admin/TenantUser|tenantId=12', 5)).toBe(false);
  });
});

describe('租户参数冲突与危险筛选', () => {
  it('有路由 tenantId 时剔除搜索/附加参数中的 TenantId 大小写变体，只保留唯一 tenantId', () => {
    const scope = parsePageScope('?tenantId=5');
    const params = buildListParams(scope, {
      search: { TenantId: '9', TENANTID: '8', tenantId: '7', q: '张三' },
      extra: { TenantID: '6', pageIndex: 2 },
    });

    expect(params).toEqual({ q: '张三', pageIndex: 2, tenantId: '5' });
    expect(Object.keys(params).filter((key) => key.toLowerCase() === 'tenantid')).toEqual(['tenantId']);
  });

  it('没有路由 tenantId 的其他实体页保留原 TenantId 筛选', () => {
    expect(buildListParams({}, { search: { TenantId: '9', q: 'x' } })).toEqual({ TenantId: '9', q: 'x' });
  });

  it('普通实体页 TenantId 是有效业务筛选；成员页排除租户参数', () => {
    expect(hasIndependentBusinessFilter({})).toBe(false);
    expect(hasIndependentBusinessFilter({ TenantId: '9' })).toBe(true);
    expect(hasIndependentBusinessFilter({ TenantId: '9' }, { excludeTenant: true })).toBe(false);
    expect(hasIndependentBusinessFilter({ tenantId: '5', q: '' }, { excludeTenant: true })).toBe(false);
    expect(hasIndependentBusinessFilter({ pageIndex: 2, pageSize: 20, sort: 'Name', desc: true })).toBe(false);
    expect(hasIndependentBusinessFilter({ TENANTID: '9', pageIndex: 1, sort: 'Name' }, { excludeTenant: true })).toBe(false);
  });

  it('成员页存在独立业务筛选时放行删除全部判断', () => {
    expect(hasIndependentBusinessFilter({ TenantId: '9', q: '张三' }, { excludeTenant: true })).toBe(true);
    expect(hasIndependentBusinessFilter({ enable: 'false' })).toBe(true);
  });
});

describe('租户成员入口路径识别', () => {
  it('按现有路由契约识别成员页，忽略大小写与结尾斜杠', () => {
    expect(isTenantMemberPath('/Admin/TenantUser')).toBe(true);
    expect(isTenantMemberPath('/admin/tenantuser/')).toBe(true);
    expect(isTenantMemberPath('/ADMIN/TENANTUSER?tenantId=5')).toBe(true);
    expect(isTenantMemberPath('\\Admin\\TenantUser')).toBe(true);
  });

  it('普通实体路径不识别为成员页', () => {
    expect(isTenantMemberPath('/Admin/User')).toBe(false);
    expect(isTenantMemberPath('/Admin/Tenant')).toBe(false);
    expect(isTenantMemberPath('/Admin/TenantUserLog')).toBe(false);
    expect(isTenantMemberPath('')).toBe(false);
  });
});
