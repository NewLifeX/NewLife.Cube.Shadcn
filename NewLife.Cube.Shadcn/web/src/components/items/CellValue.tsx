/**
 * 列表单元格渲染（C-03）
 *
 * 覆盖 `/meta.list` 的 ItemType：主键、布尔、枚举/多选标签、Map 关联、超链接/虚拟列、
 * 图片缩略图、附件下载、颜色/图标、数值/百分比/金额/容量、时长、日期时间、密码掩码、
 * HTML/Markdown（白名单清理）与 Json 折叠。
 */
import type { FieldMapping } from '@newlifex/cube';
import { getFieldValue, resolveUrl } from '@newlifex/cube';
import { Check, Download, FileText, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import EnableSwitch from '@/components/items/EnableSwitch';
import { cn } from '@/lib/utils';
import { resolveListControl, formatJsonText, formatListValue, isBooleanField, jsonPreview, type ListControl } from '@/lib/fieldControls';
import { sanitizeHtml, isImageUrl } from '@/lib/sanitize';
import { renderMarkdown } from '@/lib/markdown';
import { useT } from '@/stores/app';

/** 附件地址：数字按主键走下载接口，其余按原地址 */
export function attachmentHref(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^\d+$/.test(text)) return `/Cube/File?id=${text}`;
  return text;
}

/** 文件名：去掉目录与查询串 */
export function fileNameOf(value: unknown): string {
  const text = attachmentHref(value);
  const clean = text.split('?')[0] ?? text;
  return decodeURIComponent(clean.split('/').filter(Boolean).pop() ?? clean);
}

/** 后端风格类名 → Tailwind（构建期可静态收集） */
const CLASS_MAP: Record<string, string> = {
  'text-danger': 'text-destructive',
  'text-error': 'text-destructive',
  'text-success': 'text-emerald-600 dark:text-emerald-400',
  'text-warning': 'text-amber-600 dark:text-amber-400',
  'text-info': 'text-blue-600 dark:text-blue-400',
  'text-muted': 'text-muted-foreground',
  'text-primary': 'text-primary',
  'text-center': 'text-center',
  'text-right': 'text-right',
  'text-left': 'text-left',
  'font-bold': 'font-semibold',
  'font-weight-bold': 'font-semibold',
  'badge-danger': 'text-destructive',
  'badge-success': 'text-emerald-600 dark:text-emerald-400',
};

/** 把后端单元格样式类映射为 Tailwind 类，未知类忽略（避免 Tailwind 未编译） */
export function cellClassName(raw?: string): string {
  if (!raw) return '';
  return raw
    .split(/\s+/)
    .map((token) => CLASS_MAP[token.toLowerCase()] ?? '')
    .filter(Boolean)
    .join(' ');
}

/** 模板占位替换（{Field} → 行值） */
export function expandTemplate(template: string, row: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(getFieldValue(row, key) ?? ''));
}

/** 行底色：任一字段声明 `props.rowClassMap` 时按值匹配 */
export function rowClassNameOf(fields: FieldMapping[], row: Record<string, unknown>): string {
  for (const mapping of fields) {
    const props = mapping.props as Record<string, unknown> | undefined;
    const map = props?.rowClassMap as Record<string, string> | undefined;
    if (!map) continue;
    const value = String(getFieldValue(row, mapping.field.name) ?? '');
    const hit = map[value];
    if (hit) return cellClassName(hit);
  }
  return '';
}

/** 读取单元格值：`valueField` 优先（名称列优先显示昵称等） */
export function preferredValue(mapping: FieldMapping, row: Record<string, unknown>): unknown {
  const valueField = mapping.field.valueField;
  if (valueField) {
    const hit = getFieldValue(row, valueField);
    if (hit !== null && hit !== undefined && hit !== '') return hit;
  }
  return getFieldValue(row, mapping.field.name);
}

