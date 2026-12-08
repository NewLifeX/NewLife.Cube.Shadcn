/**
 * 租户成员管理（SPA-63r）
 *
 * 从租户列表的「成员管理」入口进入（`/admin/tenant-members?tenantId=`）：
 * - 按用户模糊搜索后加入租户，可同时分配角色；
 * - 列表展示成员、角色、状态与加入时间，支持启停与移除；
 * - 租户管理员不可停用或移除，也不能移除自己（与后端校验一致）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Loader2, RefreshCw, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import UserSearchSelect from '@/components/list/UserSearchSelect';
import MultiSelect from '@/components/items/MultiSelect';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { silentApi } from '@/api';
import {
  addMember,
  fetchMembers,
  filterTenantRoles,
  memberGuard,
  removeMember,
  toTenantInfo,
  toggleMember,
  type TenantInfo,
  type TenantMember,
} from '@/lib/tenantMembers';

/** 租户与角色实体路径（区域段不能丢） */
const TENANT_ENDPOINT = '/Admin/Tenant';
const ROLE_ENDPOINT = '/Admin/Role';

/** 租户编号：只接受正整数 */
function parseTenantId(raw: string | null): number {
  const text = (raw ?? '').trim();
  if (!/^\d+$/.test(text)) return 0;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/** 成员管理页 */
export default function TenantMembers() {
  const t = useT();
  const [params] = useSearchParams();
  const tenantId = useMemo(() => parseTenantId(params.get('tenantId')), [params]);
  const selfId = Number(useUserStore((s) => s.userInfo?.id)) || 0;

  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [roles, setRoles] = useState<{ id: number; name: string }[]>([]);
  const [members, setMembers] = useState<TenantMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<number | undefined>();
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [removeTarget, setRemoveTarget] = useState<TenantMember | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError('');
    try {
      const [tenantRes, roleRes, list] = await Promise.all([
        // 与列表一致的区域感知调用：`/api/Admin/Tenant/{id}`、`/api/Admin/Role`
        silentApi.page.getDetail<Record<string, unknown>>(TENANT_ENDPOINT, tenantId),
        silentApi.page.getList<Record<string, unknown>>(ROLE_ENDPOINT, { pageSize: 200 }),
        fetchMembers(tenantId),
      ]);
      const info = toTenantInfo(tenantRes.data);
      setTenant(info);
      const roleRows = Array.isArray(roleRes.data) ? roleRes.data : [];
      setRoles(
        filterTenantRoles(
          roleRows.map((row) => ({ id: Number(row.id ?? row.Id) || 0, name: String(row.name ?? row.Name ?? '') })).filter((role) => role.id > 0),
          info.roleIds,
        ),
      );
      setMembers(list);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  }, [tenantId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const guardOf = useCallback(
    (member: TenantMember) => memberGuard(member.userId, tenant?.managerId ?? 0, selfId),
    [tenant?.managerId, selfId],
  );

  const onAdd = async () => {
    if (!userId) {
      toast.warning(t('请先选择要添加的用户'));
      return;
    }
    if (members.some((member) => member.userId === userId)) {
      toast.warning(t('该用户已是租户成员'));
      return;
    }
    setActing(true);
    try {
      await addMember(tenantId, userId, roleIds.map(Number).filter((id) => Number.isFinite(id)));
      toast.success(t('添加成员'));
      setUserId(undefined);
      setRoleIds([]);
      await load();
    } catch (err) {
      // 业务错误已由全局拦截器提示，这里补一条兜底
      if (!(err as { response?: unknown })?.response) toast.error((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  const onToggle = async (member: TenantMember) => {
    const guard = guardOf(member);
    if (guard === 'admin' && member.enable) {
      toast.warning(t('当前租户管理员不可停用或移除'));
      return;
    }
    setActing(true);
    try {
      await toggleMember(member.id, !member.enable);
      await load();
    } catch (err) {
      if (!(err as { response?: unknown })?.response) toast.error((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  const onRemove = async () => {
    const target = removeTarget;
    if (!target) return;
    if (guardOf(target)) {
      toast.warning(guardOf(target) === 'self' ? t('不能移除自己') : t('当前租户管理员不可停用或移除'));
      setRemoveTarget(null);
      return;
    }
    setActing(true);
    try {
      await removeMember(target.id);
      toast.success(t('移除'));
      setRemoveTarget(null);
      await load();
    } catch (err) {
      if (!(err as { response?: unknown })?.response) toast.error((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  const roleOptions = roles.map((role) => ({ value: String(role.id), label: role.name }));

  if (!tenantId) {
    return (
      <div className="mx-auto max-w-4xl space-y-3" data-testid="tenant-members">
        <EmptyState
          title={t('成员管理需要从租户列表进入，请返回租户管理后重新选择。')}
          description={t('没有可管理的租户')}
        />
        <div className="flex justify-center">
          <Button variant="outline" asChild>
            <Link to="/Admin/Tenant">{t('返回租户管理')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4" data-testid="tenant-members">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted"><Building2 className="h-5 w-5" /></span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight" data-testid="tenant-members-title">
              {t('成员管理')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {tenant ? `${tenant.name} · #${tenantId}` : `#${tenantId}`} · {t('为租户添加或移除成员，调整成员状态')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/Admin/Tenant">{t('返回租户管理')}</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={loading ? 'mr-1 h-3.5 w-3.5 animate-spin' : 'mr-1 h-3.5 w-3.5'} />{t('刷新')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3" data-testid="tenant-members-add">
        <div className="w-full space-y-1 sm:w-64">
          <span className="text-xs text-muted-foreground">{t('选择用户')}</span>
          <UserSearchSelect value={userId} onChange={setUserId} />
        </div>
        <div className="w-full space-y-1 sm:w-64">
          <span className="text-xs text-muted-foreground">{t('角色')}</span>
          <MultiSelect options={roleOptions} value={roleIds} onChange={setRoleIds} placeholder={t('请选择')} />
        </div>
        <Button size="sm" onClick={() => void onAdd()} disabled={acting || !userId} data-testid="tenant-member-add">
          {acting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <UserPlus className="mr-1 h-4 w-4" />}
          {t('添加成员')}
        </Button>
      </div>

      {loading ? <LoadingPage label={t('正在加载')} /> : null}
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}
      {!loading && !error ? (
        members.length ? (
          <div className="rounded-lg border bg-card" data-testid="tenant-member-list">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('成员')}</TableHead>
                  <TableHead>{t('角色')}</TableHead>
                  <TableHead>{t('状态')}</TableHead>
                  <TableHead>{t('加入时间')}</TableHead>
                  <TableHead className="text-right">{t('操作')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => {
                  const guard = guardOf(member);
                  return (
                    <TableRow key={member.id} data-testid={`tenant-member-${member.id}`}>
                      <TableCell>
                        <span className="flex flex-col">
                          <span className="text-sm font-medium">{member.displayName || member.userName}</span>
                          <span className="text-xs text-muted-foreground">{member.userName} · #{member.userId}</span>
                        </span>
                      </TableCell>
                      <TableCell>{member.roleNames || '-'}</TableCell>
                      <TableCell>
                        <Badge variant={member.enable ? 'outline' : 'secondary'}>{member.enable ? t('启用') : t('停用')}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{member.createTime ? String(member.createTime).replace('T', ' ').slice(0, 19) : '-'}</TableCell>
                      <TableCell className="text-right">
                        {guard === 'admin' ? (
                          <span className="text-xs text-muted-foreground">{t('当前租户管理员不可停用或移除')}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Button variant="ghost" size="sm" className="h-7 px-2" disabled={acting} onClick={() => void onToggle(member)}>
                              {member.enable ? t('停用') : t('启用')}
                            </Button>
                            {guard !== 'self' ? (
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-destructive" disabled={acting} onClick={() => setRemoveTarget(member)}>
                                {t('移除')}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">{t('不能移除自己')}</span>
                            )}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState title={t('成员列表为空')} description={t('为租户添加或移除成员，调整成员状态')} />
        )
      ) : null}

      <ConfirmDialog
        open={!!removeTarget}
        title={t('移除')}
        description={t('移除成员后该用户将失去此租户的访问权限，确定继续吗？')}
        confirmText={t('确定移除')}
        danger
        loading={acting}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void onRemove()}
      />
    </div>
  );
}
