/**
 * 表单/详情面板（D-01、D-04）
 *
 * - 按 `category` 分组，1/2 列响应式栅格；大文本、地区、富文本、Json、Markdown 占整行
 * - 必填校验（共享包 `validateRequiredFields`）+ 服务端 `fieldErrors` 定位
 * - 只读字段、字段说明、字段级错误、保存反馈、未保存离开确认
 * - 详情模式复用列单元格渲染（图片/附件/枚举/富文本都能正确显示）
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { FieldError, FieldMapping } from '@newlifex/cube';
import { asRecord, resolveModelKey, validateRequiredFields } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import FieldInput, { isWideWidget } from '@/components/FieldInput';
import CellValue from '@/components/items/CellValue';
import type { TreeSelectContext } from '@/components/items/TreeSelect';
import { sanitizeRichFields } from '@/lib/richText';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

/** 表单模式 */
export type FormMode = 'add' | 'edit' | 'detail';

interface FormPanelProps {
  open: boolean;
  mode: FormMode;
  title: string;
  description?: string;
  fields: FieldMapping[];
  model: Record<string, unknown>;
  onChange: (model: Record<string, unknown>) => void;
  onSubmit?: (model: Record<string, unknown>) => void;
  /** 保存并继续（仅新增） */
  onSubmitContinue?: (model: Record<string, unknown>) => void;
  onClose: () => void;
  submitting?: boolean;
  /** 服务端字段级错误 */
  fieldErrors?: FieldError[];
  /** 整体错误（如网络失败） */
  generalError?: string;
  /** 实体路径（附件上传） */
  type?: string;
  recordId?: number;
  /** 父级树选择上下文 */
  tree?: TreeSelectContext;
}

/** 字段名（兼容大小写） */
function nameOf(mapping: FieldMapping): string {
  return String(asRecord(mapping.field).name ?? '');
}

/** 字段描述 */
function descriptionOf(mapping: FieldMapping): string | undefined {
  const value = asRecord(mapping.field).description;
  return value ? String(value) : undefined;
}

/** 字段分类 */
function categoryOf(mapping: FieldMapping): string {
  const value = asRecord(mapping.field).category;
  return value ? String(value) : '';
}

/** 表单模型快照（判断是否有未保存修改） */
function snapshot(model: Record<string, unknown>): string {
  try {
    return JSON.stringify(model);
  } catch {
    return String(model);
  }
}

