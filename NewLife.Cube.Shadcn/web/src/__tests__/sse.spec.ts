// AI SSE 解析、MFA 令牌与验证码提取
import { describe, expect, it } from 'vitest';
import { createSseParser, extractCaptcha, extractMfaToken, type AiSseEvent } from '@/lib/sse';

describe('AI SSE 解析', () => {
  it('跨块拼接后逐行解析 data 事件', () => {
    const events: AiSseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));

    parser.push('data: {"type":"content_delta","content":"你');
    parser.push('好"}\n\ndata: {"type":"tool_call_start","name":"fill_form","toolCallId":"t1"}\n');
    parser.flush();

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ type: 'content_delta', content: '你好' });
    expect(events[1]).toMatchObject({ type: 'tool_call_start', name: 'fill_form', toolCallId: 't1' });
  });

  it('忽略注释、坏 JSON 与缺少 type 的事件', () => {
    const events: AiSseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push(': heartbeat\n\ndata: not-json\n\ndata: {"content":"x"}\n\ndata: {"type":"error","message":"boom"}\n');
    parser.flush();
    expect(events).toEqual([{ type: 'error', message: 'boom' }]);
  });

  it('从消息与响应体提取 MFA 令牌', () => {
    expect(extractMfaToken('mfa_required:abc123')).toBe('abc123');
    expect(extractMfaToken('需要二步验证', { mfaToken: 'xyz' })).toBe('xyz');
    expect(extractMfaToken('普通错误')).toBe('');
  });

  it('从响应体提取图片验证码', () => {
    expect(extractCaptcha({ captchaId: 'c1', captchaImage: '<svg/>' })).toEqual({ captchaId: 'c1', image: '<svg/>' });
    expect(extractCaptcha(null)).toBeNull();
  });
});
