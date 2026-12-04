/**
 * 通知铃铛（F-01）
 *
 * 未读数 + 最近未读 + 查看全部；点击单条标记已读并跳转业务地址。
 * 数据来自 `/Notify/Count`、`/Notify/Recent`；实时更新走 SSE（F-03），
 * 断线期间 60 秒轮询兜底，切回页面时刷新。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  createNotifyStream, getNotifyCount, getRecentNotifications, markAllNotificationsRead, markNotificationRead,
  type NotificationItem, type NotifyStreamHandle,
} from '@/lib/notify';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

/** 相对时间（分钟/小时/天） */
export function relativeTime(value?: string): string {
  if (!value) return '';
  const time = new Date(value.replace(' ', 'T')).getTime();
  if (!Number.isFinite(time)) return value;
  const diff = Date.now() - time;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

/** 级别颜色 */
export function notifyLevelClass(level?: string): string {
  switch ((level ?? '').toLowerCase()) {
    case 'error':
    case 'urgent':
      return 'border-l-destructive';
    case 'warning':
      return 'border-l-amber-500';
    case 'success':
      return 'border-l-emerald-500';
    default:
      return 'border-l-blue-500';
  }
}

export default function NotifyBell() {
  const t = useT();
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [streamState, setStreamState] = useState<'connecting' | 'open' | 'error' | 'closed'>('connecting');
  const streamRef = useRef<NotifyStreamHandle | null>(null);

  const refresh = useCallback(async () => {
    if (!api.tokenManager.getToken()) return;
    try {
      const [counter, recent] = await Promise.all([getNotifyCount(), getRecentNotifications(8)]);
      setCount(Number(counter?.count ?? 0));
      setItems(recent);
    } catch {
      /* 通知不可用时不影响壳层 */
    }
  }, []);

  useEffect(() => {
    if (!api.tokenManager.getToken()) return;
    void refresh();

    streamRef.current = createNotifyStream({
      onNotification: (item) => {
        setItems((prev) => [item, ...prev].slice(0, 8));
        setCount((prev) => prev + 1);
      },
      onCount: (next) => setCount(next),
      onStateChange: setStreamState,
    });

    const timer = setInterval(() => void refresh(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      streamRef.current?.stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const openItem = async (item: NotificationItem) => {
    setOpen(false);
    try {
      if (!item.read) {
        await markNotificationRead(item);
        setCount((prev) => Math.max(0, prev - 1));
        setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, read: true } : row)));
      }
    } catch {
      /* 已读失败不阻断跳转 */
    }
    if (item.link) {
      if (/^https?:/i.test(item.link)) window.open(item.link, '_blank', 'noopener');
      else navigate(item.link);
    } else {
      navigate('/notify');
    }
  };

  const readAll = async () => {
    try {
      await markAllNotificationsRead();
      setCount(0);
      setItems((prev) => prev.map((row) => ({ ...row, read: true })));
      toast.success(t('已全部标记为已读'));
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" title={t('通知')} data-testid="notify-bell">
          <Bell className="h-4 w-4" />
          {count > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
              {count > 99 ? '99+' : count}
            </span>
          ) : null}
          {streamState === 'error' ? (
            <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" title={t('实时流已断开，正在轮询')} />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">{t('通知')}</span>
          <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => void readAll()}>
            <CheckCheck className="h-3.5 w-3.5" />{t('全部已读')}
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {items.length ? (
            items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                className={cn('flex cursor-pointer flex-col items-start gap-0.5 border-l-2 px-3 py-2', notifyLevelClass(item.level), !item.read && 'bg-muted/40')}
                onSelect={() => void openItem(item)}
              >
                <span className="flex w-full items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{relativeTime(item.createTime)}</span>
                </span>
                {item.content ? <span className="line-clamp-2 text-xs text-muted-foreground">{item.content}</span> : null}
              </DropdownMenuItem>
            ))
          ) : (
            <div className="flex flex-col items-center gap-1 px-4 py-8 text-center text-sm text-muted-foreground">
              <Inbox className="h-6 w-6 opacity-60" />
              {t('暂无通知')}
            </div>
          )}
        </div>
        <DropdownMenuSeparator className="m-0" />
        <div className="p-1">
          <DropdownMenuItem asChild>
            <Link to="/notify" className="flex w-full items-center justify-center gap-1 text-sm" onClick={() => setOpen(false)}>
              {t('查看全部')}
            </Link>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
