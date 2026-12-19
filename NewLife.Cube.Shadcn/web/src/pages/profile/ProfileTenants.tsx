/**
 * 我的租户（/profile/tenants，SPA-12）
 *
 * 数据来自 GET /Auth/Tenants，只含当前用户自己的成员关系（含停用成员关系与停用租户）。
 * 全部关系一次性展示，不分页；是否可切换完全以后端 canSwitch 为准，
 * 系统管理员身处租户内时提供“返回管理后台”（tenantId=0）。
 * 加载/切换失败在页面内展示后端真实消息一次，不走全局提示；成功后整页刷新。
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, RefreshCw, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fetchTenants } from '@/api/tenants';
import { translate } from '@/lib/i18n';
import {
  canSwitchTenant, formatJoinTime, isCurrentTenant, isTenantSwitchBusy, isUnauthorizedError, resolveCurrentTenant, showReturnAdminConsole,
  tenantDisabledKind, tenantDisabledReasonKey, tenantErrorMessage, tenantNameOf, type TenantMembershipResult,
} from '@/lib/tenants';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import UserNav from '@/components/UserNav';

export default function ProfileTenants() {
  const navigate = useNavigate();
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);
  const switchTenant = useUserStore((s) => s.switchTenant);
  // 与顶栏共用同一个切换锁：进行中禁用全部切换入口
  const switchingId = useUserStore((s) => s.switchingTenantId);

  const [data, setData] = useState<TenantMembershipResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [switchError, setSwitchError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setData(await fetchTenants());
    } catch (err) {
      // 401 由全局未授权处理跳转登录页，这里保持加载态，避免闪出误导性的空态
      if (isUnauthorizedError(err)) return;
      setLoadError(tenantErrorMessage(err, translate('加载租户失败')));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 切换租户；成功后整页刷新（由 store 完成），失败在页面内提示一次；已有切换在进行时静默忽略 */
  const handleSwitch = async (tenantId: number) => {
    if (switchingId !== null) return;

    setSwitchError('');
    try {
      await switchTenant(tenantId);
    } catch (err) {
      if (isTenantSwitchBusy(err) || isUnauthorizedError(err)) return;
      setSwitchError(tenantErrorMessage(err, translate('切换租户失败')));
    }
  };

  const current = data ? resolveCurrentTenant(data, userInfo) : null;
  const busy = switchingId !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-4" data-testid="tenant-page">
      <UserNav />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('我的租户')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('加入的租户与当前所在租户')}</p>
        </div>
        <Button variant="outline" onClick={() => navigate('/profile')}>
          <ArrowLeft className="mr-1 h-4 w-4" />{t('返回个人中心')}
        </Button>
      </div>

      {loading ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground" data-testid="tenant-loading">{t('加载中')}</div>
      ) : loadError ? (
        <div role="alert" data-testid="tenant-error" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          <div>
            <p className="font-medium">{t('加载租户失败')}</p>
            {loadError !== t('加载租户失败') ? <p className="mt-1 break-all">{loadError}</p> : null}
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1 h-4 w-4" />{t('重试')}
          </Button>
        </div>
      ) : !data?.enableTenant ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground" data-testid="tenant-disabled">{t('当前系统未启用多租户')}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4" data-testid="tenant-current">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"><Building2 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t('当前租户')}</p>
                {current?.isAdminConsole ? (
                  <p className="text-sm font-medium" data-testid="tenant-current-name">{t('当前处于系统管理后台')}</p>
                ) : (
                  <p className="truncate text-sm font-medium" data-testid="tenant-current-name">
                    {current?.name}{current?.code ? <span className="ml-2 text-xs font-normal text-muted-foreground">{current.code}</span> : null}
                  </p>
                )}
              </div>
            </div>
            {showReturnAdminConsole(data) ? (
              <Button variant="outline" disabled={busy} onClick={() => void handleSwitch(0)} data-testid="tenant-return-admin">
                {switchingId === 0 ? t('切换中...') : t('返回管理后台')}
              </Button>
            ) : null}
          </div>

          {switchError ? (
            <div role="alert" data-testid="tenant-switch-error" className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              <span className="font-medium">{t('切换租户失败')}</span>
              {switchError !== t('切换租户失败') ? <span className="ml-2 break-all">{switchError}</span> : null}
            </div>
          ) : null}

          {data.items.length === 0 ? (
            <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground" data-testid="tenant-empty">{t('你还没有加入任何租户。')}</div>
          ) : (
            <div className="rounded-lg border bg-card" data-testid="tenant-list">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('名称')}</TableHead>
                    <TableHead>{t('编码')}</TableHead>
                    <TableHead>{t('角色')}</TableHead>
                    <TableHead>{t('状态')}</TableHead>
                    <TableHead>{t('停用原因')}</TableHead>
                    <TableHead>{t('加入时间')}</TableHead>
                    <TableHead className="text-right">{t('操作')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item) => {
                    const isCurrent = isCurrentTenant(item, data.currentTenantId);
                    const reasonKey = tenantDisabledReasonKey(item);
                    return (
                      <TableRow key={item.tenantId} data-testid={`tenant-row-${item.tenantId}`}>
                        <TableCell>
                          <span className="flex flex-wrap items-center gap-2">
                            <span className={isCurrent ? 'font-semibold' : undefined}>{tenantNameOf(item)}</span>
                            {isCurrent ? <Badge variant="default" data-testid={`tenant-current-badge-${item.tenantId}`}>{t('当前租户')}</Badge> : null}
                            <Link
                              to={`/admin/tenant-members?tenantId=${item.tenantId}`}
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                              data-testid={`tenant-manage-${item.tenantId}`}
                              title={t('成员管理')}
                            >
                              <Users className="h-3 w-3" />{t('成员管理')}
                            </Link>
                          </span>
                        </TableCell>
                        <TableCell>{item.code || '-'}</TableCell>
                        <TableCell>{item.roleNames || '-'}</TableCell>
                        <TableCell>
                          <Badge variant={tenantDisabledKind(item) === 'ok' ? 'outline' : 'secondary'}>
                            {tenantDisabledKind(item) === 'ok' ? t('启用') : t('停用')}
                          </Badge>
                        </TableCell>
                        <TableCell data-testid={`tenant-reason-${item.tenantId}`}>{reasonKey ? t(reasonKey) : '-'}</TableCell>
                        <TableCell className="whitespace-nowrap">{formatJoinTime(item.joinTime)}</TableCell>
                        <TableCell className="text-right">
                          {isCurrent ? (
                            <span className="text-xs text-muted-foreground">{t('当前租户')}</span>
                          ) : canSwitchTenant(item, data.currentTenantId) ? (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleSwitch(item.tenantId)} data-testid={`tenant-switch-${item.tenantId}`}>
                              {switchingId === item.tenantId ? t('切换中...') : t('切换租户')}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">{t('不可切换')}</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
