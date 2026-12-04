/**
 * AI 助手（右下角悬浮球 + 对话面板）
 *
 * 协议与 Vue/React 皮肤一致：
 * POST `/Ai/AiChat`（body 携带 area/controller 目标页面 + sessionId）→ SSE
 * `{type: content_delta|tool_call_start|tool_call_done|tool_call_error|run_js|error}`
 *
 * 能力：会话按页面隔离、快捷指令、深度思考、最大化、清空、
 * 工具调用可视化、run_js 浏览器操作回传、fill_form 表单智能填充、Markdown 流式渲染。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { Bot, Eraser, Maximize2, Minimize2, Send, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useAppStore, useT } from '@/stores/app';
import { api } from '@/api';
import { applyAiFillValues } from '@/lib/aiFill';
import { encodeAiQuery, getAiListQuery, resolveAiTarget, resolvePageKind, resolveRecordId } from '@/lib/aiContext';
import { createSseParser, type AiSseEvent } from '@/lib/sse';
import { escapeHtml, renderMarkdown } from '@/lib/markdown';
import MarkdownView from '@/components/ai/MarkdownView';
import { toast } from '@/lib/toast';

interface ChatMsg {
  id: number;
  type: 'user' | 'assistant';
  text?: string;
  html: string;
}

interface ToolCard {
  id: string;
  name: string;
  status: 'start' | 'done' | 'error';
}

interface AiConfig {
  enabled: boolean;
  primary: string;
  secondary: string;
}

let seq = 0;

/** 页面会话键：/Admin/User → 'Admin/User' */
function pageKeyOf(pathname: string): string {
  return pathname.replace(/^\//, '') || '/';
}

/** 读取或创建当前页面的会话号（sessionStorage 按标签页×页面隔离） */
function loadSessionId(key: string): string {
  let sid = sessionStorage.getItem('cube-ai-session:' + key);
  if (!sid) {
    sid = 's' + Date.now() + Math.random().toString(16).substring(2, 8);
    sessionStorage.setItem('cube-ai-session:' + key, sid);
  }
  return sid;
}

/** 序列化脚本执行结果，处理循环引用/函数等无法 JSON 化的值 */
function serializeResult(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'function') return '[Function]';
  if (typeof value === 'symbol' || typeof value === 'bigint') return String(value);
  if (typeof value === 'object') {
    try {
      const s = JSON.stringify(value);
      return s === undefined ? String(value) : s;
    } catch {
      return String(value);
    }
  }
  return JSON.stringify(value);
}

/** AI 端点请求头：令牌 + 当前语言 */
function buildAiHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { 'Accept-Language': useAppStore.getState().language };
  const token = api.tokenManager.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