/**
 * 字段级链接地址：`{Field}` 占位替换为行值。
 *
 * 后端虚拟列（如租户 `Members`：`url=/Admin/TenantUser/Manage?tenantId={Id}`）
 * 就是靠这个字段把行内入口下发到前端的，列表必须按该地址渲染成链接，而不是只显示值。
 *
 * @param mapping 字段映射
 * @param row 行数据
 * @returns 可跳转地址；字段未声明 url 时返回 undefined
 */
export function fieldHref(mapping: FieldMapping, row: Record<string, unknown>): string | undefined {
  const url = mapping.field.url;
  if (!url || !linkTemplateHasValue(url, row)) return undefined;
  return expandTemplate(url, row);
}

/**
 * 链接 URL 模板中的 `{字段}` 是否都有行值。
 * 没有占位符视为有效；空 TraceId 等缺值模板不再拼出坏链接。
 */
export function linkTemplateHasValue(template: string | undefined, row: Record<string, unknown>): boolean {
  if (!template) return false;
  return Array.from(template.matchAll(/\{(\w+)\}/g), (match) => match[1] ?? '').every((key) => {
    const value = getFieldValue(row, key);
    return value !== undefined && value !== null && value !== '';
  });
}

/**
 * 字段级链接文字：优先 `text` 模板，其次字段显示名，最后显示主键值。
 *
 * 虚拟列本身没有行值时（如租户 `Members`），回退到显示名，保证「成员」仍是可点击文字。
 *
 * @param mapping 字段映射
 * @param row 行数据
 */
export function fieldLinkText(mapping: FieldMapping, row: Record<string, unknown>): string {
  const text = mapping.field.text;
  if (text) {
    const expanded = expandTemplate(text, row).trim();
    if (expanded) return expanded;
  }
  const value = preferredValue(mapping, row);
  if (value !== null && value !== undefined && value !== '') return String(value);
  return mapping.field.displayName ?? mapping.field.header ?? mapping.field.name;
}

/** 布尔值归一化（后端可能回传 0/1/"1"/"true"） */
export function toBool(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'True';
}

function BooleanCell({ value }: { value: unknown }) {
  const on = toBool(value);
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', on ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
      {on ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
    </span>
  );
}

function ImageCell({ value }: { value: unknown }) {
  const href = attachmentHref(value);
  if (!href) return <span className="text-muted-foreground">-</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex">
      <img
        src={href}
        alt=""
        loading="lazy"
        className="h-7 w-7 rounded border object-cover"
        onError={(event) => {
          event.currentTarget.style.visibility = 'hidden';
        }}
      />
    </a>
  );
}

function FileCell({ value }: { value: unknown }) {
  const href = attachmentHref(value);
  if (!href) return <span className="text-muted-foreground">-</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-48 items-center gap-1 text-primary hover:underline"
      title={fileNameOf(value)}
    >
      <FileText className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{fileNameOf(value)}</span>
      <Download className="h-3 w-3 shrink-0" />
    </a>
  );
}

function LinkCell({ control, value, row, label }: { control: ListControl; value: unknown; row: Record<string, unknown>; label?: string }) {
  if (!linkTemplateHasValue(control.url, row)) return <span className="text-muted-foreground">-</span>;
  const href = resolveUrl(control.url ?? '', row);
  // 虚拟列没有行值也没有 text 时回退列名，避免整列只剩「-」而失去可点击入口
  const text = control.linkText ? expandTemplate(control.linkText, row) : value === null || value === undefined || value === '' ? label : value;
  if (text === null || text === undefined || text === '') return <span className="text-muted-foreground">-</span>;
  return (
    <a
      href={href}
      target={control.target || '_self'}
      rel="noopener noreferrer"
      className="text-primary hover:underline"
      title={control.title ? expandTemplate(control.title, row) : undefined}
    >
      {String(text)}
    </a>
  );
}

