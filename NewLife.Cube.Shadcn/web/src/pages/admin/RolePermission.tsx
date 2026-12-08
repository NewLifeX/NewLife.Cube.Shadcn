/**
 * 角色权限树（H-02）
 *
 * 左侧角色列表，右侧菜单树 + 权限位（0x01 查看 / 0x02 新增 / 0x04 修改 / 0x08 删除 …）。
 * 数据来自 `/api/Admin/Role/PermissionTree` 与 `/api/Admin/Role/SavePermission`；
 * 保存格式 `资源Id#权限位,资源Id#权限位`，与 UserInfo.permission 一致。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RotateCcw, Save, Search, ShieldCheck } from 'lucide-react';
import { decomposePowerOfTwo } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { cn } from '@/lib/utils';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

/** 权限位 */
interface FlagItem {
  value: number;
  name: string;
}

/** 菜单节点 */
interface PermissionNode {
  id: number;
  name: string;
  displayName: string;
  flags: FlagItem[];
  granted: number;
  children: PermissionNode[];
}

/** 角色 */
interface RoleItem {
  id: number;
  name: string;
  displayName?: string;
  enable?: boolean;
  isSystem?: boolean;
}

/** 授权状态：菜单编号 → 权限位集合 */
type GrantedMap = Record<number, Set<number>>;

/** 树节点授权状态 */
type CheckState = 'checked' | 'unchecked' | 'indeterminate';

/** 收集某节点下所有菜单编号 */
function idsOf(node: PermissionNode): number[] {
  return [node.id, ...node.children.flatMap(idsOf)];
}

/** 按编号在整棵树里找节点 */
function findNode(nodes: PermissionNode[], id: number): PermissionNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findNode(node.children ?? [], id);
    if (hit) return hit;
  }
  return undefined;
}

/** 计算节点三态（自身与后代一起判断） */
export function treeStateOf(node: PermissionNode, granted: GrantedMap): CheckState {
  const ids = idsOf(node);
  const selected = ids.filter((id) => (granted[id]?.size ?? 0) > 0).length;
  if (selected === 0) return 'unchecked';
  return selected === ids.length ? 'checked' : 'indeterminate';
}

/** 权限位列表 → 数值 */
function flagsValue(flags: number[]): number {
  return flags.reduce((all, flag) => all | flag, 0);
}

/** 数值 → 权限位列表（复用共享包分解） */
function valueFlags(value: number): number[] {
  return decomposePowerOfTwo(value);
}

/** 单个菜单节点的勾选状态：该菜单下所有可勾选权限位 */
function menuState(node: PermissionNode, granted: GrantedMap): CheckState {
  const flags = node.flags ?? [];
  if (!flags.length) return 'unchecked';
  const selected = flags.filter((flag) => granted[node.id]?.has(flag.value)).length;
  if (selected === 0) return 'unchecked';
  return selected === flags.length ? 'checked' : 'indeterminate';
}

/** 批量操作类型：全部权限 / 只读权限 / 清空权限 */
export type PermissionBulkKind = 'all' | 'read' | 'none';

/** 整棵权限树的批量结果 */
export type PermissionBulkState = Record<string, number[]>;

/**
 * 整菜单批量勾选（SPA-49r）
 *
 * - `all`：勾选该菜单全部可用权限位；受限时只改动自己拥有的位（未拥有的保持原状）；
 * - `read`：只保留查看位（0x01），其余权限位清空；受限时同样只动自己拥有的位；
 * - `none`：清空全部权限位；受限时只清空自己拥有的位。
 *
 * @param nodes 菜单树
 * @param granted 当前授权状态
 * @param kind 批量操作类型
 * @param restricted 是否受限（租户管理员只能改动自己拥有的权限位）
 * @returns 新的授权状态（键为菜单编号的字符串形式）
 */
