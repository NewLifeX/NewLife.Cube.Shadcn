// 菜单扁平化与 Ctrl+K 模糊搜索
import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { flattenMenu, getSearchTokens, searchMenus } from '@/stores/menu';

const tree: MenuItem[] = [
  {
    id: 1,
    name: 'System',
    displayName: '系统管理',
    parentId: 0,
    url: '',
    visible: true,
    pinYin: 'xitongguanli',
    initials: 'xtgl',
    children: [
      {
        id: 2,
        name: 'User',
        displayName: '用户',
        parentId: 1,
        url: '/Admin/User',
        visible: true,
        pinYin: 'yonghu',
        initials: 'yh',
        children: [],
      },
      {
        id: 3,
        name: 'Role',
        displayName: '角色',
        parentId: 1,
        url: '/Admin/Role',
        visible: false,
        pinYin: 'juese',
        initials: 'js',
        children: [],
      },
    ],
  },
  { id: 4, name: 'Home', displayName: '首页', parentId: 0, url: '~', visible: true, children: [] },
];

const flat = flattenMenu(tree);

describe('菜单搜索', () => {
  it('扁平化保留隐藏菜单并回填父编号', () => {
    expect(flat).toHaveLength(4);
    expect(flat.find((m) => m.id === 3)?.parentId).toBe(1);
  });

  it('支持显示名、拼音首字母与父级路径', () => {
    expect(searchMenus(flat, '用户').map((r) => r.menu.id)).toEqual([2]);
    expect(searchMenus(flat, 'yh').map((r) => r.menu.id)).toEqual([2]);
    expect(searchMenus(flat, 'xitong yonghu').map((r) => r.menu.id)).toEqual([2]);
    expect(searchMenus(flat, '系统管理 › 角色').map((r) => r.menu.id)).toEqual([3]);
  });

  it('隐藏菜单可被搜索，无路径的区域根不参与', () => {
    expect(searchMenus(flat, '角色')).toHaveLength(1);
    expect(searchMenus(flat, '首页')).toHaveLength(0);
  });

  it('关键词切分与空关键词', () => {
    expect(getSearchTokens('  a  b ')).toEqual(['a', 'b']);
    expect(searchMenus(flat, '   ')).toEqual([]);
  });
});