export default function AiAssistant() {
  const location = useLocation();
  const t = useT();
  const site = useAppStore((s) => s.site);

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [tools, setTools] = useState<ToolCard[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [think, setThink] = useState(false);
  const [maximized, setMaximized] = useState(() => {
    try {
      return localStorage.getItem('cube-ai-maximized') === '1';
    } catch {
      return false;
    }
  });
  const [config, setConfig] = useState<AiConfig>({ enabled: false, primary: '', secondary: '' });

  const bodyRef = useRef<HTMLDivElement>(null);
  const pageKey = useMemo(() => pageKeyOf(location.pathname), [location.pathname]);
  const sessionIdRef = useRef(loadSessionId(pageKey));
  const target = useMemo(() => resolveAiTarget(location.pathname), [location.pathname]);
  const pageKind = useMemo(() => resolvePageKind(location.pathname, location.search), [location.pathname, location.search]);
  const recordId = useMemo(() => resolveRecordId(location.pathname, location.search), [location.pathname, location.search]);
  const isEdit = recordId > 0 || pageKind === 'detail';
  const toolsRef = useRef<ToolCard[]>([]);

  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);

  // 路由切换 → 切换会话
  useEffect(() => {
    sessionIdRef.current = loadSessionId(pageKey);
  }, [pageKey]);

  // AI 配置：站点 features.ai 优先，缺失时回退 /Cube/GetAiConfig
  useEffect(() => {
    const ai = site?.features?.ai;
    if (ai) {
      setConfig({ enabled: !!ai.enabled, primary: ai.primaryColor ?? '', secondary: ai.secondaryColor ?? '' });
      return;
    }
    api.client
      .get('/Cube/GetAiConfig')
      .then((res) => {
        const raw = (res.data as { data?: Record<string, unknown> })?.data ?? {};
        const pick = (key: string) => {
          if (raw[key] !== undefined) return raw[key];
          const lower = key.toLowerCase();
          const hit = Object.keys(raw).find((k) => k.toLowerCase() === lower);
          return hit ? raw[hit] : undefined;
        };
        setConfig({
          enabled: !!pick('AISwitch'),
          primary: String(pick('AIPrimaryColor') ?? ''),
          secondary: String(pick('AISecondaryColor') ?? ''),
        });
      })
      .catch(() => setConfig({ enabled: false, primary: '', secondary: '' }));
  }, [site]);

  const scrollBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  const toggleMaximize = () => {
    setMaximized((v) => {
      const next = !v;
      try {
        localStorage.setItem('cube-ai-maximized', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  /** 处理工具事件 */
  const handleTool = useCallback(
    (status: 'start' | 'done' | 'error', json: AiSseEvent) => {
      const id = json.toolCallId || '';
      const name = json.name || '';
      const existing = toolsRef.current.find((item) => item.id === id);
      // 同步更新 ref：同批次连续到达的 start/done 不能等 useEffect，否则重复建卡片
      const next = existing
        ? toolsRef.current.map((item) => (item.id === id ? { ...item, status, name: name || item.name } : item))
        : [...toolsRef.current, { id, name, status }];
      toolsRef.current = next;
      setTools(next);

      if (status === 'done' && name === 'fill_form' && json.result) {
        try {
          const data = JSON.parse(json.result) as { kind?: string; values?: Record<string, unknown> };
          if (data?.kind === 'fill_form' && data.values) {
            if (applyAiFillValues(data.values)) {
              const names = Object.keys(data.values).join(', ');
              toast.success(t('表单已智能填充 {0} 个字段：{1}', Object.keys(data.values).length, names));
            }
          }
        } catch {
          /* 解析失败忽略 */
        }
      }
      scrollBottom();
    },
    [scrollBottom, t],
  );

  /** run_js：执行后端下发脚本并回传结果 */
  const handleRunJs = useCallback(async (json: AiSseEvent) => {
    const checkpointId = String(json.checkpointId ?? '');
    const script = String(json.script ?? '');
    let result: string;
    try {
      // 后端下发的脚本仅在当前页面上下文执行，用于读取页面数据/触发表单填写
      const fn = new Function(script);
      const value = fn();
      result = JSON.stringify({ ok: true, value: serializeResult(value) });
    } catch (error) {
      result = JSON.stringify({ ok: false, error: (error as Error)?.message || String(error) });
    }
    if (result.length > 8192) result = result.substring(0, 8192);
    try {
      await fetch('/Ai/OperationResult', {
        method: 'POST',
        headers: buildAiHeaders(true),
        body: JSON.stringify({ checkpointId, result }),
      });
    } catch {
      // 回传失败忽略，后端会超时自动失败
    }
  }, []);

  /** 发送消息（输入框与快捷指令共用） */
  const sendText = async (raw: string) => {
    if (streaming) return;
    const text = raw.trim();
    if (!text) return;

    setStreaming(true);
    const userMsg: ChatMsg = { id: ++seq, type: 'user', text, html: '' };
    const aiMsg: ChatMsg = { id: ++seq, type: 'assistant', html: '' };
    setMessages((list) => [...list, userMsg, aiMsg]);
    scrollBottom();

    let full = '';
    const updateAssistant = (html: string) => {
      setMessages((list) => list.map((item) => (item.id === aiMsg.id ? { ...item, html } : item)));
    };

    try {
      const resp = await fetch('/Ai/AiChat', {
        method: 'POST',
        headers: buildAiHeaders(true),
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          message: text,
          page: pageKind,
          mode: isEdit ? 'edit' : 'add',
          id: recordId || 0,
          query: encodeAiQuery(getAiListQuery(location.pathname)),
          area: target.area,
          controller: target.controller,
          url: location.pathname + (location.search || ''),
          think,
        }),
      });

      if (!resp.ok || !resp.body) {
        let message = `HTTP ${resp.status}`;
        try {
          const data = (await resp.json()) as { message?: string };
          if (data?.message) message = data.message;
        } catch {
          /* ignore */
        }
        throw new Error(message);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser((event) => {
        switch (event.type) {
          case 'content_delta':
            full += event.content || '';
            updateAssistant(renderMarkdown(full));
            scrollBottom();
            break;
          case 'tool_call_start':
            handleTool('start', event);
            break;
          case 'tool_call_done':
            handleTool('done', event);
            break;
          case 'tool_call_error':
            handleTool('error', event);
            break;
          case 'run_js':
            void handleRunJs(event);
            break;
          case 'error':
            updateAssistant(`<span class="text-destructive">⚠️ ${escapeHtml(event.message || t('AI 调用失败'))}</span>`);
            scrollBottom();
            break;
          default:
            // message_start / message_done / thinking_delta / heartbeat 无需处理
            break;
        }
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (error) {
      updateAssistant(
        `<span class="text-destructive">⚠️ ${escapeHtml((error as Error)?.message || t('请求失败，请确认已开启 AI 助手'))}</span>` +
          `<br><small class="text-muted-foreground">${escapeHtml(t('请求失败，请确认已开启 AI 助手'))}</small>`,
      );
    } finally {
      setTools((list) => list.map((item) => (item.status === 'start' ? { ...item, status: 'error', name: item.name + t('已中断') } : item)));
      setStreaming(false);
    }
  };

  const clear = () => {
    setMessages([]);
    setTools([]);
    try {
      sessionStorage.removeItem('cube-ai-session:' + pageKey);
    } catch {
      /* ignore */
    }
    sessionIdRef.current = loadSessionId(pageKey);
  };

  const style = useMemo(
    () =>
      ({
        '--ai-primary': config.primary || '#2ecc71',
        '--ai-secondary': config.secondary || '#1e8e3e',
      }) as CSSProperties,
    [config.primary, config.secondary],
  );

  if (!config.enabled) return null;

  const prompts = [
    { show: pageKind !== 'form', text: t('帮我分析当前列表数据'), label: `📊 ${t('帮我分析当前列表数据')}` },
    { show: pageKind !== 'detail', text: t('帮我填写表单'), label: `📝 ${t('帮我填写表单')}` },
    { show: true, text: t('系统诊断'), label: `🩺 ${t('系统诊断')}` },
  ];

  return (
    <div className="fixed bottom-6 right-6 z-[3000]" style={style} data-testid="ai-assistant">
      {!open && (
        <button
          type="button"
          data-testid="ai-fab"
          title={t('AI 助手，点击打开对话面板')}
          aria-label={t('AI 助手')}
          className="flex h-14 w-14 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:scale-105"
          style={{ background: 'linear-gradient(135deg, var(--ai-primary), var(--ai-secondary))' }}
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <g fill="#ffffff">
              <circle cx="12" cy="7" r="4.6" />
              <circle cx="17" cy="12" r="4.6" />
              <circle cx="12" cy="17" r="4.6" />
              <circle cx="7" cy="12" r="4.6" />
            </g>
            <circle cx="12" cy="12" r="2.6" fill="var(--ai-primary)" />
          </svg>
        </button>
      )}

      {open && (
        <div
          data-testid="ai-panel"
          className={cn(
            'flex flex-col overflow-hidden border bg-card shadow-2xl',
            maximized
              ? 'fixed inset-4 z-[3100] rounded-xl'
              : 'absolute bottom-0 right-0 h-[70vh] min-h-[420px] w-[min(460px,calc(100vw-2rem))] rounded-xl',
          )}
        >
          <header
            className="flex items-center justify-between px-3 py-2 text-white"
            style={{ background: 'linear-gradient(135deg, var(--ai-primary), var(--ai-secondary))' }}
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Bot className="h-4 w-4" />
              {t('AI 助手')}
            </span>
            <div className="flex items-center">
              <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" title={maximized ? t('还原') : t('最大化')} onClick={toggleMaximize}>
                {maximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" title={t('清空会话')} onClick={clear}>
                <Eraser className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" title={t('折叠')} onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <div ref={bodyRef} className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
            {!messages.length && (
              <div className="space-y-3 text-muted-foreground">
                <p className="flex items-center gap-1">
                  <Sparkles className="h-4 w-4" />
                  {t('AI 助手')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {prompts.filter((p) => p.show).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className="rounded-full border px-3 py-1 text-xs hover:bg-accent"
                      onClick={() => void sendText(p.text)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={cn('flex', msg.type === 'user' ? 'justify-end' : 'justify-start')}>
                {msg.type === 'user' ? (
                  <div
                    className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-white"
                    style={{ background: 'var(--ai-primary)' }}
                  >
                    {msg.text}
                  </div>
                ) : (
                  <MarkdownView html={msg.html} className="w-full break-words rounded-lg bg-muted px-3 py-2" />
                )}
              </div>
            ))}

            {tools.map((card) => (
              <div
                key={card.id}
                className={cn(
                  'rounded-md border px-3 py-1.5 text-xs',
                  card.status === 'done' && 'border-green-500/40 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200',
                  card.status === 'error' && 'border-destructive/40 text-destructive',
                )}
              >
                {card.status === 'start' && <>🔧 {t('执行中')} <b>{card.name}</b>...</>}
                {card.status === 'done' && <>✅ <b>{card.name}</b> {t('完成')}</>}
                {card.status === 'error' && <>❌ <b>{card.name}</b> {t('失败')}</>}
              </div>
            ))}
          </div>

          <footer className="border-t p-2">
            <label className="mb-1 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={think} onCheckedChange={setThink} />
              {t('深度思考')}
            </label>
            <div className="flex items-end gap-2">
              <textarea
                data-testid="ai-input"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    const text = input;
                    setInput('');
                    void sendText(text);
                  }
                }}
                placeholder={t('请输入问题，Enter 发送')}
                className="max-h-28 min-h-9 flex-1 resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <Button
                size="icon"
                data-testid="ai-send"
                disabled={streaming}
                onClick={() => {
                  const text = input;
                  setInput('');
                  void sendText(text);
                }}
                title={t('发送')}
                style={{ background: 'var(--ai-primary)' }}
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}
