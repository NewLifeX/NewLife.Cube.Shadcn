/**
 * 站内通知（/Notify/*）
 *
 * 共享包未封装通知域，这里按后端 `NotifyController` 的既有动作对接：
 * - 铃铛：`Count` / `Recent`
 * - 消息中心：`List` / `Detail` / `Read` / `ReadAll` / `Handle` / `Delete` / `Preferences` / `SavePreferences`
 * - 实时流：`StreamTicket`（一次性票据）+ `Stream`（SSE），断线按 1/2/4/8/30 秒退避重连
 * - 移动端：`RegisterDevice` / `UnregisterDevice`
 *
 * 令牌只走 `Authorization` 头；SSE 用一次性 ticket，绝不把长期令牌拼进 URL。
 */
import { getFieldValue, getServiceBaseUrl } from '@newlifex/cube';
import api from '@/api';

/** 通知记录（字段已归一为 camelCase） */
export interface NotificationItem {
  id: number;
  bizId?: string;
  title: string;
  content?: string;
  category?: string;
  level?: string;
  link?: string;
  read: boolean;
  readTime?: string;
  readChannel?: string;
  handled: boolean;
  handledBy?: number;
  handledTime?: string;
  handleResult?: string;
  createTime?: string;
  shared?: boolean;
}

/** 通知分页结果 */
export interface NotificationPage {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  items: NotificationItem[];
}

/** 未读数 */
export interface NotificationCount {
  count: number;
}

/** 分类偏好 */
export interface NotificationPreference {
  category: string;
  channels: string[];
}

/** 分类筛选项（对齐后端 Preferences 的五个分类） */
export const NOTIFY_CATEGORIES = ['System', 'Business', 'Security', 'Task', 'Marketing'] as const;

/** 渠道 */
export const NOTIFY_CHANNELS = [
  { value: 'InApp', label: '站内信' },
  { value: 'Mail', label: '邮件' },
  { value: 'Sms', label: '短信' },
  { value: 'AppPush', label: '移动推送' },
] as const;

/** 数值字段读取（兼容 PascalCase / camelCase） */
function num(row: Record<string, unknown>, ...keys: string[]): number {
  for (const key of keys) {
    const value = getFieldValue(row, key);
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

/** 布尔字段读取（兼容 true/"true"/1） */
function bool(row: Record<string, unknown>, ...keys: string[]): boolean {
  for (const key of keys) {
    const value = getFieldValue(row, key);
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return value === 'true' || value === '1';
  }
  return false;
}

/** 字符串字段读取 */
function str(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = getFieldValue(row, key);
    if (value !== null && value !== undefined && value !== '') return String(value);
  }
  return '';
}

/** 后端记录 → 前端模型 */
export function toNotificationItem(raw: unknown): NotificationItem {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    id: num(row, 'id', 'Id'),
    bizId: str(row, 'bizId', 'BizId') || undefined,
    title: str(row, 'title', 'Title'),
    content: str(row, 'content', 'Content') || undefined,
    category: str(row, 'category', 'Category') || undefined,
    level: str(row, 'level', 'Level') || undefined,
    link: str(row, 'link', 'Link') || undefined,
    read: bool(row, 'read', 'Read'),
    readTime: str(row, 'readTime', 'ReadTime') || undefined,
    readChannel: str(row, 'readChannel', 'ReadChannel') || undefined,
    handled: bool(row, 'handled', 'Handled'),
    handledBy: num(row, 'handledBy', 'HandledBy') || undefined,
    handledTime: str(row, 'handledTime', 'HandledTime') || undefined,
    handleResult: str(row, 'handleResult', 'HandleResult') || undefined,
    createTime: str(row, 'createTime', 'CreateTime') || undefined,
    shared: bool(row, 'shared', 'Shared') || undefined,
  };
}

// ── 请求 ─────────────────────────────────────────────────────────────

/** 服务接口基址（去掉 /api 前缀） */
function serviceBase(): string {
  return getServiceBaseUrl(import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL ?? ''));
}

type RequestConfig = Parameters<typeof api.client.request>[0];

interface Envelope<T> {
  code?: number;
  message?: string;
  data?: T;
}

/** 服务接口请求：统一信封判定（code !== 0 抛错，保留后端消息） */
async function request<T>(config: RequestConfig): Promise<T> {
  const res = await api.client.request<Envelope<T>>({ ...config, baseURL: serviceBase() });
  const body = res.data;
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0) {
    throw new Error(body.message || `请求失败（${body.code}）`);
  }
  return (body && typeof body === 'object' ? body.data : body) as T;
}

