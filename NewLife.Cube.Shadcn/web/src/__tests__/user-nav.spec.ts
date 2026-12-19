import { describe, expect, it } from 'vitest';
import {
  adminLink,
  matchAdminUserPath,
  normalizeUserNavPath,
  parsePositiveId,
  resolveAdminTargetId,
  resolveUserNav,
  shouldShowUserNavSkeleton,
} from '@/lib/userNav';

const admin = { isSystemAdmin: true, enableTenant: true };
const plain = { isSystemAdmin: false, enableTenant: true };

describe('用户导航 UserNav 上下文判定', () => {
  it('归一化路径：忽略查询串、片段、尾斜杠与大小写', () => {
    expect(normalizeUserNavPath('/Admin/User/Detail/?Id=1#x')).toBe('/admin/user/detail');
    expect(normalizeUserNavPath('profile/security')).toBe('/profile/security');
    expect(normalizeUserNavPath('')).toBe('/');
  });

  it('目标 id 只接受正整数，拒绝 0、负数、小数、数组与非数字', () => {
    expect(parsePositiveId('1024')).toBe(1024);
    expect(parsePositiveId(' 42 ')).toBe(42);
    expect(parsePositiveId(7)).toBe(7);
    for (const bad of ['0', '-1', '1.5', '01', 'abc', '', ' ', '1e3', ['1', '2'], null, undefined, {}, 0, -2, 1.5, NaN, Infinity]) {
      expect(parsePositiveId(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('本人账户：资料 / 账号安全 / 我的租户，按路径激活', () => {
    const profile = resolveUserNav({ path: '/profile', user: { enableTenant: true } });
    expect(profile?.context).toBe('self');
    expect(profile?.targetId).toBeNull();
    expect(profile?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(profile?.items.map((item) => item.to)).toEqual(['/profile', '/profile/security', '/profile/tenants']);
    expect(profile?.items.map((item) => item.labelKey)).toEqual(['资料', '账号安全', '我的租户']);
    expect(profile?.items.filter((item) => item.active).map((item) => item.key)).toEqual(['profile']);

    const security = resolveUserNav({ path: '/profile/security', user: { enableTenant: true } });
    expect(security?.activeKey).toBe('security');
    expect(security?.items.filter((item) => item.active).map((item) => item.key)).toEqual(['security']);
  });

  it('我的租户只在多租户开启时出现；已在租户页时不因开关短暂为假而消失', () => {
    const off = resolveUserNav({ path: '/profile', user: { enableTenant: false } });
    expect(off?.items.map((item) => item.key)).toEqual(['profile', 'security']);
    const missing = resolveUserNav({ path: '/profile/security', user: null });
    expect(missing?.items.map((item) => item.key)).toEqual(['profile', 'security']);

    const onTenants = resolveUserNav({ path: '/profile/tenants', user: { enableTenant: false } });
    expect(onTenants?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(onTenants?.activeKey).toBe('tenants');

    const enabled = resolveUserNav({ path: '/profile', user: { enableTenant: true } });
    expect(enabled?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
  });

  it('系统管理员查看用户：六项齐全、链接携带同一个目标 id', () => {
    const state = resolveUserNav({ path: '/Admin/User/Detail', query: { Id: '1024' }, user: admin });
    expect(state?.context).toBe('admin');
    expect(state?.targetId).toBe(1024);
    expect(state?.activeKey).toBe('detail');
    expect(state?.items.map((item) => item.key)).toEqual(['detail', 'connects', 'token', 'oauth', 'log', 'notify']);
    expect(state?.items.map((item) => item.labelKey)).toEqual(['资料详情', '关联账号', '令牌', 'OAuth 日志', '操作日志', '通知记录']);
    expect(state?.items.map((item) => item.to)).toEqual([
      '/Admin/User/Detail?Id=1024',
      '/Admin/UserConnect?userId=1024',
      '/Admin/UserToken?userId=1024',
      '/Admin/OAuthLog?userId=1024',
      '/Admin/Log?userId=1024',
      '/Admin/NotificationRecord?userId=1024&channel=InApp',
    ]);
    expect(state?.items.filter((item) => item.active).map((item) => item.key)).toEqual(['detail']);
  });

  it('Edit 激活资料详情；各用户页分别激活自己的项且保持 id', () => {
    const edit = resolveUserNav({ path: '/Admin/User/Edit', query: { ID: 55 }, user: admin });
    expect(edit?.activeKey).toBe('detail');
    expect(edit?.items.find((item) => item.key === 'connects')?.to).toBe('/Admin/UserConnect?userId=55');

    const connects = resolveUserNav({ path: '/Admin/UserConnect', query: { userId: '55' }, user: admin });
    expect(connects?.activeKey).toBe('connects');
    expect(connects?.items.find((item) => item.key === 'detail')?.to).toBe('/Admin/User/Detail?Id=55');

    expect(resolveUserNav({ path: '/Admin/UserToken', query: { userid: '55' }, user: admin })?.activeKey).toBe('token');
    expect(resolveUserNav({ path: '/Admin/OAuthLog', query: { userId: '55' }, user: admin })?.activeKey).toBe('oauth');
    expect(resolveUserNav({ path: '/Admin/Log', query: { userId: '55' }, user: admin })?.activeKey).toBe('log');

    const notify = resolveUserNav({ path: '/Admin/NotificationRecord', query: { userId: '55', channel: 'InApp' }, user: admin });
    expect(notify?.activeKey).toBe('notify');
    expect(notify?.items.find((item) => item.key === 'notify')?.to).toBe('/Admin/NotificationRecord?userId=55&channel=InApp');
  });

  it('目标 id 优先级：路由参数 → userId → Id → id；非法时不再回退', () => {
    expect(resolveUserNav({ path: '/Admin/User/Detail/88', query: { Id: '5' }, user: admin })?.targetId).toBe(88);
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { userId: '9', Id: '8' }, user: admin })?.targetId).toBe(9);
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { Id: '8', id: '7' }, user: admin })?.targetId).toBe(8);
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { id: '7' }, user: admin })?.targetId).toBe(7);

    // 第一来源出现但非法：不继续取后面的合法值
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { userId: 'abc', Id: '8' }, user: admin })).toBeNull();
    expect(resolveUserNav({ path: '/Admin/User/Edit/abc', query: { Id: '8' }, user: admin })).toBeNull();
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { Id: '0', id: '8' }, user: admin })).toBeNull();
    // 重复参数键（数组）判非法
    expect(resolveUserNav({ path: '/Admin/UserConnect', query: { userId: ['1', '2'] }, user: admin })).toBeNull();
  });

  it('非系统管理员、缺少 isSystemAdmin、无目标或非法目标一律不渲染', () => {
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { Id: '1' }, user: plain })).toBeNull();
    expect(resolveUserNav({ path: '/Admin/User/Detail', query: { Id: '1' }, user: { enableTenant: true } })).toBeNull();
    expect(resolveUserNav({ path: '/Admin/UserConnect', query: { userId: '1' }, user: null })).toBeNull();
    expect(resolveUserNav({ path: '/Admin/UserConnect', query: {}, user: admin })).toBeNull();
    for (const bad of ['0', '-1', '1.5', 'abc', '', ['1']]) {
      expect(resolveUserNav({ path: '/Admin/UserConnect', query: { userId: bad }, user: admin })).toBeNull();
    }
  });

  it('无关页面、用户列表与其他路径不显示', () => {
    for (const path of ['/home', '/Admin/User', '/Admin/Role', '/profile/extra', '/Admin/UserConnect/extra']) {
      expect(resolveUserNav({ path, query: { userId: '1' }, user: admin }), path).toBeNull();
    }
    expect(shouldShowUserNavSkeleton({ path: '/profile', user: null })).toBe(true);
    expect(shouldShowUserNavSkeleton({ path: '/Admin/User/Detail', user: null })).toBe(true);
    expect(shouldShowUserNavSkeleton({ path: '/home', user: null })).toBe(false);
    expect(shouldShowUserNavSkeleton({ path: '/profile', user: admin })).toBe(false);
  });

  it('URL 查询保留：切换链接只带目标 id 与页面固定参数，不带来源页无关查询', () => {
    const state = resolveUserNav({
      path: '/Admin/User/Detail',
      query: { Id: '1024', tab: 'roles', tenantId: '9', keyword: 'x' },
      user: admin,
    });
    expect(state?.items.map((item) => item.to)).toEqual([
      '/Admin/User/Detail?Id=1024',
      '/Admin/UserConnect?userId=1024',
      '/Admin/UserToken?userId=1024',
      '/Admin/OAuthLog?userId=1024',
      '/Admin/Log?userId=1024',
      '/Admin/NotificationRecord?userId=1024&channel=InApp',
    ]);
    for (const item of state?.items ?? []) {
      expect(item.to).not.toContain('tab=');
      expect(item.to).not.toContain('tenantId=');
      expect(item.to).not.toContain('keyword=');
      expect(item.to).toContain('1024');
    }
  });

  it('路径匹配辅助：大小写、尾斜杠、Detail/Edit 后缀、通知固定渠道', () => {
    expect(matchAdminUserPath('/admin/user/detail/12')?.kind).toBe('detail');
    expect(matchAdminUserPath('/Admin/User/Edit/12/')?.pathParam).toBe('12');
    expect(matchAdminUserPath('/admin/user/edit')).toEqual({ kind: 'edit' });
    expect(matchAdminUserPath('/admin/userconnect')).toEqual({ kind: 'connects' });
    expect(matchAdminUserPath('/admin/user/connect')).toBeNull();
    expect(matchAdminUserPath('/admin/user/list')).toBeNull();
    expect(matchAdminUserPath('/admin/user/detail/1/2')).toBeNull();
    const match = matchAdminUserPath('/Admin/User/Detail');
    expect(resolveAdminTargetId(match!, {}, { Id: '3' })).toBe(3);
    expect(adminLink('notify', 8)).toBe('/Admin/NotificationRecord?userId=8&channel=InApp');
  });
});
