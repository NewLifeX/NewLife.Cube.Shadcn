/**
 * 审计日志列表（SPA-66r 按用途设计页面）
 *
 * 日志不是普通 CRUD：审计时最先看「结论」（成功/失败），其次是操作、时间、操作人，
 * 最后才是详细信息。因此这里不复用通用表格，而是按审计场景排版：
 * - 顶部结论统计（总数 / 成功 / 失败）；
 * - 每条日志一张卡片：结论徽标醒目，详细信给足宽度，支持展开全文；
 * - 失败条目左侧描红，便于快速扫读。
 *
 * 数据来自 `/api/Admin/Log`（只读）。字段名兼容 PascalCase / camelCase。
 *
 * 可从带筛选参数的入口进入：定时作业列表的「日志」列下发 `/Admin/Log?category=CronJob&linkId={Id}`、
 * 「作业日志」列下发 `/Admin/Log?category=JobService&linkId={Id}`（见 `CronJobController`）。
 * 因此页面把查询串转成请求参数，并在页头展示当前筛选，避免用户误以为看到的是全量日志。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CircleAlert, CircleCheck, RefreshCw } from 'lucide-react';
import { getFieldValue } from '@newlifex/cube';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';
import { silentApi } from '@/api';

/** 单条日志 */
export interface AuditLogRow {
  id: number;
  success: boolean;
  category: string;
  action: string;
  remark: string;
  operator: string;
  time: string;
}

/** 结论统计 */
export interface AuditLogSummary {
  total: number;
  success: number;
  failed: number;
}

/** 是否成功（兼容 1/"1"/true） */
export function isLogSuccess(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'True';
}

/**
 * 查询串 → 列表请求参数。
 *
 * 保留后端可识别的筛选（category / linkId / action / success / userId 等），剔除分页与排序，
 * 分页由页面自己控制，避免入口链接里的 pageIndex 覆盖当前页。
 *
 * @param search 当前查询串（可带前导 `?`）
 * @returns 列表筛选参数
 * @example logQueryParams('?category=CronJob&linkId=12') // { category: 'CronJob', linkId: '12' }
 */
export function logQueryParams(search?: string | null): Record<string, string> {
  const params = new URLSearchParams((search ?? '').replace(/^\?/, ''));
  const result: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    const name = key.trim();
    if (!name || !value) continue;
    if (['pageindex', 'pagesize', 'sort', 'desc'].includes(name.toLowerCase())) continue;
    result[name] = value;
  }
  return result;
}

/** 读取文本 */
function textOf(row: Record<string, unknown>, ...names: string[]): string {
  for (const name of names) {
    const value = getFieldValue(row, name);
    if (value !== null && value !== undefined && value !== '') return String(value);
  }
  return '';
}

/**
 * 后端日志行 → 审计行
 *
 * @param raw 后端行
 * @returns 审计行
 */
export function toAuditRow(raw: unknown): AuditLogRow {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    id: Number(getFieldValue(row, 'id')) || 0,
    success: isLogSuccess(getFieldValue(row, 'success')),
    category: textOf(row, 'category'),
    action: textOf(row, 'action'),
    remark: textOf(row, 'remark', 'message', 'detail'),
    operator: textOf(row, 'createUserName', 'createUser', 'userName', 'user'),
    time: textOf(row, 'createTime', 'time').replace('T', ' ').slice(0, 19),
  };
}

/**
 * 统计成功/失败条数
 *
 * @param rows 审计行
 * @returns 结论统计
 */
export function summarizeLogs(rows: AuditLogRow[]): AuditLogSummary {
  const success = rows.filter((row) => row.success).length;
  return { total: rows.length, success, failed: rows.length - success };
}