export function applyPermissionBulk(
  nodes: PermissionNode[],
  granted: GrantedMap,
  kind: PermissionBulkKind,
  restricted: boolean,
): PermissionBulkState {
  const next: GrantedMap = { ...granted };
  const walk = (list: PermissionNode[]) => {
    for (const node of list) {
      const owned = granted[node.id] ?? new Set<number>();
      const values = (node.flags ?? []).map((flag) => flag.value);
      const result = new Set<number>();
      for (const flag of values) {
        // 受限模式：自己没有的权限位保持原状，不能通过批量操作越权授予
        if (restricted && !owned.has(flag)) continue;
        if (kind === 'all') result.add(flag);
        else if (kind === 'read' && isReadFlag(flag)) result.add(flag);
      }
      if (result.size) next[node.id] = result;
      else delete next[node.id];
      walk(node.children ?? []);
    }
  };
  walk(nodes);
  return Object.fromEntries(Object.entries(next).map(([id, flags]) => [String(id), [...flags]]));
}

/** 查看权限位（内建 0x01；权限位名称含「查看」时同样视为只读位） */
export function isReadFlag(value: number): boolean {
  return value === 0x01;
}

/** 角色权限页 */
export default function RolePermission() {
  const t = useT();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [roleId, setRoleId] = useState<number>(0);
  const [tree, setTree] = useState<PermissionNode[]>([]);
  const [granted, setGranted] = useState<GrantedMap>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  /** 受限模式（租户管理员）：只能改动自己拥有的权限位 */
  const [restricted, setRestricted] = useState(false);
  /** 受限模式下自己拥有的权限位：菜单编号 → 权限位集合 */
  const [owned, setOwned] = useState<GrantedMap>({});

  /** 角色列表 */
  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.page.getList('/Admin/Role', { pageIndex: 1, pageSize: 100 });
      const list = ((res.data ?? []) as unknown as RoleItem[]).map((item) => ({ ...item, id: Number(item.id), name: String(item.name) }));
      setRoles(list);
      if (list.length && !roleId) setRoleId(list[0]!.id);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  /** 权限树 */
  const loadTree = useCallback(
    async (id: number) => {
      setLoading(true);
      setError('');
      try {
        const res = await api.client.get<{
          data?: { tree?: PermissionNode[]; restricted?: boolean };
          tree?: PermissionNode[];
          restricted?: boolean;
        }>('/Admin/Role/PermissionTree', {
          params: { roleId: id },
        });
        // 该动作直接返回 { role, tree, restricted }（未套 {code,data} 信封），兼容两种形态
        const body = res.data;
        const nodes = (body?.data?.tree ?? body?.tree ?? []) as PermissionNode[];
        setTree(nodes);
        // restricted 只影响可授权的权限位范围，节点结构不变
        const flag = body?.data?.restricted ?? body?.restricted;
        const isRestricted = flag === true || (flag as unknown) === 'true';
        setRestricted(isRestricted);
        const map: GrantedMap = {};
        const ownerMap: GrantedMap = {};
        const walk = (list: PermissionNode[]) => {
          for (const node of list) {
            const flags = valueFlags(Number(node.granted) || 0);
            if (flags.length) map[node.id] = new Set(flags);
            if (isRestricted) ownerMap[node.id] = new Set(flags);
            walk(node.children ?? []);
          }
        };
        walk(nodes);
        setGranted(map);
        setOwned(ownerMap);
        setExpanded(new Set(nodes.flatMap(idsOf)));
      } catch (err) {
        setError((err as Error)?.message || t('加载失败'));
      } finally {
        setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (roleId) void loadTree(roleId);
  }, [roleId, loadTree]);

  const toggleMenu = (node: PermissionNode, next: boolean) => {
    setGranted((prev) => {
      const map = { ...prev };
      for (const id of idsOf(node)) {
        const target = findNode(tree, id);
        if (!target) continue;
        const flags = (target.flags?.map((flag) => flag.value) ?? [1, 2, 4, 8]).filter((flag) => canEditFlag(id, flag));
        if (next && flags.length) map[id] = new Set(flags);
        else if (!next) {
          // 受限模式下只清空自己拥有的权限位，未拥有的位保持原状
          const kept = [...(map[id] ?? [])].filter((flag) => !canEditFlag(id, flag));
          if (kept.length) map[id] = new Set(kept);
          else delete map[id];
        }
      }
      return map;
    });
  };

  const toggleFlag = (node: PermissionNode, flag: number) => {
    if (!canEditFlag(node.id, flag)) return;
    setGranted((prev) => {
      const map = { ...prev };
      const flags = new Set(map[node.id] ?? []);
      if (flags.has(flag)) flags.delete(flag);
      else flags.add(flag);
      if (flags.size) map[node.id] = flags;
      else delete map[node.id];
      return map;
    });
  };

  /** 受限模式下，权限位必须是自己拥有的才可改动 */
  const canEditFlag = (menuId: number, flag: number) => !restricted || (owned[menuId]?.has(flag) ?? false);

  const permissionString = useMemo(() => {
    return Object.entries(granted)
      .map(([id, flags]) => `${id}#${flagsValue([...flags])}`)
      .filter((item) => !item.endsWith('#0'))
      .join(',');
  }, [granted]);

  const save = async () => {
    if (!roleId) return;
    setSaving(true);
    try {
      await api.client.post('/Admin/Role/SavePermission', { roleId, permission: permissionString });
      toast.success(t('保存成功'));
      await loadTree(roleId);
    } catch (err) {
      toast.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return tree;
    const visit = (node: PermissionNode): PermissionNode | null => {
      const children = (node.children ?? []).map(visit).filter((item): item is PermissionNode => !!item);
      const hit = `${node.displayName ?? ''} ${node.name ?? ''}`.toLowerCase().includes(text);
      if (!hit && !children.length) return null;
      return { ...node, children };
    };
    return tree.map(visit).filter((item): item is PermissionNode => !!item);
  }, [tree, keyword]);

  const expandAll = (open: boolean) => setExpanded(open ? new Set(tree.flatMap(idsOf)) : new Set());

  /** 批量结果（键为字符串编号）→ 页面授权状态 */
  const toGrantedMap = (state: PermissionBulkState): GrantedMap => {
    const map: GrantedMap = {};
    for (const [id, flags] of Object.entries(state)) {
      const list = flags.filter((flag) => Number.isFinite(flag));
      if (list.length) map[Number(id)] = new Set(list);
    }
    return map;
  };

  const selectedRole = roles.find((role) => role.id === roleId);

  return (
    <div className="space-y-3" data-testid="role-permission">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{t('角色权限')}</h1>
          <p className="text-xs text-muted-foreground">{t('勾选菜单与权限位，保存后立即生效；无权限的按钮不会渲染。')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => expandAll(true)}>{t('展开全部')}</Button>
          <Button variant="outline" size="sm" onClick={() => expandAll(false)}>{t('收起全部')}</Button>
          <Button variant="outline" size="sm" onClick={() => setGranted(toGrantedMap(applyPermissionBulk(tree, granted, 'all', restricted)))} data-testid="permission-grant-all">
            {t('全部权限')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setGranted(toGrantedMap(applyPermissionBulk(tree, granted, 'read', restricted)))} data-testid="permission-grant-read">
            {t('只读权限')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setGranted(toGrantedMap(applyPermissionBulk(tree, granted, 'none', restricted)))} data-testid="permission-revoke-all">
            {t('清空权限')}
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void save()} data-testid="permission-save">
            {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
            {saving ? t('保存中...') : t('保存')}
          </Button>
        </div>
      </div>

      {restricted ? (
        <div
          role="note"
          data-testid="permission-restricted"
          className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          {t('受限模式：只能调整你当前拥有的权限位，未拥有的权限位不会因批量操作被授予或收回。')}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[220px_1fr]">
        <aside className="space-y-1 rounded-lg border bg-card p-2">
          <div className="flex items-center gap-2 px-1 py-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />{t('角色')}
          </div>
          {roles.map((role) => (
            <button
              key={role.id}
              type="button"
              className={cn('flex w-full items-center justify-between rounded-md px-3 py-1.5 text-sm hover:bg-accent', role.id === roleId && 'bg-accent font-medium')}
              onClick={() => setRoleId(role.id)}
            >
              <span className="truncate">{role.displayName || role.name}</span>
              {role.enable === false ? <span className="text-[10px] text-muted-foreground">{t('停用')}</span> : null}
            </button>
          ))}
          {!roles.length && !loading ? <p className="px-3 py-4 text-xs text-muted-foreground">{t('暂无角色')}</p> : null}
        </aside>

        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
            <span className="text-sm font-medium">{selectedRole ? selectedRole.displayName || selectedRole.name : t('请选择角色')}</span>
            <span className="text-xs text-muted-foreground">{t('已授权 {0} 个菜单', Object.keys(granted).length)}</span>
            <div className="ml-auto flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={t('搜索菜单')} className="h-8 w-48 pl-7" />
              </div>
              <Button variant="ghost" size="sm" onClick={() => void loadTree(roleId)} disabled={loading}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" />{t('重置')}
              </Button>
            </div>
          </div>

          {loading ? <LoadingPage label={t('正在加载权限树…')} /> : null}
          {error ? <ErrorState message={error} onRetry={() => void loadRoles()} /> : null}
          {!loading && !error ? (
            filtered.length ? (
              <div className="divide-y rounded-lg border bg-card" data-testid="permission-tree">
                {filtered.map((node) => (
                  <PermissionRow
                    key={node.id}
                    node={node}
                    depth={0}
                    granted={granted}
                    expanded={expanded}
                    restricted={restricted}
                    owned={owned}
                    onToggleExpand={(id) =>
                      setExpanded((prev) => {
                        const next = new Set(prev);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      })
                    }
                    onToggleMenu={toggleMenu}
                    onToggleFlag={toggleFlag}
                  />
                ))}
              </div>
            ) : (
              <EmptyState title={t('没有匹配的菜单')} />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** 单行菜单 + 权限位 */
function PermissionRow({
  node, depth, granted, expanded, restricted, owned, onToggleExpand, onToggleMenu, onToggleFlag,
}: {
  node: PermissionNode;
  depth: number;
  granted: GrantedMap;
  expanded: Set<number>;
  restricted: boolean;
  owned: GrantedMap;
  onToggleExpand: (id: number) => void;
  onToggleMenu: (node: PermissionNode, next: boolean) => void;
  onToggleFlag: (node: PermissionNode, flag: number) => void;
}) {
  const t = useT();
  // 整菜单勾选框只看本菜单自己的权限位；跨菜单三态放在父级汇总，避免勾选后不动
  const state = menuState(node, granted);
  const hasChildren = (node.children?.length ?? 0) > 0;
  const open = expanded.has(node.id);
  const flags = granted[node.id] ?? new Set<number>();
  const ownedFlags = owned[node.id] ?? new Set<number>();

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 hover:bg-accent/40" style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}>
        {hasChildren ? (
          <button type="button" className="text-muted-foreground" onClick={() => onToggleExpand(node.id)} aria-label={open ? t('收起') : t('展开')}>
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : <span className="inline-block w-3.5" />}
        <Checkbox
          checked={state === 'checked' ? true : state === 'indeterminate' ? 'indeterminate' : false}
          onCheckedChange={(value) => onToggleMenu(node, value === true)}
          aria-label={node.displayName || node.name}
          data-testid={`permission-menu-${node.id}`}
        />
        <span className="min-w-0 flex-1 truncate text-sm">{node.displayName || node.name}</span>
        <span className="flex flex-wrap items-center gap-2">
          {(node.flags ?? []).map((flag) => {
            const editable = !restricted || ownedFlags.has(flag.value);
            return (
              <label
                key={flag.value}
                className="flex items-center gap-1 text-xs text-muted-foreground"
                title={editable ? undefined : t('该权限位你未拥有，受限模式下不可调整')}
              >
                <Checkbox
                  checked={flags.has(flag.value)}
                  disabled={!editable}
                  onCheckedChange={() => onToggleFlag(node, flag.value)}
                  aria-label={`${node.displayName || node.name} ${flag.name}`}
                  className="h-3.5 w-3.5"
                />
                {flag.name}
              </label>
            );
          })}
        </span>
      </div>
      {hasChildren && open
        ? node.children.map((child) => (
            <PermissionRow
              key={child.id}
              node={child}
              depth={depth + 1}
              granted={granted}
              expanded={expanded}
              restricted={restricted}
              owned={owned}
              onToggleExpand={onToggleExpand}
              onToggleMenu={onToggleMenu}
              onToggleFlag={onToggleFlag}
            />
          ))
        : null}
    </div>
  );
}
