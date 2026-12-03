/**
 * Markdown 渲染（AI 回复）
 *
 * 用 marked 渲染 GFM（表格/列表/代码块），并覆盖 html/code 令牌：
 * - AI 输出里的 raw HTML 一律转义，防 XSS；
 * - 代码块加语言徽标并转义内容。
 * 渲染异常时降级为转义纯文本，不打断对话。
 */
import { marked, type MarkedOptions } from 'marked';

/** HTML 转义 */
export function escapeHtml(text: string): string {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

type Renderer = NonNullable<MarkedOptions['renderer']>;

let renderer: Renderer | null = null;

function getRenderer(): Renderer {
  if (renderer) return renderer;

  const r = new marked.Renderer() as unknown as Renderer;
  // raw HTML 转义显示
  r.html = (token: any) => escapeHtml(String(token?.text ?? ''));
  // 代码块：语言徽标 + 内容转义
  r.code = (token: any) => {
    const lang = String(token?.lang ?? '').match(/^\S+/)?.[0] ?? '';
    const label = lang ? `<span class="ai-code-lang">${escapeHtml(lang)}</span>` : '';
    const body = String(token?.text ?? '').replace(/\n+$/, '');
    return `<pre>${label}<code class="language-${escapeHtml(lang)}">${escapeHtml(body)}</code></pre>`;
  };
  return (renderer = r);
}

/**
 * 渲染 Markdown
 *
 * @param text Markdown 原文
 * @returns 安全 HTML
 */
export function renderMarkdown(text: string): string {
  if (!text) return '';
  try {
    return marked.parse(text, { gfm: true, breaks: true, renderer: getRenderer() }) as string;
  } catch {
    return escapeHtml(text).replace(/\r?\n/g, '<br>');
  }
}
