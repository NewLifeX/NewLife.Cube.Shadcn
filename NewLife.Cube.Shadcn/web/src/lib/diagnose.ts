/**
 * AI 系统诊断流（E-03）
 *
 * `GET /api/Admin/Index/AiDiagnose` 以 SSE 逐段输出：
 * `{"type":"meta"}` / `{"type":"text","content":"..."}` / `{"type":"done"}`。
 * 未开启 AI 时返回普通 JSON 业务错误，这里统一转成可读异常。
 */
import { API_BASE } from '@/api';
import api from '@/api';

/** 诊断回调 */
export interface DiagnoseHandlers {
  onMeta?: (meta: { model?: string; thinking?: boolean }) => void;
  onChunk: (text: string) => void;
  signal?: AbortSignal;
}

/** 从业务 JSON 中提取错误消息 */
function messageOf(body: unknown): string {
  if (body && typeof body === 'object') {
    const row = body as { message?: string; code?: number };
    if (row.message) return row.message;
    if (row.code) return `请求失败（${row.code}）`;
  }
  return 'AI 诊断失败';
}

/**
 * 流式 AI 诊断
 *
 * @param handlers 文本增量与元数据回调
 * @throws 未开启 AI、网络错误或服务端业务错误
 */
export async function streamDiagnose(handlers: DiagnoseHandlers): Promise<void> {
  const token = api.tokenManager.getToken();
  const res = await fetch(`${API_BASE}/Admin/Index/AiDiagnose`, {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    signal: handlers.signal,
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok || !contentType.includes('text/event-stream')) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* 非 JSON 响应 */
    }
    throw new Error(messageOf(body) || `${res.status} ${res.statusText}`);
  }
  if (!res.body) throw new Error('浏览器不支持流式响应');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const consume = (line: string) => {
    const text = line.trim();
    if (!text.startsWith('data:')) return;
    const payload = text.slice(5).trim();
    if (!payload) return;
    try {
      const event = JSON.parse(payload) as { type?: string; content?: string; model?: string; thinking?: boolean };
      if (event.type === 'text' && event.content) handlers.onChunk(event.content);
      else if (event.type === 'meta') handlers.onMeta?.({ model: event.model, thinking: event.thinking });
    } catch {
      /* 忽略坏帧 */
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) consume(line);
  }
  if (buffer) consume(buffer);
}
