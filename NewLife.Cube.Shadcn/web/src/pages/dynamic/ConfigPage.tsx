/**
 * 单对象配置页（D-06）
 *
 * ConfigController 的 `/meta` 只下发 `form`（无 `list`），前端据此分流到本页：
 * `GET {type}` 读取对象、`PUT {type}` 保存（走项目请求层的 `/api` 前缀）。
 * 保存反馈、字段级错误、恢复默认与字段分组复用表单能力。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw, Save } from 'lucide-react';
import type { FieldError, FieldMapping } from '@newlifex/cube';
import { ApiError, asRecord, resolveModelKey, resolveWidgets, validateRequiredFields, type PageMeta } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import FieldInput, { isWideWidget } from '@/components/FieldInput';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import { ErrorState, LoadingPage, UnsupportedPage } from '@/pages/status/StatusPages';
import { sanitizeRichFields } from '@/lib/richText';
import { validateJsonFields } from '@/lib/fieldControls';
import { cn } from '@/lib/utils';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

interface ConfigPageProps {
  /** 实体路径，如 `/Admin/Cube` */
  type: string;
  /** 页面标题（缺省用 meta.entity.displayName） */
  title?: string;
  /** 保存成功后回调（设置中心用） */
  onSaved?: () => void;
}

/** 字段名 */
function nameOf(mapping: FieldMapping): string {
  return String(asRecord(mapping.field).name ?? '');
}

/** 字段分类 */
function categoryOf(mapping: FieldMapping): string {
  const value = asRecord(mapping.field).category;
  return value ? String(value) : '';
}

/** 单对象配置表单 */
export default function ConfigPage({ type, title, onSaved }: ConfigPageProps) {
  const t = useT();
  const [fields, setFields] = useState<FieldMapping[]>([]);
  const [model, setModel] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([]);
  const [resetOpen, setResetOpen] = useState(false);
  const [entityName, setEntityName] = useState('');
  const initial = useRef('');

  const snapshot = (value: Record<string, unknown>) => {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const meta = await api.page.getPage(type, { refresh: true });
      const data = (meta.data ?? {}) as PageMeta;
      const form = data.editForm ?? data.addForm ?? [];
      setFields(resolveWidgets(form));
      setEntityName(data.entity?.displayName ?? data.entity?.name ?? '');
      const detail = await api.client.get<Record<string, unknown>>(type);
      const raw = detail.data as Record<string, unknown> | undefined;
      setModel((raw ?? {}) as Record<string, unknown>);
      initial.current = snapshot((raw ?? {}) as Record<string, unknown>);
      if (!form.length) setError('__no_meta__');
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  }, [type, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {    const map = new Map<string, FieldMapping[]>();
    for (const field of fields) {
      const key = categoryOf(field) || '';
      const list = map.get(key) ?? [];
      list.push(field);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [fields]);

  const dirty = !!initial.current && snapshot(model) !== initial.current;
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const save = async () => {
    const cleaned = sanitizeRichFields(fields, model);
    if (cleaned !== model) setModel(cleaned);
    const invalid = [
      ...validateRequiredFields(fields, cleaned, (name) =>
        resolveModelKey(fields.find((f) => nameOf(f) === name)?.field ?? { name }, cleaned),
      ),
      ...validateJsonFields(fields, cleaned, t('JSON 格式不正确')),
    ];
    if (invalid.length) {
      setFieldErrors(
        invalid.map((item) => {
          const hit = fields.find(
            (field) =>
              nameOf(field).toLowerCase() === item.name.toLowerCase() ||
              resolveModelKey(field.field, cleaned).toLowerCase() === item.name.toLowerCase(),
          );
          return { field: hit ? nameOf(hit) : item.name, message: item.message };
        }),
      );
      toast.error(invalid.map((item) => item.message).join('；'));
      return;
    }
    setFieldErrors([]);
    setSaving(true);
    try {
      await api.client.put(type, cleaned);
      toast.success(t('保存成功'));
      onSaved?.();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors?.length) setFieldErrors(err.fieldErrors);
      toast.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingPage label={t('正在读取配置…')} />;
  if (error === '__no_meta__') {
    return (
      <UnsupportedPage
        reason="noMeta"
        path={type}
        onRetry={() => void load()}
      />
    );
  }
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-3" data-testid="config-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{title || entityName || type}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('修改后点击保存生效')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => void load()} title={t('刷新')} disabled={saving}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setResetOpen(true)} disabled={saving || loading}>
            {t('恢复默认')}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={saving} data-testid="config-save">
            {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
            {saving ? t('保存中...') : t('保存')}
          </Button>
        </div>
      </div>

      <div className="space-y-5 rounded-lg border bg-card p-4">
        {groups.map(([category, group]) => (
          <section key={category || 'default'} className="space-y-3">
            {category ? <h2 className="border-b pb-1 text-sm font-semibold">{category}</h2> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {group.map((field) => {
                const name = nameOf(field);
                const key = resolveModelKey(field.field, model);
                const error = fieldErrors.find((item) => item.field.toLowerCase() === name.toLowerCase())?.message;
                return (
                  <div key={name} className={cn(isWideWidget(field) && 'sm:col-span-2')}>
                    <FieldInput
                      mapping={field}
                      value={model[key]}
                      onChange={(value) => setModel((prev) => ({ ...prev, [key]: value }))}
                      type={type}
                      error={error}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {!fields.length ? (
          <div className="space-y-2 py-6 text-center text-sm text-muted-foreground">
            <Label>{t('该配置没有可编辑字段')}</Label>
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={resetOpen}
        title={t('恢复默认配置？')}
        description={t('将放弃当前未保存的修改，并重新读取服务端配置。')}
        confirmText={t('重新读取')}
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          setResetOpen(false);
          void load();
        }}
      />
    </div>
  );
}
