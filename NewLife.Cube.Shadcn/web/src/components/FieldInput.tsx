/**
 * 字段渲染组件（Shadcn 皮肤）
 *
 * 控件类型一律由共享规则引擎 `resolveWidget` 决定，本组件只把抽象 widget 映射到 shadcn/ui 控件：
 * 与 Vue/Svelte/Angular 皮肤共用同一套 ItemType 口径（密码/颜色/时长/地区/映射下拉/多选/日期…）。
 *
 * D-03 完整 ItemType：LOV、地区级联、时长、文件/图片（上传+预览+下载）、富文本/Markdown/Json 编辑器、
 * 颜色/图标选择、Map 字段、大文本全宽；字段说明与必填标记统一在这里渲染。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Code2, Eye, Minimize2, Pencil } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AreaOption, FieldMapping, TimeSpanParts, TimeSpanUnit } from '@newlifex/cube';
import { asRecord, createAreaCascade, joinTimeSpan, splitTimeSpan, timeSpanUnitOfDescription } from '@newlifex/cube';
import AttachmentField from '@/components/upload/AttachmentField';
import LovSelect from '@/components/items/LovSelect';
import MultiSelect from '@/components/items/MultiSelect';
import RichTextEditor from '@/components/items/RichTextEditor';
import CronEditor from '@/components/items/CronEditor';
import TreeSelect, { type TreeSelectContext } from '@/components/items/TreeSelect';
import { renderMarkdown } from '@/lib/markdown';
import { itemTypeOf } from '@/lib/fieldControls';
import { sanitizeHtml } from '@/lib/sanitize';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';
import api from '@/api';

interface FieldInputProps {
  mapping: FieldMapping;
  value: any;
  onChange: (value: any) => void;
  /** 实体路径（附件上传用），如 `/Admin/User` */
  type?: string;
  /** 主记录主键（上传用，0 表示新增） */
  recordId?: number;
  disabled?: boolean;
  /** 紧凑模式：不渲染字段名与说明（搜索区复用） */
  compact?: boolean;
  /** 字段级错误提示 */
  error?: string;
  /** 树选择上下文（父级字段用） */
  tree?: TreeSelectContext;
}

/** 多选值归一：数组 / 逗号串 / JSON 串 */
function toMultiArray(v: any): string[] {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.map(String);
  const text = String(v).trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    /* 非 JSON，按逗号串处理 */
  }
  return text.split(',').filter(Boolean);
}

/** 大文本类控件（表单里占整行） */
export function isWideWidget(mapping: FieldMapping): boolean {
  const itemType = String(mapping.field.itemType ?? '').toLowerCase();
  return (
    mapping.widget === 'textarea' ||
    mapping.widget === 'html' ||
    mapping.widget === 'markdown' ||
    mapping.widget === 'json' ||
    mapping.widget === 'code' ||
    mapping.widget === 'area' ||
    itemType === 'textarea' ||
    itemType === 'richtext' ||
    itemType === 'html'
  );
}

