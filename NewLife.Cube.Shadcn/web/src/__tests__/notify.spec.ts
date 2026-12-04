// 通知域：重连退避、流地址、SSE 帧解析与记录归一
import { describe, expect, it } from 'vitest';
import {
  buildStreamUrl,
  createNotifyStreamParser,
  nextReconnectDelay,
  toNotificationItem,
  type NotifyStreamEvent,
} from '@/lib/notify';

describe('通知实时流', () => {
  it('重连按 1/2/4/8/30 秒退避并封顶', () => {
    expect([0, 1, 2, 3, 4, 9].map(nextReconnectDelay)).toEqual([1000, 2000, 4000, 8000, 30000, 30000]);
  });

  it('流地址使用一次性票据并带最后编号', () => {
    const url = buildStreamUrl('https://host/api', 'T1', 42);
    expect(url).toBe('https://host/Notify/Stream?ticket=T1&lastId=42');
    expect(url).not.toContain('token');
  });

  it('解析 notification/count 事件、跨块拼接与心跳', () => {
    const events: NotifyStreamEvent[] = [];
    const parser = createNotifyStreamParser((event) => events.push(event));

    parser.push(': ping\n\nevent: notification\nid: 9\ndata: {"Id":9,"Title":"告警","Read":false}\n\nevent: count\ndata: {"count":3}\n\n');
    parser.push('event: notification\ndata: {"Id":10,"Title":"新消息"}\n');
    parser.push('\n');
    parser.flush();

    expect(events.filter((e) => e.type === 'heartbeat').length).toBeGreaterThan(0);
    const notifications = events.filter((e) => e.type === 'notification') as Extract<NotifyStreamEvent, { type: 'notification' }>[];
    expect(notifications.map((e) => e.data.title)).toEqual(['告警', '新消息']);
    expect(notifications[0]!.data.read).toBe(false);
    const counts = events.filter((e) => e.type === 'count') as Extract<NotifyStreamEvent, { type: 'count' }>[];
    expect(counts[0]!.count).toBe(3);
  });

  it('记录归一兼容 PascalCase 与 camelCase', () => {
    expect(toNotificationItem({ Id: 1, Title: 'T', Read: true, CreateTime: '2026-12-04' })).toMatchObject({
      id: 1,
      title: 'T',
      read: true,
      createTime: '2026-12-04',
    });
    expect(toNotificationItem({ id: 2, title: 'x', read: false })).toMatchObject({ id: 2, read: false });
  });
});
