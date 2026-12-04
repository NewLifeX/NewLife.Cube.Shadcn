/**
 * 轻量富文本编辑器（HTML / RichText 字段）
 *
 * 基于 contenteditable，不引入大型编辑器依赖：
 * 粗体、斜体、有序/无序列表、链接与 HTML 源码切换；
 * 失焦、源码回切时按白名单清理，提交前 FormPanel 还会再清理一次。
 */
import { useEffect, useRef, useState } from 'react';
import { Bold, Code2, Italic, Link2, List, ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { sanitizeRichTextHtml, sanitizeUrl } from '@/lib/sanitize';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** 富文本编辑器 */
export default function RichTextEditor({ value, onChange, disabled }: RichTextEditorProps) {
  const t = useT();
  const editorRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState(false);
  const [html, setHtml] = useState(value ?? '');

  useEffect(() => {
    setHtml(value ?? '');
    const el = editorRef.current;
    if (!el || source) return;
    // 编辑中的输入由 contenteditable 自己维护，只在失焦/外部赋值时回写，避免光标跳动
    if (document.activeElement !== el && el.innerHTML !== (value ?? '')) el.innerHTML = value ?? '';
  }, [value, source]);

  const emit = () => {
    const next = editorRef.current?.innerHTML ?? '';
    setHtml(next);
    onChange(next);
  };

  const emitSanitized = () => {
    const el = editorRef.current;
    if (!el || disabled) return;
    const safe = sanitizeRichTextHtml(el.innerHTML);
    if (safe !== el.innerHTML) el.innerHTML = safe;
    setHtml(safe);
    onChange(safe);
  };

  const exec = (command: string, arg?: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    emit();
  };

  const insertLink = () => {
    if (disabled) return;
    const url = window.prompt(t('请输入链接地址'))?.trim();
    if (!url) return;
    const safe = sanitizeUrl(url);
    if (!safe) {
      toast.error(t('链接地址不合法'));
      return;
    }
    exec('createLink', safe);
  };

  const toggleSource = () => {
    if (!source) {
      setSource(true);
      return;
    }
    const safe = sanitizeRichTextHtml(html);
    setHtml(safe);
    onChange(safe);
    setSource(false);
  };

  const tools = [
    { key: 'bold', label: t('粗体'), icon: Bold, run: () => exec('bold') },
    { key: 'italic', label: t('斜体'), icon: Italic, run: () => exec('italic') },
    { key: 'ul', label: t('无序列表'), icon: List, run: () => exec('insertUnorderedList') },
    { key: 'ol', label: t('有序列表'), icon: ListOrdered, run: () => exec('insertOrderedList') },
    { key: 'link', label: t('插入链接'), icon: Link2, run: insertLink },
  ];

  return (
    <div className="rounded-md border" data-testid="rich-text-editor">
      <div className="flex flex-wrap items-center justify-end gap-1 border-b px-2 py-1">
        {tools.map((tool) => (
          <Button
            key={tool.key}
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title={tool.label}
            disabled={disabled || source}
            onMouseDown={(event) => event.preventDefault()}
            onClick={tool.run}
          >
            <tool.icon className="h-3.5 w-3.5" />
          </Button>
        ))}
        <Button
          type="button"
          variant={source ? 'secondary' : 'ghost'}
          size="sm"
          className="h-6 px-2 text-xs"
          onClick={toggleSource}
          title={source ? t('返回富文本') : t('HTML 源码')}
        >
          <Code2 className="mr-1 h-3 w-3" />{source ? t('富文本') : 'HTML'}
        </Button>
      </div>
      {source ? (
        <Textarea
          rows={8}
          className="rounded-none border-0 font-mono text-xs shadow-none focus-visible:ring-0"
          value={html}
          onChange={(event) => {
            setHtml(event.target.value);
            onChange(event.target.value);
          }}
          disabled={disabled}
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={t('富文本')}
          className={cn(
            'ai-markdown min-h-40 overflow-y-auto px-3 py-2 text-sm outline-none',
            disabled && 'cursor-not-allowed opacity-50',
          )}
          onInput={emit}
          onBlur={emitSanitized}
        />
      )}
    </div>
  );
}