export default function FieldInput({ mapping, value, onChange, type, recordId, disabled, compact, error, tree }: FieldInputProps): ReactNode {
  const t = useT();
  const { widget, field, props: wprops } = mapping;
  const raw = asRecord(field);
  const labelText = field.displayName ?? field.name;
  const required = field.required === true;
  const readOnly = disabled || field.readOnly === true;
  const description = field.description;
  const label = compact ? null : (
    <Label className={cn('flex items-center gap-1', error && 'text-destructive')} title={description}>
      {labelText}
      {required ? <span className="text-destructive">*</span> : null}
    </Label>
  );
  const hint = compact ? null : description ? <p className="text-[11px] leading-4 text-muted-foreground">{description}</p> : null;
  const errorText = error ? <p className="text-[11px] text-destructive">{error}</p> : null;

  const dataSource = (wprops?.dataSource ?? field.dataSource) as Record<string, string> | undefined;
  const optionList = dataSource ? Object.entries(dataSource) : [];
  const multiple = widget === 'lovMulti' || !!wprops?.multiple || field.multiple === true;

  // ── 时长 ──
  const spanUnit = (wprops?.unit as TimeSpanUnit) ?? timeSpanUnitOfDescription(field.description);
  const [spanParts, setSpanParts] = useState<TimeSpanParts>(() => splitTimeSpan(value, spanUnit));
  const spanRef = useRef(value);
  useEffect(() => {
    if (spanRef.current === value) return;
    spanRef.current = value;
    setSpanParts(splitTimeSpan(value, spanUnit));
  }, [value, spanUnit]);

  const onSpanChange = (key: keyof TimeSpanParts, v: string) => {
    const next = { ...spanParts, [key]: Number(v || 0) };
    setSpanParts(next);
    const joined = joinTimeSpan(next, spanUnit);
    spanRef.current = joined;
    onChange(joined);
  };

  // ── 地区级联 ──
  const areaLevel = Number(wprops?.areaLevel ?? raw.areaLevel ?? 3) || 3;
  const [areaOptions, setAreaOptions] = useState<AreaOption[][]>([]);
  const [areaPath, setAreaPath] = useState<number[]>([]);
  const cascadeRef = useRef<ReturnType<typeof createAreaCascade> | null>(null);

  useEffect(() => {
    if (widget !== 'area') return;
    cascadeRef.current ??= createAreaCascade(api.area, areaLevel);
    let cancelled = false;
    void cascadeRef.current.init(Number(value ?? 0) || 0).then((state) => {
      if (cancelled) return;
      setAreaOptions(state.options);
      setAreaPath(state.path);
    });
    return () => {
      cancelled = true;
    };
    // 仅初次挂载/切换字段时初始化，后续由 onAreaChange 维护
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget, areaLevel, field.name]);

  const onAreaChange = async (level: number, v: string) => {
    if (!cascadeRef.current) return;
    const state = await cascadeRef.current.selectLevel(level, v === '' ? null : Number(v));
    setAreaOptions(state.options);
    setAreaPath(state.path);
    onChange(state.value ?? '');
  };

  // ── Markdown 双栏预览 ──
  const [preview, setPreview] = useState<'edit' | 'preview'>('edit');

  // ── Json 格式化 ──
  const formatJson = () => {
    try {
      onChange(JSON.stringify(JSON.parse(String(value ?? '{}')), null, 2));
    } catch {
      /* 非法 Json 时保持原样，由表单校验拦截 */
    }
  };

  const compactJson = () => {
    try {
      onChange(JSON.stringify(JSON.parse(String(value ?? '{}'))));
    } catch {
      /* 非法 Json 时保持原样，由表单校验拦截 */
    }
  };

  const wrap = (children: ReactNode) => (
    <div className="space-y-1">
      {label}
      {children}
      {errorText}
      {hint}
    </div>
  );

  /** 紧凑模式：仅控件，不包标签 */
  const compactWrap = (children: ReactNode) => (
    <div className="space-y-1">
      {children}
      {errorText}
    </div>
  );

  const Wrapper = compact ? compactWrap : wrap;

  // Cron 表达式字段（itemType=cron）：六段编辑器替代纯文本框
  if (itemTypeOf(field) === 'cron') {
    return Wrapper(<>
        <CronEditor value={String(value ?? '')} onChange={onChange} disabled={readOnly} />
      </>);
  }

  if (widget === 'area') {
    return Wrapper(<>
        <div className="flex flex-col gap-1">
          {areaOptions.map((levelOptions, level) => (
            <select
              key={level}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
              value={String(areaPath[level] ?? '')}
              disabled={readOnly}
              onChange={(e) => void onAreaChange(level, e.target.value)}
            >
              <option value="">{level === 0 ? t('请选择省份') : t('请选择下级')}</option>
              {levelOptions.map((opt) => (
                <option key={opt.id} value={String(opt.id)}>{opt.name}</option>
              ))}
            </select>
          ))}
        </div>
      </>);
  }

  if (widget === 'timeSpan') {
    return Wrapper(<>
        <div className="flex items-center gap-2">
          {([
            { key: 'hours' as const, hint: t('时'), max: undefined, step: 1, p: spanParts.hours },
            { key: 'minutes' as const, hint: t('分'), max: 59, step: 1, p: spanParts.minutes },
            { key: 'seconds' as const, hint: t('秒'), max: 59, step: spanUnit === 'milliseconds' ? 0.001 : 1, p: spanParts.seconds },
          ]).map((part) => (
            <Input
              key={part.key}
              type="number"
              min={0}
              max={part.max}
              step={part.step}
              placeholder={part.hint}
              value={part.p}
              disabled={readOnly}
              onChange={(e) => onSpanChange(part.key, e.target.value)}
            />
          ))}
        </div>
      </>);
  }

  // 父级字段：树选择（搜索 + 排除自身分支 + 路径回填），无树数据时退回普通控件
  if (tree && String(field.name).toLowerCase() === tree.parentField.toLowerCase()) {
    return Wrapper(<>
        <TreeSelect
          rows={tree.rows}
          keyField={tree.keyField}
          labelField={tree.labelField}
          value={value}
          onChange={onChange}
          excludeKey={tree.excludeKey}
          disabled={readOnly}
          placeholder={compact ? t('全部') : undefined}
        />
      </>);
  }

  switch (widget) {
    case 'switch':
      return Wrapper(<>
          <div className="flex h-9 items-center gap-2">
            <Switch checked={!!value} onCheckedChange={(v) => onChange(v)} disabled={readOnly} id={field.name} />
            {compact ? <span className="text-sm">{labelText}</span> : <span className="text-xs text-muted-foreground">{value ? t('是') : t('否')}</span>}
          </div>
        </>);

    case 'select':
    case 'lov':
    case 'lovMulti':
    case 'mapSelect': {
      if (!optionList.length && (widget === 'lov' || widget === 'lovMulti' || raw.lovCode)) {
        return Wrapper(<>
            <LovSelect
              code={raw.lovCode as string | undefined}
              multiple={multiple}
              value={value}
              onChange={onChange}
              disabled={readOnly}
              placeholder={compact ? t('全部') : undefined}
              allowEmpty={compact}
              tablePicker={!compact}
            />
          </>);
      }
      if (multiple) {
        return Wrapper(<>
            <MultiSelect
              options={optionList.map(([v, l]) => ({ value: v, label: l }))}
              value={toMultiArray(value)}
              onChange={(next) => onChange(next.join(','))}
              placeholder={t('请选择')}
              disabled={readOnly}
            />
          </>);
      }
      return Wrapper(<>
          <Select value={value === null || value === undefined || value === '' ? undefined : String(value)} onValueChange={onChange} disabled={readOnly}>
            <SelectTrigger><SelectValue placeholder={t('请选择')} /></SelectTrigger>
            <SelectContent>
              {optionList.length ? null : <SelectItem value="__empty__" disabled>{t('暂无数据')}</SelectItem>}
              {optionList.map(([k, v]) => (
                <SelectItem key={k} value={k}>{v}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>);
    }

    case 'number':
    case 'mapInput':
      return Wrapper(<>
          <Input
            type="number"
            step={typeof wprops?.precision === 'number' ? 10 ** -Number(wprops.precision) : 'any'}
            value={value ?? ''}
            // 数值字段提交 Number；空值保持 undefined，避免 JSON 里出现空串导致后端模型绑定失败
            onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
            disabled={readOnly}
            required={required}
          />
        </>);

    case 'datetime':
      return Wrapper(<>
          <Input type="datetime-local" value={toLocalInput(value, 'datetime')} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'date':
      return Wrapper(<>
          <Input type="date" value={toLocalInput(value, 'date')} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'time':
      return Wrapper(<>
          <Input type="time" value={toLocalInput(value, 'time')} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'textarea':
      return Wrapper(<>
          <Textarea rows={4} value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} required={required} />
        </>);

    case 'password':
      return Wrapper(<>
          <Input type="password" autoComplete="new-password" value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'email':
      return Wrapper(<>
          <Input type="email" value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'phone':
      return Wrapper(<>
          <Input type="tel" value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'url':
    case 'link':
      return Wrapper(<>
          <Input type="url" value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'color':
      return Wrapper(<>
          <div className="flex items-center gap-2">
            <input
              type="color"
              className="h-9 w-10 shrink-0 cursor-pointer rounded border border-input bg-transparent"
              value={/^#[0-9a-f]{6}$/i.test(String(value ?? '')) ? String(value) : '#000000'}
              disabled={readOnly}
              onChange={(e) => onChange(e.target.value)}
              aria-label={labelText}
            />
            <Input value={value ?? ''} placeholder={t('颜色值，如 #0f172a')} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
          </div>
        </>);

    case 'icon':
      return Wrapper(<>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border bg-muted font-mono text-[10px] text-muted-foreground">
              ico
            </span>
            <Input value={value ?? ''} placeholder={t('图标名，如 fa-user')} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
          </div>
        </>);

    case 'image':
    case 'file':
      return Wrapper(<>
          <AttachmentField mapping={mapping} value={value} onChange={onChange} type={type} recordId={recordId} disabled={readOnly} />
        </>);

    case 'markdown':
      return Wrapper(<>
          <div className="rounded-md border">
            <div className="flex items-center justify-end gap-1 border-b px-2 py-1">
              <Button variant={preview === 'edit' ? 'secondary' : 'ghost'} size="sm" className="h-6 px-2 text-xs" onClick={() => setPreview('edit')}>
                <Pencil className="mr-1 h-3 w-3" />{t('编辑')}
              </Button>
              <Button variant={preview === 'preview' ? 'secondary' : 'ghost'} size="sm" className="h-6 px-2 text-xs" onClick={() => setPreview('preview')}>
                <Eye className="mr-1 h-3 w-3" />{t('预览')}
              </Button>
            </div>
            {preview === 'edit' ? (
              <Textarea
                rows={8}
                className="rounded-none border-0 font-mono text-xs shadow-none focus-visible:ring-0"
                value={value ?? ''}
                onChange={(e) => onChange(e.target.value)}
                disabled={readOnly}
              />
            ) : (
              <div
                className="ai-markdown min-h-40 p-3"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(renderMarkdown(String(value ?? ''))) }}
              />
            )}
          </div>
        </>);

    case 'json':
      return Wrapper(<>
          <div className="rounded-md border">
            <div className="flex items-center justify-end gap-1 border-b px-2 py-1">
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={formatJson} disabled={readOnly}>
                <Code2 className="mr-1 h-3 w-3" />{t('格式化')}
              </Button>
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={compactJson} disabled={readOnly}>
                <Minimize2 className="mr-1 h-3 w-3" />{t('压缩')}
              </Button>
            </div>
            <Textarea
              rows={8}
              className="rounded-none border-0 font-mono text-xs shadow-none focus-visible:ring-0"
              value={value ?? ''}
              onChange={(e) => onChange(e.target.value)}
              disabled={readOnly}
            />
          </div>
        </>);

    case 'html':
      return Wrapper(<>
          <RichTextEditor value={String(value ?? '')} onChange={onChange} disabled={readOnly} />
        </>);

    case 'code':
      return Wrapper(<>
          <Textarea rows={8} className="font-mono text-xs" value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />
        </>);

    case 'readonly':
      return Wrapper(<>
          <p className="flex h-9 items-center text-sm text-muted-foreground">{value === null || value === undefined || value === '' ? '-' : String(value)}</p>
        </>);

    default:
      return Wrapper(<>
          <Input value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={readOnly} required={required} />
        </>);
  }
}

/** 日期时间值 → input[type=date/datetime-local/time] 可识别的字符串 */
export function toLocalInput(value: unknown, kind: 'date' | 'datetime' | 'time'): string {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).replace(' ', 'T');
  if (kind === 'date') return text.slice(0, 10);
  if (kind === 'time') return text.slice(11, 19);
  // datetime-local 需要 yyyy-MM-ddTHH:mm
  return text.length >= 16 ? text.slice(0, 16) : text;
}
