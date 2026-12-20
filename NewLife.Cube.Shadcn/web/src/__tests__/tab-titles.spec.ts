import { describe, expect, it } from 'vitest';
import type { FlatMenuItem } from '@/stores/menu';
import { builtinTitleKey, resolveTabTitle } from '@/lib/tabTitles';

const menu = (title: string, path: string): FlatMenuItem => ({ id: path, name: title, path, title });
const t = (text: string) => (text === '首页' ? 'Home' : text);

describe('标签标题解析', () => {
  const menus = [
    menu('用户管理', '/Admin/User'),
    menu('审计日志', '/~/Admin/Log'),
    menu('部门', '/Admin/Department'),
  ];

  it('首页和内置路由走当前语言词条', () => {
    expect(resolveTabTitle('/home?x=1', menus, t)).toBe('Home');
    expect(resolveTabTitle('/', menus, t)).toBe('Home');
    expect(resolveTabTitle('/admin/settings', menus, t)).toBe('设置中心');
    expect(builtinTitleKey('/admin/settings')).toBe('设置中心');
  });

  it('菜单路由使用菜单显示名并兼容历史根路径', () => {
    expect(resolveTabTitle('/Admin/User', menus, t)).toBe('用户管理');
    expect(resolveTabTitle('/Admin/Log?userId=5', menus, t)).toBe('审计日志');
    expect(resolveTabTitle('/Admin/Department', menus, t)).toBe('部门');
  });

  it('菜单尚未加载时保留旧标题而不是退成自动路径', () => {
    expect(resolveTabTitle('/Admin/Unknown', [], t, '旧的标签名')).toBe('旧的标签名');
    expect(resolveTabTitle('/Admin/Unknown', [], t)).toBe('/Admin/Unknown');
  });
});
