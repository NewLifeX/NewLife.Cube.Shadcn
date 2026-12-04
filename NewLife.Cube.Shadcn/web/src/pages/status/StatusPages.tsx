/**
 * 状态页（B-08）
 *
 * 401 由请求层统一跳登录；这里覆盖 403、404、429、500、离线、加载与空态，
 * 每种状态都给原因与下一步（重试/返回/申请权限），不出现白屏或无限转圈。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Ban, Clock3, CloudOff, FileQuestion, Loader2, RefreshCw, Search, ServerCrash, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

/** 状态页外壳 */
function StatusShell({
  icon,
  code,
  title,
  description,
  children,
  tone = 'muted',
}: {
  icon: ReactNode;
  code?: string;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  tone?: 'muted' | 'danger' | 'warning';
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10" data-testid="status-page">
      <div className="w-full max-w-lg rounded-xl border bg-card p-8 text-center shadow-sm">
        <div
          className={cn(
            'mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full',
            tone === 'danger' && 'bg-destructive/10 text-destructive',
            tone === 'warning' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
            tone === 'muted' && 'bg-muted text-muted-foreground',
          )}
        >
          {icon}
        </div>
        {code ? <p className="text-xs font-mono text-muted-foreground">{code}</p> : null}
        <h1 className="mt-1 text-lg font-semibold">{title}</h1>
        {description ? <div className="mt-2 text-sm text-muted-foreground">{description}</div> : null}
        {children ? <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{children}</div> : null}
      </div>
    </div>
  );
}

/** 403 无权限 */
export function ForbiddenPage({ detail }: { detail?: string }) {
  const t = useT();
  const navigate = useNavigate();
  return (
    <StatusShell
      code="403"
      icon={<ShieldAlert className="h-6 w-6" />}
      title={t('没有权限访问该页面')}
      description={detail ?? t('当前账号缺少该菜单的访问权限，请联系管理员授权后重试。')}
      tone="danger"
    >
      <Button variant="outline" onClick={() => navigate(-1)}>
        <ArrowLeft className="mr-1 h-4 w-4" />{t('返回上一页')}
      </Button>
      <Button asChild>
        <Link to="/home">{t('返回首页')}</Link>
      </Button>
    </StatusShell>
  );
}

/** 404 未找到 */
export function NotFoundPage({ detail }: { detail?: string }) {
  const t = useT();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  return (
    <StatusShell
      code="404"
      icon={<FileQuestion className="h-6 w-6" />}
      title={t('页面不存在')}
      description={detail ?? t('地址可能已变更或被删除，也可以从菜单重新进入。')}
    >
      <div className="flex w-full max-w-sm items-center gap-2">
        <Input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={t('输入页面路径，如 /Admin/User')} />
        <Button
          variant="outline"
          onClick={() => {
            const path = keyword.trim();
            if (path.startsWith('/')) navigate(path);
          }}
        >
          <Search className="mr-1 h-4 w-4" />{t('前往')}
        </Button>
      </div>
      <Button asChild>
        <Link to="/home">{t('返回首页')}</Link>
      </Button>
    </StatusShell>
  );
}

/** 429 限流（支持 Retry-After 倒计时） */
export function RateLimitedPage({ retryAfter }: { retryAfter?: number }) {
  const t = useT();
  const [left, setLeft] = useState(Math.max(0, Math.floor(retryAfter ?? 30)));

  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [left]);

  return (
    <StatusShell
      code="429"
      icon={<Clock3 className="h-6 w-6" />}
      title={t('请求过于频繁')}
      description={left > 0 ? t('请在 {0} 秒后重试。', left) : t('可以重新尝试了。')}
      tone="warning"
    >
      <Button variant="outline" onClick={() => window.location.reload()} disabled={left > 0}>
        <RefreshCw className="mr-1 h-4 w-4" />{t('重试')}
      </Button>
      <Button asChild>
        <Link to="/home">{t('返回首页')}</Link>
      </Button>
    </StatusShell>
  );
}