/** 未读数 */
export function getNotifyCount(): Promise<NotificationCount> {
  return request<NotificationCount>({ url: '/Notify/Count', method: 'get' });
}

/** 最近未读（铃铛下拉） */
export async function getRecentNotifications(size = 10): Promise<NotificationItem[]> {
  const list = await request<unknown[]>({ url: '/Notify/Recent', method: 'get', params: { size } });
  return Array.isArray(list) ? list.map(toNotificationItem) : [];
}

/** 分页查询 */
export async function getNotifications(params: {
  pageIndex?: number;
  pageSize?: number;
  category?: string;
  read?: boolean;
  start?: string;
  end?: string;
  key?: string;
}): Promise<NotificationPage> {
  const data = await request<Record<string, unknown>>({
    url: '/Notify/List',
    method: 'get',
    params: {
      pageIndex: params.pageIndex ?? 1,
      pageSize: params.pageSize ?? 20,
      category: params.category || undefined,
      read: params.read,
      start: params.start || undefined,
      end: params.end || undefined,
      key: params.key || undefined,
    },
  });
  const items = (data?.items ?? data?.Items ?? []) as unknown[];
  return {
    pageIndex: num(data ?? {}, 'pageIndex', 'PageIndex') || (params.pageIndex ?? 1),
    pageSize: num(data ?? {}, 'pageSize', 'PageSize') || (params.pageSize ?? 20),
    totalCount: num(data ?? {}, 'totalCount', 'TotalCount'),
    items: (Array.isArray(items) ? items : []).map(toNotificationItem),
  };
}

/** 详情 */
export async function getNotificationDetail(id: number): Promise<NotificationItem> {
  const data = await request<unknown>({ url: '/Notify/Detail', method: 'get', params: { id } });
  return toNotificationItem(data);
}

/** 标记已读 */
export function markNotificationRead(item: Pick<NotificationItem, 'id' | 'bizId'>): Promise<unknown> {
  return request({ url: '/Notify/Read', method: 'post', data: { id: item.id, bizId: item.bizId ?? null, channel: 'InApp' } });
}

/** 全部已读 */
export function markAllNotificationsRead(): Promise<{ count: number }> {
  return request<{ count: number }>({ url: '/Notify/ReadAll', method: 'post' });
}

/** 处理通知 */
export function handleNotification(item: Pick<NotificationItem, 'id' | 'bizId'>, result: string): Promise<unknown> {
  return request({ url: '/Notify/Handle', method: 'post', data: { id: item.id, bizId: item.bizId ?? null, result } });
}

/** 删除通知 */
export function deleteNotification(id: number): Promise<unknown> {
  return request({ url: '/Notify/Delete', method: 'post', data: { id } });
}

/** 分类偏好 */
export async function getNotificationPreferences(): Promise<NotificationPreference[]> {
  const list = await request<unknown[]>({ url: '/Notify/Preferences', method: 'get' });
  return (Array.isArray(list) ? list : []).map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    const channels = getFieldValue(row, 'channels') ?? getFieldValue(row, 'Channels');
    return {
      category: str(row, 'category', 'Category'),
      channels: Array.isArray(channels) ? channels.map(String) : String(channels ?? '').split(',').filter(Boolean),
    };
  });
}

/** 保存分类偏好 */
export function saveNotificationPreferences(category: string, channels: string[]): Promise<unknown> {
  return request({ url: '/Notify/SavePreferences', method: 'post', data: { category, channels: channels.join(',') } });
}

/** 注册移动端推送设备 */
export function registerNotifyDevice(token: string, platform: string): Promise<unknown> {
  return request({ url: '/Notify/RegisterDevice', method: 'post', data: { token, platform } });
}

/** 注销移动端推送设备 */
export function unregisterNotifyDevice(token: string): Promise<{ count: number }> {
  return request<{ count: number }>({ url: '/Notify/UnregisterDevice', method: 'post', data: { token } });
}

/** 申请一次性 SSE 票据 */
export function getStreamTicket(): Promise<{ ticket: string; expiresIn: number }> {
  return request<{ ticket: string; expiresIn: number }>({ url: '/Notify/StreamTicket', method: 'post' });
}

// ── SSE ──────────────────────────────────────────────────────────────

