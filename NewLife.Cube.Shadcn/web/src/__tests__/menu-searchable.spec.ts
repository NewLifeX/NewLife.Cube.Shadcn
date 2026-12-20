// 菜单搜索排除：控制器显式 Searchable=false 的菜单不进入 Ctrl+K 搜索，未标记项沿用原行为
import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { findMenuByPath, flattenMenu, searchMenus } from '@/stores/menu';

type CubeMenuNode = Omit<MenuItem, 'children'> & {
  searchable?: boolean;
  children: CubeMenuNode[];
};

const tree: CubeMenuNode[] = [
  {
    id: 1,
    name: 'Tenant',
    displayName: '租户管理',
    parentId: 0,
    url: '',
    visible: true,
    children: [
      {
        id: 2,
        name: 'TenantUser',
        displayName: '租户成员',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        pinYin: 'zuhuchengyuan',
        initials: 'zhcy',
        children: [],
      },
      {
        id: 3,
        name: 'TenantList',
        displayName: '租户列表',
        parentId: 1,
        url: '/Admin/Tenant',
        visible: false,
        pinYin: 'zuhuliebiao',
        initials: 'zhlb',
        children: [],
      },
    ],
  },
  {
    id: 4,
    name: 'Audit',
    displayName: '审计日志',
    parentId: 0,
    url: '/Admin/Audit',
    visible: true,
    searchable: true,
    pinYin: 'shenjirizhi',
    initials: 'sjrz',
    children: [],
  },
];

const flat = flattenMenu(tree);

describe('菜单搜索 searchable 排除', () => {
  it('扁平化保留显式 searchable=false，未下发保持 undefined', () => {
    expect(flat.find((m) => m.id === 2)?.searchable).toBe(false);
    expect(flat.find((m) => m.id === 3)?.searchable).toBeUndefined();
  });

  it('显式 searchable=false 的 TenantUser 不进入搜索（名称/拼音/父路径/地址）', () => {
    for (const keyword of ['租户成员', 'zhcy', 'zuhuchengyuan', '租户管理 › 租户成员', 'TenantUser']) {
      expect(searchMenus(flat, keyword).map((r) => r.menu.id), keyword).not.toContain(2);
    }
  });

  it('未标记 searchable 的隐藏菜单仍可搜索，显式 true 不受影响', () => {
    expect(searchMenus(flat, '租户列表').map((r) => r.menu.id)).toEqual([3]);
    expect(searchMenus(flat, 'zhlb').map((r) => r.menu.id)).toEqual([3]);
    expect(searchMenus(flat, '审计日志').map((r) => r.menu.id)).toEqual([4]);
  });

  it('只排除搜索，不影响页面路径匹配（业务入口/标签标题仍可解析）', () => {
    expect(findMenuByPath(flat, '/Admin/TenantUser')?.id).toBe(2);
  });

  it('历史 ~/ 与 /~/ 菜单地址归一后仍可搜索', () => {
    const legacy = flattenMenu([
      { ...tree[1]!, id: 5, name: 'Legacy', displayName: '历史菜单', url: '/~/Admin/Legacy', children: [] },
      { ...tree[1]!, id: 6, name: 'Legacy2', displayName: '历史菜单二', url: '~/Admin/Legacy2', children: [] },
    ] as CubeMenuNode[]);

    expect(searchMenus(legacy, '历史菜单').map((r) => r.menu.id)).toEqual([5, 6]);
  });
});