/** 500 服务异常 */
export function ServerErrorPage({ requestId, message }: { requestId?: string; message?: string }) {
  const t = useT();
  return (
    <StatusShell
      code="500"
      icon={<ServerCrash className="h-6 w-6" />}
      title={t('服务暂时不可用')}
      description={
        <span>
          {message || t('请稍后重试；若持续出现，请把下方请求编号提供给管理员。')}
          {requestId ? <span className="mt-1 block font-mono text-xs">TraceId: {requestId}</span> : null}
        </span>
      }
      tone="danger"
    >
      <Button variant="outline" onClick={() => window.location.reload()}>
        <RefreshCw className="mr-1 h-4 w-4" />{t('重试')}
      </Button>
      {requestId ? (
        <Button
          variant="ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(requestId);
          }}
        >
          {t('复制请求编号')}
        </Button>
      ) : null}
    </StatusShell>
  );
}

/** 离线 */
export function OfflinePage() {
  const t = useT();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  return (
    <StatusShell
      code={online ? undefined : 'OFFLINE'}
      icon={<CloudOff className="h-6 w-6" />}
      title={online ? t('网络已恢复') : t('网络连接已断开')}
      description={online ? t('可以继续操作。') : t('请检查网络后重试；恢复连接后可继续当前页面。')}
      tone="warning"
    >
      <Button variant="outline" onClick={() => window.location.reload()}>
        <RefreshCw className="mr-1 h-4 w-4" />{t('重新连接')}
      </Button>
    </StatusShell>
  );
}

/** 加载页（骨架 + 进度说明） */
export function LoadingPage({ label }: { label?: string }) {
  const t = useT();
  return (
    <div className="space-y-3 p-2" data-testid="loading-page">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {label ?? t('正在加载页面与元数据…')}
      </div>
      <div className="h-9 w-1/3 animate-pulse rounded-md bg-muted" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/** 空态 */
export function EmptyState({
  title,
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center" data-testid="empty-state">
      <FileQuestion className="h-8 w-8 text-muted-foreground/60" />
      <p className="text-sm font-medium">{title ?? t('暂无数据')}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{description ?? t('可以调整筛选条件，或新建一条记录。')}</p>
      {action}
    </div>
  );
}

/** 无 /meta 或接口型控制器的降级页（H-07） */
export function UnsupportedPage({
  reason,
  path,
  detail,
  onRetry,
}: {
  reason: 'noMeta' | 'loadFailed' | 'interfaceOnly';
  path: string;
  detail?: string;
  onRetry?: () => void;
}) {
  const t = useT();
  const text = useMemo(() => {
    if (reason === 'noMeta') return t('该地址没有可用的页面元数据，可能是接口型控制器或尚未接入 SPA 的页面。');
    if (reason === 'loadFailed') return t('页面元数据加载失败，请重试或联系管理员检查接口。');
    return t('这是接口型控制器，没有可视化页面；可复制端点地址用接口调试工具访问。');
  }, [reason, t]);

  return (
    <StatusShell
      code={reason === 'loadFailed' ? 'META ERROR' : 'NO META'}
      icon={<Ban className="h-6 w-6" />}
      title={reason === 'interfaceOnly' ? t('接口型页面') : t('页面暂不支持')}
      description={
        <span>
          {text}
          <span className="mt-1 block font-mono text-xs text-foreground">{path}</span>
          {detail ? <span className="mt-1 block text-xs">{detail}</span> : null}
        </span>
      }
      tone="muted"
    >
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-1 h-4 w-4" />{t('重试')}
        </Button>
      ) : null}
      <Button
        variant="outline"
        onClick={() => {
          void navigator.clipboard?.writeText(`${window.location.origin}${path}`);
        }}
      >
        {t('复制地址')}
      </Button>
      <Button asChild>
        <Link to="/home">{t('返回首页')}</Link>
      </Button>
    </StatusShell>
  );
}

/** 通用错误卡片（列表/表单内联用） */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-8 text-center" role="alert">
      <AlertTriangle className="h-6 w-6 text-destructive" />
      <p className="text-sm text-destructive">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('重试')}
        </Button>
      ) : null}
    </div>
  );
}

/** 从 URL 解析 429 的 Retry-After（秒） */
export function useRetryAfter(): number | undefined {
  const [params] = useSearchParams();
  const raw = params.get('retryAfter') ?? params.get('retry-after') ?? '';
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}