/** 重连退避（1/2/4/8/30 秒封顶） */
export function nextReconnectDelay(attempt: number): number {
  const table = [1000, 2000, 4000, 8000, 30000];
  const index = Math.max(0, Math.min(Math.floor(attempt), table.length - 1));
  return table[index]!;
}

/** 组装 SSE 地址（一次性票据，不拼长期令牌） */
export function buildStreamUrl(base: string, ticket: string, lastId = 0): string {
  const root = getServiceBaseUrl(base);
  const params = new URLSearchParams({ ticket, lastId: String(lastId || 0) });
  return `${root}/Notify/Stream?${params.toString()}`;
}

/** 通知 SSE 事件 */
export type NotifyStreamEvent =
  | { type: 'notification'; data: NotificationItem }
  | { type: 'count'; count: number }
  | { type: 'heartbeat' };

/** SSE 帧解析器（支持 event/data/id 与注释心跳） */
export function createNotifyStreamParser(onEvent: (event: NotifyStreamEvent) => void) {
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];

  const dispatch = () => {
    const name = eventName || 'message';
    const payload = dataLines.join('\n').trim();
    eventName = '';
    dataLines = [];
    if (!payload) {
      if (name === 'ping') onEvent({ type: 'heartbeat' });
      return;
    }
    try {
      const json = JSON.parse(payload) as Record<string, unknown>;
      if (name === 'count') onEvent({ type: 'count', count: Number(json.count ?? json.Count ?? 0) || 0 });
      else if (name === 'notification') onEvent({ type: 'notification', data: toNotificationItem(json) });
      else if (name === 'heartbeat' || name === 'ping') onEvent({ type: 'heartbeat' });
    } catch {
      /* 忽略坏帧 */
    }
  };

  const consume = (line: string) => {
    if (!line) {
      dispatch();
      return;
    }
    if (line.startsWith(':')) {
      onEvent({ type: 'heartbeat' });
      return;
    }
    if (line.startsWith('event:')) eventName = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) consume(line.replace(/\r$/, ''));
    },
    flush() {
      if (buffer) {
        consume(buffer.replace(/\r$/, ''));
        buffer = '';
      }
      dispatch();
    },
  };
}

/** 通知流句柄 */
export interface NotifyStreamHandle {
  stop: () => void;
}

/**
 * 建立通知实时流（自动重连）
 *
 * @param handlers 事件回调
 * @returns 句柄；调用 stop 关闭连接并停止重连
 */
export function createNotifyStream(handlers: {
  onNotification?: (item: NotificationItem) => void;
  onCount?: (count: number) => void;
  onStateChange?: (state: 'connecting' | 'open' | 'error' | 'closed') => void;
  lastId?: number;
}): NotifyStreamHandle {
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let stopped = false;
  let lastId = handlers.lastId ?? 0;

  const connect = async () => {
    if (stopped) return;
    handlers.onStateChange?.('connecting');
    try {
      const { ticket } = await getStreamTicket();
      if (stopped) return;
      source = new EventSource(buildStreamUrl(serviceBase(), ticket, lastId));
      source.onopen = () => {
        attempt = 0;
        handlers.onStateChange?.('open');
      };
      source.onmessage = (event) => {
        const parser = createNotifyStreamParser((e) => {
          if (e.type === 'notification') {
            lastId = Math.max(lastId, e.data.id);
            handlers.onNotification?.(e.data);
          } else if (e.type === 'count') handlers.onCount?.(e.count);
        });
        parser.push(`${event.data}\n\n`);
        parser.flush();
      };
      for (const name of ['notification', 'count']) {
        source.addEventListener(name, (event) => {
          const parser = createNotifyStreamParser((e) => {
            if (e.type === 'notification') {
              lastId = Math.max(lastId, e.data.id);
              handlers.onNotification?.(e.data);
            } else if (e.type === 'count') handlers.onCount?.(e.count);
          });
          parser.push(`event: ${name}\ndata: ${(event as MessageEvent).data}\n\n`);
          parser.flush();
        });
      }
      source.onerror = () => {
        source?.close();
        source = null;
        if (stopped) return;
        handlers.onStateChange?.('error');
        const delay = nextReconnectDelay(attempt++);
        timer = setTimeout(() => void connect(), delay);
      };
    } catch {
      if (stopped) return;
      handlers.onStateChange?.('error');
      const delay = nextReconnectDelay(attempt++);
      timer = setTimeout(() => void connect(), delay);
    }
  };

  void connect();

  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      source?.close();
      source = null;
      handlers.onStateChange?.('closed');
    },
  };
}
