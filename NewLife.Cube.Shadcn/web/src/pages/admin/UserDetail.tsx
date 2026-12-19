/**
 * 系统管理员查看指定用户的“资料详情”（/Admin/User/Detail?Id={id}）
 *
 * 字段标签来自后端 `/Admin/User/meta` 的 detail 字段（不在前端手写实体字段名），
 * 数据来自 `GET /api/Admin/User/{id}`；只有 isSystemAdmin === true 才允许加载。
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { getFieldValue, type DataField } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { silentApi } from '@/api';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { matchAdminUserPath, resolveAdminTargetId } from '@/lib/userNav';

function valueText(value: unknown, yes: string, no: string): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? yes : no;
  const text = String(value);
  if (text.startsWith('0001-')) return '-';
  return text;
}

export default function UserDetail() {
  const t = useT();
  const location = useLocation();
  const params = useParams();
  const userInfo = useUserStore((state) => state.userInfo);

  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<DataField[]>([]);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const targetId = useMemo(() => {
    const match = matchAdminUserPath(location.pathname);
    if (!match || match.kind !== 'detail') return null;
    const query: Record<string, unknown> = {};
    new URLSearchParams(location.search).forEach((value, key) => {
      const prev = query[key];
      if (prev === undefined) query[key] = value;
      else if (Array.isArray(prev)) prev.push(value);
      else query[key] = [prev, value];
    });
    return resolveAdminTargetId(match, { id: params.id }, query);
  }, [location.pathname, location.search, params.id]);

  useEffect(() => {
    // 等待 Layout 拉取 /Auth/Info；拿到 userInfo 前保持加载态，避免先渲染空卡片
    if (!userInfo) return undefined;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError('');
      setForbidden(false);
      try {
        if (userInfo.isSystemAdmin !== true) {
          setForbidden(true);
          return;
        }
        if (targetId == null) return;
        const [metaRes, detailRes] = await Promise.all([
          silentApi.page.getPage('/Admin/User'),
          silentApi.page.getDetail<Record<string, unknown>>('/Admin/User', targetId),
        ]);
        if (cancelled) return;
        const meta = (metaRes.data ?? {}) as { detail?: DataField[]; fields?: { detail?: DataField[] } };
        const list = (meta.detail ?? meta.fields?.detail ?? []) as DataField[];
        setFields(list.filter((field) => !!field?.name && field.visible !== false));
        setData(detailRes.data ?? null);
      } catch (ex) {
        if (!cancelled) setError(ex instanceof Error ? ex.message : t('请求失败'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [targetId, userInfo, reloadKey, t]);

  if (loading) {
    return (
      <div className="space-y-3" data-testid="user-detail-page">
        <div className="py-16 text-center text-sm text-muted-foreground" data-testid="user-detail-loading">
          {t('加载中')}
        </div>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="space-y-3" data-testid="user-detail-page">
        <div className="mx-auto max-w-xl rounded-lg border bg-card p-8 text-center" data-testid="user-detail-forbidden">
          <h1 className="text-lg font-semibold">{t('没有访问权限')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('仅系统管理员可查看其他用户的资料详情')}</p>
          <Button className="mt-4" variant="outline" asChild>
            <Link to="/home">{t('返回工作台')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (targetId == null) {
    return (
      <div className="space-y-3" data-testid="user-detail-page">
        <div className="mx-auto max-w-xl rounded-lg border bg-card p-8 text-center" data-testid="user-detail-missing">
          <h1 className="text-lg font-semibold">{t('缺少用户编号')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('地址需包含正整数 Id 或 userId')}</p>
          <Button className="mt-4" variant="outline" asChild>
            <Link to="/home">{t('返回工作台')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3" data-testid="user-detail-page">
        <div className="mx-auto max-w-xl rounded-lg border bg-card p-8 text-center" data-testid="user-detail-error">
          <h1 className="text-lg font-semibold">{t('资料加载失败')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => setReloadKey((key) => key + 1)}>{t('重试')}</Button>
            <Button variant="outline" asChild>
              <Link to="/Admin/User">{t('返回用户列表')}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="user-detail-page">
      <div className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <h1 className="text-base font-semibold">{t('资料详情')}</h1>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium" data-testid="user-detail-target">
            {t('用户 #{0}', targetId)}
          </span>
          <Button className="ml-auto" size="sm" variant="outline" asChild>
            <Link to="/Admin/User">{t('返回用户列表')}</Link>
          </Button>
        </div>
        <div className="p-4" data-testid="user-detail-card">
          {fields.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((field) => (
                <div key={field.name} className="min-w-0 rounded-md bg-muted/40 px-3 py-2">
                  <div className="text-xs text-muted-foreground">{field.displayName || field.header || field.name}</div>
                  <div className="break-words whitespace-pre-wrap text-sm" title={valueText(getFieldValue(data ?? {}, field.name), t('是'), t('否'))}>
                    {valueText(getFieldValue(data ?? {}, field.name), t('是'), t('否'))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t('暂无详情字段')}</p>
          )}
        </div>
      </div>
    </div>
  );
}
