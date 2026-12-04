/**
 * 消息中心（F-01 ~ F-04）
 *
 * - 分类/未读/关键字/日期筛选，分页；已读/全部已读/处理/删除
 * - 通知偏好：按分类勾选站内/邮件/短信/移动推送
 * - 实时流：一次性 ticket + SSE，断线 1/2/4/8/30 秒退避重连；60 秒轮询兜底
 * - 推送设备：注册/注销（Web 端以本地设备标识作为 token）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellOff, CheckCheck, Inbox, Loader2, RefreshCw, Send, Smartphone, Trash2, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import {
  NOTIFY_CATEGORIES, NOTIFY_CHANNELS, createNotifyStream, deleteNotification, getNotifications, getNotificationPreferences,
  handleNotification, markAllNotificationsRead, markNotificationRead, registerNotifyDevice, saveNotificationPreferences,
  unregisterNotifyDevice, type NotificationItem, type NotificationPage, type NotificationPreference, type NotifyStreamHandle,
} from '@/lib/notify';
import { notifyLevelClass, relativeTime } from '@/components/notify/NotifyBell';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';

/** 本地设备标识（Web 推送注册用） */
const DEVICE_KEY = 'cube-notify-device';

function deviceToken(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    const token = `web-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_KEY, token);
    return token;
  } catch {
    return 'web-unknown';
  }
}

function platformOf(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|Android|Mobile/i.test(ua)) return 'Mobile';
  return 'Web';
}

const PAGE_SIZE = 15;

/** 分类词条：后端枚举名 → 中文界面文案（英文词表负责再翻译） */
const CATEGORY_LABELS: Record<string, string> = {
  System: '系统',
  Business: '业务',
  Security: '安全',
  Task: '任务',
  Marketing: '营销',
};

export default function NotifyCenter() {
  const t = useT();
  const categoryLabel = (category: string) => t(CATEGORY_LABELS[category] ?? category);
  const [tab, setTab] = useState('list');

  // 列表
  const [filters, setFilters] = useState<{ category: string; read: boolean; key: string; start: string; end: string }>({
    category: '',
    read: false,
    key: '',
    start: '',
    end: '',
  });
  const [pageIndex, setPageIndex] = useState(1);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 偏好与设备
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [deviceRegistered, setDeviceRegistered] = useState(false);

  // 实时流
  const [streamState, setStreamState] = useState<'connecting' | 'open' | 'error' | 'closed'>('connecting');
  const [lastBeat, setLastBeat] = useState<string>('');
  const [live, setLive] = useState(true);
  const streamRef = useRef<NotifyStreamHandle | null>(null);

  // 详情/确认
  const [detail, setDetail] = useState<NotificationItem | null>(null);
  const [handleOpen, setHandleOpen] = useState(false);
  const [handleResult, setHandleResult] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getNotifications({
        pageIndex,
        pageSize: PAGE_SIZE,
        category: filters.category || undefined,
        read: filters.read ? false : undefined,
        key: filters.key || undefined,
        start: filters.start || undefined,
        end: filters.end || undefined,
      });
      setData(result);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  }, [pageIndex, filters, t]);

  useEffect(() => {
    void load();
  }, [load]);

  // 实时流生命周期
  useEffect(() => {
    if (!live) {
      streamRef.current?.stop();
      setStreamState('closed');
      return;
    }
    streamRef.current = createNotifyStream({
      onNotification: (item) => {
        setLastBeat(new Date().toLocaleTimeString());
        setData((prev) => (prev ? { ...prev, totalCount: prev.totalCount + 1, items: [item, ...prev.items].slice(0, PAGE_SIZE) } : prev));
      },
      onCount: () => setLastBeat(new Date().toLocaleTimeString()),
      onStateChange: setStreamState,
    });
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      streamRef.current?.stop();
      clearInterval(timer);
    };
  }, [live, load]);

  // 偏好
  useEffect(() => {
    if (tab !== 'prefs' || prefs.length) return;
    setPrefsLoading(true);
    getNotificationPreferences()
      .then((list) => setPrefs(list.length ? list : NOTIFY_CATEGORIES.map((category) => ({ category, channels: NOTIFY_CHANNELS.map((c) => c.value) }))))
      .catch(() => setPrefs(NOTIFY_CATEGORIES.map((category) => ({ category, channels: NOTIFY_CHANNELS.map((c) => c.value) }))))
      .finally(() => setPrefsLoading(false));
  }, [tab, prefs.length]);

  const totalPages = Math.max(1, Math.ceil((data?.totalCount ?? 0) / PAGE_SIZE));
  const unreadInPage = useMemo(() => (data?.items ?? []).filter((item) => !item.read).length, [data]);

  const readOne = async (item: NotificationItem) => {
    try {
      await markNotificationRead(item);
      setData((prev) => (prev ? { ...prev, items: prev.items.map((row) => (row.id === item.id ? { ...row, read: true } : row)) } : prev));
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const readAll = async () => {
    try {
      const result = await markAllNotificationsRead();
      toast.success(t('已读 {0} 条', Number((result as { count?: number })?.count ?? 0)));
      void load();
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const submitHandle = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await handleNotification(detail, handleResult);
      toast.success(t('操作成功'));
      setHandleOpen(false);
      setDetail(null);
      setHandleResult('');
      void load();
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteNotification(deleteTarget.id);
      toast.success(t('删除成功'));
      setDeleteTarget(null);
      setDetail(null);
      void load();
    } catch (err) {
      toast.error((err as Error)?.message || t('删除失败'));
    } finally {
      setBusy(false);
    }
  };

  const toggleChannel = (category: string, channel: string) => {
    setPrefs((prev) =>
      prev.map((item) => {
        if (item.category !== category) return item;
        const channels = item.channels.includes(channel)
          ? item.channels.filter((value) => value !== channel)
          : [...item.channels, channel];
        return { ...item, channels };
      }),
    );
  };

  const savePrefs = async (category: string) => {
    const hit = prefs.find((item) => item.category === category);
    if (!hit) return;
    try {
      await saveNotificationPreferences(category, hit.channels);
      toast.success(t('保存成功'));
    } catch (err) {
      toast.error((err as Error)?.message || t('保存失败'));
    }
  };

  const registerDevice = async () => {
    try {
      await registerNotifyDevice(deviceToken(), platformOf());
      setDeviceRegistered(true);
      toast.success(t('已注册当前设备'));
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const unregisterDevice = async () => {
    try {
      await unregisterNotifyDevice(deviceToken());
      setDeviceRegistered(false);
      toast.success(t('已注销当前设备'));
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  return (
    <div className="space-y-3" data-testid="notify-center">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{t('消息中心')}</h1>
          <p className="text-xs text-muted-foreground">
            {streamState === 'open' ? t('实时流已连接') : streamState === 'error' ? t('实时流已断开，轮询兜底中') : t('实时流连接中')}
            {lastBeat ? ` · ${t('最后心跳')} ${lastBeat}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('刷新')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void readAll()}>
            <CheckCheck className="mr-1 h-3.5 w-3.5" />{t('全部已读')}
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="list">{t('消息')}</TabsTrigger>
          <TabsTrigger value="prefs">{t('通知偏好')}</TabsTrigger>
          <TabsTrigger value="stream">{t('实时与设备')}</TabsTrigger>
        </TabsList>

        <TabsContent value="list">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[200px_1fr]">
            {            /* 分类：后端下发 System/Business/…，界面按中文词条展示（英文词表再翻译一次） */}
            <aside className="space-y-1 rounded-lg border bg-card p-2">
              {[
                { key: '', label: t('全部') },
                { key: '__unread__', label: t('未读') },
                ...NOTIFY_CATEGORIES.map((category) => ({ key: category, label: categoryLabel(category) })),
              ].map((item) => {
                const active = item.key === '__unread__' ? filters.read : filters.category === item.key;
                return (
                  <button
                    key={item.key || 'all'}
                    type="button"
                    className={cn('flex w-full items-center justify-between rounded-md px-3 py-1.5 text-sm hover:bg-accent', active && 'bg-accent font-medium')}
                    onClick={() => {
                      setPageIndex(1);
                      setFilters((prev) => ({ ...prev, category: item.key === '__unread__' ? '' : item.key, read: item.key === '__unread__' }));
                    }}
                  >
                    {item.label}
                    {item.key === '__unread__' && unreadInPage ? <span className="text-xs text-destructive">{unreadInPage}</span> : null}
                  </button>
                );
              })}
            </aside>

            <div className="min-w-0 space-y-2">
              {/* 过滤 */}
              <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
                <div className="min-w-40 flex-1 space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('关键字')}</Label>
                  <Input
                    value={filters.key}
                    onChange={(event) => setFilters((prev) => ({ ...prev, key: event.target.value }))}
                    placeholder={t('标题或内容')}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        setPageIndex(1);
                        void load();
                      }
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('开始时间')}</Label>
                  <Input type="date" value={filters.start} onChange={(event) => setFilters((prev) => ({ ...prev, start: event.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('结束时间')}</Label>
                  <Input type="date" value={filters.end} onChange={(event) => setFilters((prev) => ({ ...prev, end: event.target.value }))} />
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setPageIndex(1);
                    void load();
                  }}
                >
                  {t('搜索')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilters({ category: filters.category, read: false, key: '', start: '', end: '' });
                    setPageIndex(1);
                  }}
                >
                  {t('重置')}
                </Button>
              </div>

              {loading && !data ? <LoadingPage label={t('正在加载消息…')} /> : null}
              {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

              {!error && data ? (
                <div className="divide-y rounded-lg border bg-card">
                  {data.items.map((item) => (
                    <div
                      key={item.id}
                      className={cn('flex gap-3 border-l-2 px-3 py-2 transition-colors hover:bg-accent/40', notifyLevelClass(item.level), !item.read && 'bg-muted/30')}
                    >
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setDetail(item); if (!item.read) void readOne(item); }}>
                        <span className="flex items-center gap-2">
                          {!item.read ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-destructive" /> : null}
                          <span className={cn('min-w-0 flex-1 truncate text-sm', !item.read && 'font-semibold')}>{item.title}</span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">{relativeTime(item.createTime)}</span>
                        </span>
                        {item.content ? <span className="line-clamp-2 text-xs text-muted-foreground">{item.content}</span> : null}
                        <span className="mt-0.5 flex flex-wrap gap-1 text-[10px] text-muted-foreground">
                          {item.category ? <span className="rounded bg-muted px-1.5">{categoryLabel(item.category)}</span> : null}
                          {item.handled ? <span className="rounded bg-emerald-500/10 px-1.5 text-emerald-600">{t('已处理')}</span> : null}
                          {item.read ? <span>{t('已读')}</span> : <span className="text-destructive">{t('未读')}</span>}
                        </span>
                      </button>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {!item.read ? (
                          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => void readOne(item)}>{t('标为已读')}</Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-destructive"
                          onClick={() => setDeleteTarget(item)}
                        >
                          {t('删除')}
                        </Button>
                      </div>
                    </div>
                  ))}
                  {!data.items.length ? (
                    <EmptyState title={t('暂无消息')} description={t('有新的系统通知时会出现在这里。')} action={<BellOff className="h-4 w-4 text-muted-foreground" />} />
                  ) : null}
                </div>
              ) : null}

              {/* 分页 */}
              {data && data.totalCount > PAGE_SIZE ? (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>{t('共 {0} 条', data.totalCount)}</span>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled={pageIndex <= 1} onClick={() => setPageIndex((value) => Math.max(1, value - 1))}>{t('上一页')}</Button>
                    <span>{t('第 {0} / {1} 页', pageIndex, totalPages)}</span>
                    <Button variant="outline" size="sm" disabled={pageIndex >= totalPages} onClick={() => setPageIndex((value) => value + 1)}>{t('下一页')}</Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="prefs">
          <div className="space-y-2">
            {prefsLoading ? <LoadingPage label={t('正在加载通知偏好…')} /> : null}
            {!prefsLoading
              ? prefs.map((item) => (
                  <div key={item.category} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2">
                    <span className="w-28 text-sm font-medium">{categoryLabel(item.category)}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      {NOTIFY_CHANNELS.map((channel) => (
                        <label key={channel.value} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            checked={item.channels.includes(channel.value)}
                            onCheckedChange={() => toggleChannel(item.category, channel.value)}
                            aria-label={`${categoryLabel(item.category)} ${t(channel.label)}`}
                          />
                          {t(channel.label)}
                        </label>
                      ))}
                    </div>
                    <Button variant="outline" size="sm" className="ml-auto" onClick={() => void savePrefs(item.category)}>
                      {t('保存')}
                    </Button>
                  </div>
                ))
              : null}
          </div>
        </TabsContent>

        <TabsContent value="stream">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                {streamState === 'open' ? <Wifi className="h-4 w-4 text-emerald-600" /> : <WifiOff className="h-4 w-4 text-muted-foreground" />}
                {t('实时流')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t('SSE 使用一次性 ticket，断线按 1/2/4/8/30 秒退避重连；未连接时每 60 秒轮询兜底。')}
              </p>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <dt className="text-muted-foreground">{t('状态')}</dt>
                <dd>{streamState === 'open' ? t('已连接') : streamState === 'error' ? t('已断开') : streamState === 'closed' ? t('已关闭') : t('连接中')}</dd>
                <dt className="text-muted-foreground">{t('最后心跳')}</dt>
                <dd>{lastBeat || '-'}</dd>
              </dl>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setLive((value) => !value)}>
                  {live ? t('暂停实时流') : t('恢复实时流')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void load()}>
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('立即刷新')}
                </Button>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Smartphone className="h-4 w-4" />{t('推送设备')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t('当前设备标识')}：<span className="font-mono">{deviceToken().slice(0, 18)}…</span>（{platformOf()}）
              </p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void registerDevice()} disabled={deviceRegistered}>
                  {deviceRegistered ? t('已注册') : t('注册当前设备')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void unregisterDevice()} disabled={!deviceRegistered}>
                  {t('注销当前设备')}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {t('推送令牌由移动端 SDK 提供；Web 端以浏览器设备标识注册，用于测试推送链路。')}
              </p>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* 详情 */}
      <Dialog open={!!detail} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Inbox className="h-4 w-4" />{detail?.title}
            </DialogTitle>
            <DialogDescription>
              {detail?.category ? `${categoryLabel(detail.category)} · ` : ''}
              {detail?.createTime ?? ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-sm">{detail?.content}</div>
          <DialogFooter className="gap-2">
            {detail?.link ? (
              <Button variant="outline" onClick={() => window.open(detail.link, '_blank', 'noopener')}>{t('打开链接')}</Button>
            ) : null}
            {!detail?.handled ? (
              <Button variant="secondary" onClick={() => setHandleOpen(true)}>
                <Send className="mr-1 h-4 w-4" />{t('处理')}
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => setDetail(null)}>{t('关闭')}</Button>
            <Button
              variant="destructive"
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => detail && setDeleteTarget(detail)}
            >
              <Trash2 className="mr-1 h-4 w-4" />{t('删除')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 处理意见 */}
      <Dialog open={handleOpen} onOpenChange={setHandleOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('处理通知')}</DialogTitle>
            <DialogDescription>{t('处理结果会同步给相关成员。')}</DialogDescription>
          </DialogHeader>
          <Input value={handleResult} onChange={(event) => setHandleResult(event.target.value)} placeholder={t('处理结果')} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setHandleOpen(false)}>{t('取消')}</Button>
            <Button disabled={busy || !handleResult.trim()} onClick={() => void submitHandle()}>
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}{t('提交')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('删除通知')}
        description={t('删除后不可恢复，确定继续吗？')}
        confirmText={t('删除')}
        danger
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