/** 行内启用开关渲染参数（仅列表 `Enable` 布尔列） */
export interface CellRenderExtras {
  /** 实体接口路径 */
  type?: string;
  /** 主键字段名 */
  idField?: string;
  /** 当前行主键值 */
  recordKey?: unknown;
  /** 是否允许行内操作（编辑权限且非只读） */
  canToggle?: boolean;
  /** 切换成功 */
  onChanged?: (next: boolean) => void;
  /** 切换失败 */
  onToggleError?: (message: string) => void;
}

/** 行内开关单元格：失败时在行内提示，避免启用失败被误认为已生效 */
function EnableCell({
  mapping,
  value,
  extras,
}: {
  mapping: FieldMapping;
  value: unknown;
  extras: CellRenderExtras;
}) {
  const [error, setError] = useState('');
  return (
    <span className="inline-flex items-center gap-1.5">
      <EnableSwitch
        type={extras.type ?? ''}
        idField={extras.idField ?? 'id'}
        id={extras.recordKey}
        enabled={toBool(value)}
        disabled={!extras.canToggle}
        label={mapping.field.header ?? mapping.field.displayName ?? mapping.field.name}
        onChanged={extras.onChanged}
        onError={(message) => {
          setError(message || '');
          extras.onToggleError?.(message);
        }}
      />
      {error ? (
        <span className="text-xs text-destructive" role="alert">{error}</span>
      ) : null}
    </span>
  );
}