export default function FormPanel({
  open,
  mode,
  title,
  description,
  fields,
  model,
  onChange,
  onSubmit,
  onSubmitContinue,
  onClose,
  submitting,
  fieldErrors,
  generalError,
  type,
  recordId,
  tree,
}: FormPanelProps) {
  const t = useT();
  const initial = useRef(snapshot(model));
  const [dirtyConfirm, setDirtyConfirm] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      initial.current = snapshot(model);
      setLocalErrors({});
    }
    // 仅在打开时重置快照；表单内部修改不应刷新基准
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const errors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of fieldErrors ?? []) {
      const hit = fields.find((field) => nameOf(field).toLowerCase() === item.field.toLowerCase());
      map[(hit ? nameOf(hit) : item.field).toLowerCase()] = item.message;
    }
    return { ...map, ...localErrors };
  }, [fieldErrors, fields, localErrors]);

  const groups = useMemo(() => {
    const map = new Map<string, FieldMapping[]>();
    for (const field of fields) {
      const key = categoryOf(field) || '';
      const list = map.get(key) ?? [];
      list.push(field);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [fields]);

  const isDetail = mode === 'detail';
  const dirty = snapshot(model) !== initial.current;

  // 刷新/关闭标签页时提醒未保存
  useEffect(() => {
    if (!open || isDetail || !dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [open, isDetail, dirty]);

  const requestClose = () => {
    if (!isDetail && dirty) {
      setDirtyConfirm(true);
      return;
    }
    onClose();
  };

  const submit = () => {
    const cleaned = sanitizeRichFields(fields, model);
    if (cleaned !== model) onChange(cleaned);
    const invalid = validateRequiredFields(fields, cleaned, (name) =>
      resolveModelKey(fields.find((f) => nameOf(f) === name)?.field ?? { name }, cleaned),
    );
    if (invalid.length) {
      const map: Record<string, string> = {};
      for (const item of invalid) {
        const hit = fields.find(
          (field) =>
            nameOf(field).toLowerCase() === item.name.toLowerCase() ||
            resolveModelKey(field.field, cleaned).toLowerCase() === item.name.toLowerCase(),
        );
        map[(hit ? nameOf(hit) : item.name).toLowerCase()] = item.message;
      }
      setLocalErrors(map);
      return;
    }
    setLocalErrors({});
    onSubmit?.(cleaned);
  };

  const errorList = fieldErrors ?? [];

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
        <DialogContent
          className={cn(
            'max-h-[88vh]',
            isDetail ? 'max-w-3xl overflow-y-auto' : 'form-dialog-wide form-dialog-shell',
          )}
          data-testid="form-dialog"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description ?? (isDetail ? t('查看记录详细信息') : t('带 * 的字段为必填项'))}</DialogDescription>
          </DialogHeader>

          {generalError ? (
            <div role="alert" data-testid="form-error" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {generalError}
            </div>
          ) : null}
          {errorList.length ? (
            <ul className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-2 text-xs text-destructive">
              {errorList.map((item, index) => (
                <li key={`${item.field}-${index}`}>• {item.message}</li>
              ))}
            </ul>
          ) : null}

          <div className={cn('space-y-4', !isDetail && 'form-dialog-body')}>
            {groups.map(([category, group]) => (
              <section key={category || 'default'} className="space-y-3">
                {category ? (
                  <h3 className="border-b border-border pb-1 text-sm font-semibold text-foreground">{category}</h3>
                ) : null}
                <div className="form-dialog-grid">
                  {group.map((field) => {
                    const name = nameOf(field);
                    const key = resolveModelKey(field.field, model);
                    const error = errors[name.toLowerCase()];
                    if (isDetail) {
                      return (
                        <div
                          key={name}
                          className={cn('space-y-1', isWideWidget(field) && 'form-dialog-wide-field')}
                        >
                          <p className="text-xs text-muted-foreground" title={descriptionOf(field)}>{field.field.displayName ?? name}</p>
                          <div className="min-h-6 text-sm">
                            <CellValue mapping={field} value={model[key]} row={model} />
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={name}
                        className={cn(isWideWidget(field) && 'form-dialog-wide-field')}
                        data-field={name}
                      >
                        <FieldInput
                          mapping={field}
                          value={model[key]}
                          onChange={(value) => onChange({ ...model, [key]: value })}
                          type={type}
                          recordId={recordId}
                          error={error}
                          tree={tree}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {!fields.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t('暂无数据')}</p> : null}
          </div>

          <DialogFooter className={cn('gap-2', !isDetail && 'form-dialog-footer')}>
            {!isDetail ? (
              <span className="form-required-hint text-xs text-muted-foreground">{t('* 为必填')}</span>
            ) : null}
            <Button variant="outline" onClick={requestClose}>{isDetail ? t('关闭') : t('取消')}</Button>
            {!isDetail ? (
              <>
                {mode === 'add' && onSubmitContinue ? (
                  <Button
                    variant="secondary"
                    disabled={submitting}
                    onClick={() => {
                      const cleaned = sanitizeRichFields(fields, model);
                      if (cleaned !== model) onChange(cleaned);
                      initial.current = snapshot(cleaned);
                      onSubmitContinue(cleaned);
                    }}
                  >
                    {t('保存并继续')}
                  </Button>
                ) : null}
                <Button disabled={submitting} data-testid="form-submit" onClick={submit}>
                  {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                  {submitting ? t('提交中...') : t('保存')}
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={dirtyConfirm}
        title={t('放弃未保存的修改？')}
        description={t('表单中有未保存的内容，离开后将丢失。')}
        confirmText={t('放弃修改')}
        danger
        onCancel={() => setDirtyConfirm(false)}
        onConfirm={() => {
          setDirtyConfirm(false);
          onClose();
        }}
      />
    </>
  );
}
