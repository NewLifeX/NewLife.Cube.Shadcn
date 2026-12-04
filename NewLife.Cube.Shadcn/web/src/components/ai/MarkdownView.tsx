/**
 * Markdown 渲染容器（含 Mermaid）
 *
 * AI 回复与诊断报告统一使用：先做 HTML 白名单清理，再在挂载后把 mermaid 代码块渲染为图。
 */
import { useEffect, useRef } from 'react';
import { renderMarkdown } from '@/lib/markdown';
import { sanitizeHtml } from '@/lib/sanitize';
import { renderMermaidBlocks } from '@/lib/mermaid';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/app';

/** 渲染 Markdown（或已渲染 HTML），并在站点提供 Mermaid 脚本时渲染图 */
export default function MarkdownView({ text, html, className }: { text?: string; html?: string; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mermaidUrl = useAppStore((s) => s.site?.features?.ai?.mermaidUrl);
  const inner = html ?? sanitizeHtml(renderMarkdown(text ?? ''));

  useEffect(() => {
    void renderMermaidBlocks(ref.current, mermaidUrl);
  }, [inner, mermaidUrl]);

  return (
    <div
      ref={ref}
      className={cn('ai-markdown', className)}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}