/** 按列控件渲染单元格；传入 `extras` 时 `Enable` 布尔列渲染为可点击开关 */
export default function CellValue({
  mapping,
  value,
  row,
  full = false,
  audit = false,
  extras,
}: {
  mapping: FieldMapping;
  value?: unknown;
  row: Record<string, unknown>;
  full?: boolean;
  /** 审计日志列表：成功/失败用品牌化徽章，详细内容按列宽单行省略 */
  audit?: boolean;
  extras?: CellRenderExtras;
}) {
  const t = useT();
  const control = resolveListControl(mapping);
  const raw = value === undefined ? preferredValue(mapping, row) : value;
  const cell = raw;
  const title = control.title ? expandTemplate(control.title, row) : undefined;
  const className = cellClassName(control.className);
  // 行内开关只认字段名 Enable，其它布尔列保持只读图标，避免误改状态位
  const enableField = !!extras && isBooleanField(mapping.field) && mapping.field.name.toLowerCase() === 'enable';
  // 字段级链接（虚拟列如租户「成员」）：值可能为空，仍按 url 渲染可点击入口
  const href = fieldHref(mapping, row);
  if (href) {
    return (
      <a
        href={href}
        target={mapping.field.target || '_self'}
        rel="noopener noreferrer"
        className={cn('text-primary hover:underline', className)}
        data-testid="field-link"
      >
        {fieldLinkText(mapping, row)}
      </a>
    );
  }

  switch (control.type) {
    case 'key':
      return <span className={cn('font-mono text-xs text-muted-foreground', className)}>{String(cell ?? '')}</span>;
    case 'bool':
      if (enableField && extras) return <EnableCell mapping={mapping} value={cell} extras={extras} />;
      if (audit && mapping.field.name.toLowerCase() === 'success') {
        const ok = toBool(cell);
        return (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold shadow-sm',
              ok
                ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-emerald-100 text-emerald-700'
                : 'border-red-200 bg-gradient-to-br from-red-50 to-red-100 text-red-700',
            )}
            data-testid="audit-outcome-badge"
          >
            <span aria-hidden="true" className="text-[11px] leading-none">{ok ? '✓' : '✕'}</span>
            <span>{t(ok ? '成功' : '失败')}</span>
          </span>
        );
      }
      return <BooleanCell value={cell} />;
    case 'enum': {
      if (cell === null || cell === undefined || cell === '') return <span className="text-muted-foreground">-</span>;
      const label = formatListValue(control, mapping.field, cell);
      return <Badge variant="secondary" className={cn('font-normal', className)} title={title}>{label}</Badge>;
    }
    case 'tags': {
      if (cell === null || cell === undefined || cell === '') return <span className="text-muted-foreground">-</span>;
      const dict = control.dataSource ?? {};
      return (
        <span className="inline-flex flex-wrap gap-1">
          {String(cell)
            .split(',')
            .map((key) => key.trim())
            .filter(Boolean)
            .map((key) => (
              <Badge key={key} variant="outline" className={cn('font-normal', className)}>
                {dict[key] ?? key}
              </Badge>
            ))}
        </span>
      );
    }
    case 'link':
      return <LinkCell control={control} value={cell} row={row} label={mapping.field.displayName} />;
    case 'image':
      return <ImageCell value={cell} />;
    case 'file':
      return <FileCell value={cell} />;
    case 'color': {
      const text = String(cell ?? '');
      if (!text) return <span className="text-muted-foreground">-</span>;
      return (
        <span className={cn('inline-flex items-center gap-1.5', className)} title={text}>
          <span className="h-3.5 w-3.5 rounded border" style={{ background: text }} />
          <span className="font-mono text-xs">{text}</span>
        </span>
      );
    }
    case 'icon': {
      const text = String(cell ?? '');
      if (!text) return <span className="text-muted-foreground">-</span>;
      return (
        <span className={cn('inline-flex items-center gap-1 text-xs', className)} title={text}>
          <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-muted font-mono text-[9px]">i</span>
          {text}
        </span>
      );
    }
    case 'password':
      return <span className="font-mono text-xs text-muted-foreground">••••••</span>;
    case 'number':
    case 'percent':
    case 'money':
    case 'gmk':
    case 'timespan':
    case 'date':
    case 'datetime':
    case 'time': {
      const text = formatListValue(control, mapping.field, cell);
      if (!text) return <span className="text-muted-foreground">-</span>;
      return <span className={cn('tabular-nums', className)} title={title ?? String(cell)}>{text}</span>;
    }
    case 'html': {
      const html = sanitizeHtml(String(cell ?? ''));
      if (!html) return <span className="text-muted-foreground">-</span>;
      if (audit && mapping.field.name.toLowerCase() === 'remark') {
        const plain = String(cell ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        return (
          <span
            className={cn('line-clamp-1 block max-w-none overflow-hidden text-ellipsis text-sm', className)}
            title={plain}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
      return <span className={cn('line-clamp-2 block max-w-72 text-sm', className)} dangerouslySetInnerHTML={{ __html: html }} />;
    }
    case 'markdown': {
      const html = sanitizeHtml(renderMarkdown(String(cell ?? '')));
      if (!html) return <span className="text-muted-foreground">-</span>;
      return <span className={cn('ai-markdown line-clamp-2 block max-w-72', className)} dangerouslySetInnerHTML={{ __html: html }} />;
    }
    case 'json': {
      const text = typeof cell === 'string' ? cell : JSON.stringify(cell);
      if (!text) return <span className="text-muted-foreground">-</span>;
      if (full) {
        return (
          <pre className={cn('max-h-80 overflow-auto rounded bg-muted p-2 font-mono text-[11px] whitespace-pre-wrap break-all', className)}>
            {formatJsonText(text)}
          </pre>
        );
      }
      return (
        <code className={cn('block max-w-64 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]', className)} title={formatJsonText(text)}>
          {jsonPreview(text, 60)}
        </code>
      );
    }
    default: {
      const raw = formatListValue(control, mapping.field, cell);
      if (raw === '') return <span className="text-muted-foreground">-</span>;
      const max = control.maxWidth && control.maxWidth > 0 ? control.maxWidth : undefined;
      const text = max && raw.length > max ? `${raw.slice(0, max)}…` : raw;
      const isImage = isImageUrl(String(cell ?? ''));
      return (
        <span className={cn('block max-w-[28rem] truncate', className)} title={title ?? raw}>
          {isImage ? <ImageCell value={cell} /> : text}
        </span>
      );
    }
  }
}
