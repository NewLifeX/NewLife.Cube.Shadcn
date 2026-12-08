/**
 * 个人中心“我的租户”摘要（SPA-12）
 *
 * 复用 /Auth/Tenants：展示当前租户、全部加入租户的标签（含停用项）和进入完整列表页的入口。
 * 仅在多租户开启时渲染；失败只在卡片内展示后端真实消息，不走全局提示。
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fetchTenants } from '@/api/tenants';
import { translate } from '@/lib/i18n';
import {
  isCurrentTenant, isUnauthorizedError, resolveCurrentTenant, tenantDisabledKind, tenantDisabledReasonKey, tenantErrorMessage,
  tenantNameOf, type TenantMembershipResult,
} from '@/lib/tenants';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';

export default function TenantSummary() {
  const navigate = useNavigate();
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);
  const enabled = userInfo?.enableTenant === true;

  const [data, setData] = useState<TenantMembershipResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchTenants());
    } catch (err) {
      if (isUnauthorizedError(err)) return;
      setError(tenantErrorMessage(err, translate('加载租户失败')));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  if (!enabled) return null;

  const current = data ? resolveCurrentTenant(data, userInfo) : null;

  return (
    <div className="rounded-lg border bg-card p-6" data-testid="tenant-summary">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t('我的租户')}</h2>
        <Button variant="link" size="sm" onClick={() => navigate('/profile/tenants')} data-testid="tenant-summary-all">{t('查看全部')}</Button>
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">{t('加载中')}</p>
      ) : error ? (
        <div role="alert" data-testid="tenant-summary-error" className="flex flex-wrap items-center justify-between gap-3 text-sm text-destructive">
          <span className="break-all">{error}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>{t('重试')}</Button>
        </div>
      ) : !data?.enableTenant ? (
        <p className="text-sm text-muted-foreground">{t('当前系统未启用多租户')}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            <span className="mr-2 text-muted-foreground">{t('当前租户')}</span>
            <span className="font-medium" data-testid="tenant-summary-current">
              {current?.isAdminConsole ? t('当前处于系统管理后台') : current?.name}
            </span>
          </p>
          {data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('你还没有加入任何租户。')}</p>
          ) : (
            <div className="flex flex-wrap gap-2" data-testid="tenant-summary-tags">
              {data.items.map((item) => {
                const reasonKey = tenantDisabledReasonKey(item);
                return (
                  <Badge
                    key={item.tenantId}
                    variant={isCurrentTenant(item, data.currentTenantId) ? 'default' : tenantDisabledKind(item) === 'ok' ? 'outline' : 'secondary'}
                    title={reasonKey ? t(reasonKey) : undefined}
                  >
                    {tenantNameOf(item)}{reasonKey ? ` · ${t(reasonKey)}` : ''}
                  </Badge>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
