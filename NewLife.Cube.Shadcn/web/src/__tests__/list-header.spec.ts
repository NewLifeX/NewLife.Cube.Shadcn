// 列表页头：菜单匹配、标题与备注解析
import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import {
  findMenuByPath,
  flattenMenu,
  normalizeLegacyUrl,
  normalizeMenuPath,
  resolveListHeader,
  resolveMenuTitle,
  type FlatMenuItem,
} from '@/stores/menu';

const menu = (item: Omit<FlatMenuItem, 'path'> & { path?: string }): FlatMenuItem => ({ path: '', ...item });

describe('列表页头菜单匹配', () => {
  it('扁平化保留菜单备注', () => {
    const tree = [
      {
        id: 1,
        name: 'User',
        displayName: '用户管理',
        remark: '用户与角色',
        parentId: 0,
        url: '/Admin/User',
        visible: true,
        children: [],
      },
    ] as (MenuItem & { remark?: string })[];

    expect(flattenMenu(tree)[0]?.remark).toBe('用户与角色');
  });

  it('精确 URL 优先，精确项内可见菜单优先、隐藏菜单兜底', () => {
    const menus = [
      menu({ id: 1, name: 'Short', title: '短路径', path: '/User', visible: true }),
      menu({ id: 2, name: 'Area', title: '区域', path: '/Admin', visible: true }),
      menu({ id: 3, name: 'UserHidden', title: '隐藏用户', path: '/Admin/User', visible: false }),
      menu({ id: 4, name: 'User', title: '用户管理', path: '/Admin/User', visible: true }),
    ];

    expect(findMenuByPath(menus, '/Admin/User')?.id).toBe(4);
    expect(findMenuByPath([menus[0]!, menus[2]!], '/Admin/User')?.id).toBe(3);
  });

  it('无精确项时后缀/前缀取最长路径，短路径不抢占', () => {
    const menus = [
      menu({ id: 1, name: 'Short', title: '短路径', path: '/User', visible: true }),
      menu({ id: 2, name: 'User', title: '用户管理', path: '/Admin/User', visible: true }),
    ];

    expect(findMenuByPath(menus, '/Admin/User/Index')?.id).toBe(2);
    expect(findMenuByPath(menus, '/Admin/User/User')?.id).toBe(2);
  });

  it('分组菜单只允许精确命中，不参与 /Admin/Ghost 前缀兜底', () => {
    const leaf = menu({ id: 2, name: 'User', title: '用户管理', path: '/Admin/User' });
    const group = menu({ id: 1, name: 'Admin', title: 'Admin 分组', path: '/Admin', remark: '分组备注', children: [leaf] });
    const menus = [group, leaf];

    expect(findMenuByPath(menus, '/Admin/Ghost')).toBeUndefined();
    expect(findMenuByPath(menus, '/Admin/User/Index')?.id).toBe(2);
    expect(findMenuByPath(menus, '/Admin')?.id).toBe(1);
    expect(resolveListHeader(menus, '/Admin/Ghost', '实体标题')).toMatchObject({ title: '实体标题', remark: '' });
    expect(resolveListHeader(menus, '/Admin', '实体标题')).toMatchObject({ title: 'Admin 分组', remark: '分组备注' });
  });

  it('兼容 ~/ 前缀的合法菜单地址，不被整体排除', () => {
    expect(normalizeMenuPath('~/Admin/User')).toBe('/Admin/User');
    expect(normalizeMenuPath('/~/Admin/User')).toBe('/Admin/User');
    expect(normalizeMenuPath('~\\Admin\\User')).toBe('/Admin/User');
    expect(normalizeMenuPath('~')).toBe('~');
    expect(normalizeMenuPath('~/')).toBe('/');
    expect(normalizeLegacyUrl('/~/Admin/User?tab=1#top')).toBe('/Admin/User?tab=1#top');
    expect(normalizeLegacyUrl('https://example.com/~/x')).toBe('https://example.com/~/x');

    const menus = [menu({ id: 1, name: 'User', title: '用户管理', path: '~/Admin/User', remark: '用户与角色' })];
    expect(findMenuByPath(menus, '/Admin/User')?.id).toBe(1);
    expect(resolveMenuTitle(menus, '/Admin/User')).toBe('用户管理');
    expect(resolveListHeader(menus, '/Admin/User', '实体标题')).toMatchObject({
      title: '用户管理',
      remark: '用户与角色',
    });
  });

  it('历史绝对根路径前缀的快捷入口与菜单都可用', () => {
    const menus = [menu({ id: 1, name: 'Log', title: '审计日志', path: '/~/Admin/Log' })];
    expect(findMenuByPath(menus, '/Admin/Log')?.id).toBe(1);
    expect(resolveMenuTitle(menus, '/Admin/Log', '回退')).toBe('审计日志');
    expect(normalizeLegacyUrl('/~/Admin/Log?userId=5')).toBe('/Admin/Log?userId=5');
  });

  it('路径归一支持大小写、查询串、哈希、反斜杠与结尾斜杠', () => {
    expect(normalizeMenuPath(' /Admin//User/?q=1#top ')).toBe('/Admin/User');
    expect(normalizeMenuPath('\\Admin\\User\\')).toBe('/Admin/User');
    expect(normalizeMenuPath('/')).toBe('/');
    expect(normalizeMenuPath('   ')).toBe('');
    expect(findMenuByPath([menu({ id: 1, name: 'User', path: '/Admin/User' })], '/admin/user/?tab=1')).toBeTruthy();
  });
});

describe('列表页头标题与备注', () => {
  it('菜单存在时取显示名与备注', () => {
    const menus = [menu({ id: 1, name: 'User', title: '用户管理', path: '/Admin/User', remark: ' 用户与角色 ' })];

    expect(resolveListHeader(menus, '/Admin/User', '实体标题')).toMatchObject({
      title: '用户管理',
      remark: '用户与角色',
    });
  });

  it('菜单不存在或名称为纯空白时回退实体标题', () => {
    const menus = [menu({ id: 1, name: '  ', title: '   ', path: '/Admin/User', remark: '   ' })];

    expect(resolveListHeader([], '/Admin/User', ' 实体标题 ')).toMatchObject({ title: '实体标题', remark: '' });
    expect(resolveListHeader(menus, '/Admin/User', '实体标题')).toMatchObject({ title: '实体标题', remark: '' });
    expect(
      resolveListHeader([menu({ id: 2, name: 'User', title: '   ', path: '/Admin/User' })], '/Admin/User', '实体标题'),
    ).toMatchObject({ title: 'User', remark: '' });
  });
});