/** 审计日志列表 */
export default function AuditLogs() {
  const t = useT();
  const location = useLocation();
  // 入口链接带筛选（如 `/Admin/Log?category=CronJob&linkId=12`）时把查询串转成列表条件
  const queryKey = location.search;
  const filters = useMemo(() => logQueryParams(queryKey), [queryKey]);
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize] = useState(20);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (index: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await silentApi.page.getList('/Admin/Log', { ...filters, pageIndex: index, pageSize });
      const list = (res.data ?? []).map(toAuditRow);
      setRows(list);
      setTotal(res.page?.totalCount ?? list.length);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
      setRows([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSize, filters, t]);

  // 入口参数变化（如从不同作业点进日志）回到第一页重新查询
  useEffect(() => {
    setPageIndex(1);
  }, [queryKey]);

  useEffect(() => {
    void load(pageIndex);
  }, [load, pageIndex]);

  const summary = useMemo(() => summarizeLogs(rows), [rows]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const toggleExpand = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="mx-auto max-w-6xl space-y-4" data-testid="audit-log-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('审计日志')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('审计日志按「结论 → 操作 → 时间 → 详细信息」排版；成功与失败一眼可辨。')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load(pageIndex)} disabled={loading}>
          <RefreshCw className={cn('mr-1 h-3.5 w-3.5', loading && 'animate-spin')} />{t('刷新')}
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2" data-testid="audit-log-summary">
        {[
          { label: t('日志总数'), value: summary.total, tone: '' },
          { label: t('成功'), value: summary.success, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: t('失败'), value: summary.failed, tone: 'text-destructive' },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className={cn('text-xl font-semibold leading-tight', item.tone)}>{item.value}</p>
          </div>
        ))}
      </div>

      {loading ? <LoadingPage label={t('正在加载')} /> : null}
      {error ? <ErrorState message={error} onRetry={() => void load(pageIndex)} /> : null}

      {!loading && !error ? (
        rows.length ? (
          <div className="space-y-2">
            {rows.map((row) => {
              const open = expanded.has(row.id);
              return (
                <article
                  key={row.id}
                  data-testid={`audit-log-${row.id}`}
                  className={cn(
                    'rounded-lg border bg-card px-4 py-3',
                    row.success ? 'border-emerald-500/30' : 'border-destructive/40 border-l-4',
                  )}
                >
                  <header className="flex flex-wrap items-center gap-2">
                    {row.success ? (
                      <Badge variant="outline" className="gap-1 border-emerald-500/50 text-emerald-600 dark:text-emerald-400" data-testid="audit-log-result">
                        <CircleCheck className="h-3 w-3" />{t('成功')}
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1" data-testid="audit-log-result">
                        <CircleAlert className="h-3 w-3" />{t('失败')}
                      </Badge>
                    )}
                    {row.category ? <span className="text-xs text-muted-foreground">{row.category}</span> : null}
                    <span className="text-sm font-medium">{row.action || '-'}</span>
                    <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                      {row.operator ? `${row.operator} · ` : ''}{row.time || '-'}
                    </span>
                  </header>
                  {row.remark ? (
                    <p className={cn('mt-2 whitespace-pre-wrap break-words text-sm text-foreground/90', !open && 'line-clamp-2')}>
                      {row.remark}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">-</p>
                  )}
                  {row.remark.length > 120 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-1 h-6 px-1 text-xs text-muted-foreground"
                      onClick={() => toggleExpand(row.id)}
                    >
                      {open ? t('收起') : t('展开全文')}
                    </Button>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState title={t('暂无日志')} />
        )
      ) : null}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{t('共 {0} 条', total)}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={pageIndex <= 1 || loading} onClick={() => setPageIndex((index) => Math.max(1, index - 1))}>
            {t('上一页')}
          </Button>
          <span>{t('第 {0} / {1} 页', pageIndex, totalPages)}</span>
          <Button variant="outline" size="sm" disabled={pageIndex >= totalPages || loading} onClick={() => setPageIndex((index) => index + 1)}>
            {t('下一页')}
          </Button>
        </div>
      </div>
    </div>
  );
}
