/**
 * SSE 流解析（AI 对话）
 *
 * 后端 `/Ai/AiChat` 按 `data: {json}\n` 逐行下发事件，事件类型：
 * content_delta / tool_call_start / tool_call_done / tool_call_error / run_js / error，
 * 以及可忽略的 message_start / message_done / thinking_delta / heartbeat。
 */

/** SSE 事件（字段由后端事件类型决定） */
export interface AiSseEvent {
  type: string;
  /** 文本增量 */
  content?: string;
  /** 工具名 */
  name?: string;
  /** 工具调用编号 */
  toolCallId?: string;
  /** 工具结果（JSON 字符串） */
  result?: string;
  /** 浏览器脚本执行的检查点编号 */
  checkpointId?: string;
  /** 浏览器脚本 */
  script?: string;
  /** 错误消息 */
  message?: string;
  [key: string]: unknown;
}

/** 逐块解析器 */
export interface SseParser {
  /** 追加一段响应文本，触发已完成行的回调 */
  push: (chunk: string) => void;
  /** 冲刷尾部残留（流结束时调用） */
  flush: () => void;
}

/**
 * 创建 SSE 行解析器
 *
 * 只处理单行 `data:` 事件，忽略注释、空行与无法解析的 JSON；
 * 单个坏事件不应中断后续流。
 *
 * @param onEvent 事件回调
 */
export function createSseParser(onEvent: (event: AiSseEvent) => void): SseParser {
  let buffer = '';

  const consumeLine = (line: string) => {
    const raw = line.trim();
    if (!raw.startsWith('data:')) return;
    const payload = raw.slice(5).trim();
    if (!payload) return;
    try {
      const event = JSON.parse(payload) as AiSseEvent;
      if (event && typeof event.type === 'string') onEvent(event);
    } catch {
      /* 忽略坏事件 */
    }
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) consumeLine(line);
    },
    flush() {
      if (buffer) {
        consumeLine(buffer);
        buffer = '';
      }
    },
  };
}

/** 从登录失败消息中提取 MFA 令牌（兼容新旧协议） */
export function extractMfaToken(message?: string | null, data?: unknown): string {
  const fromData = (data as { mfaToken?: string } | null)?.mfaToken;
  if (fromData) return fromData;
  const matched = (message ?? '').match(/mfa_required:(\S+)/);
  return matched ? (matched[1] ?? '') : '';
}

/** 从错误响应中提取图片验证码（登录/注册触发风控时） */
export function extractCaptcha(data: unknown): { captchaId: string; image: string } | null {
  const raw = data as { captchaId?: string; captchaImage?: string } | null;
  if (!raw?.captchaId || !raw?.captchaImage) return null;
  return { captchaId: raw.captchaId, image: raw.captchaImage };
}
