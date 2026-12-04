/**
 * 列设置弹窗
 *
 * `/meta.list` 全量字段作为可选项；支持显隐、排序与恢复默认。
 * 用户偏好由父组件负责落盘（localStorage，按用户 + 页面分桶）。
 */
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Settings2 } from 'lucide-react';
import type { FieldMapping } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fieldLabelOf, fieldNameOf, isPrimaryKeyField, type ColumnPrefs } from '@/lib/columnPrefs';
import { useT } from '@/stores/app';

interface ColumnSettingProps {
  fields: FieldMapping[];
  /** 当前生效的列序 */
  order: string[];
  /** 当前隐藏的列 */
  hidden: string[];
  /** 固定列 */
  fixed?: Record<string, 'left' | 'right'>;
  onSave: (prefs: ColumnPrefs) => void;
  onReset: () => void;
}

/** 列设置：勾选显隐 + 上下移动排序 + 固定列 */
export default function ColumnSetting({ fields, order, hidden, fixed, onSave, onReset }: ColumnSettingProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [localOrder, setLocalOrder] = useState<string[]>([]);
  const [localHidden, setLocalHidden] = useState<Set<string>>(new Set());
  const [localFixed, setLocalFixed] = useState<Record<string, 'left' | 'right'>>({});

  // 打开时按当前偏好初始化本地草稿
  useEffect(() => {
    if (!open) return;
    const names = fields.map((f) => fieldNameOf(f));
    const ordered = [...order.filter((name) => names.some((n) => n.toLowerCase() === name.toLowerCase()))];
    for (const name of names) {
      if (!ordered.some((n) => n.toLowerCase() === name.toLowerCase())) ordered.push(name);
    }
    setLocalOrder(ordered);
    setLocalHidden(new Set(hidden.map((h) => h.toLowerCase())));
    setLocalFixed({ ...(fixed ?? {}) });
  }, [open, fields, order, hidden, fixed]);

  const labelOf = (name: string) => {
    const field = fields.find((f) => fieldNameOf(f).toLowerCase() === name.toLowerCase());
    return field ? fieldLabelOf(field) : name;
  };

  const isKey = (name: string) => {
    const field = fields.find((f) => fieldNameOf(f).toLowerCase() === name.toLowerCase());
    return field ? isPrimaryKeyField(field) : false;
  };

  const toggle = (name: string, visible: boolean) => {
    setLocalHidden((prev) => {
      const next = new Set(prev);
      if (visible) next.delete(name.toLowerCase());
      else next.add(name.toLowerCase());
      return next;
    });
  };

  const move = (index: number, delta: number) => {
    setLocalOrder((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const current = next[index]!;
      next[index] = next[target]!;
      next[target] = current;
      return next;
    });
  };

  const save = () => {
    onSave({ order: localOrder, hidden: [...localHidden], fixed: localFixed });
    setOpen(false);
  };

  return (
    <>
      <Button variant="outline" size="sm" data-testid="column-setting-trigger" onClick={() => setOpen(true)}>
        <Settings2 className="mr-1 h-4 w-4" />
        {t('列设置')}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('列设置')}</DialogTitle>
            <DialogDescription>{t('勾选需要显示的列，使用箭头调整顺序')}</DialogDescription>
          </DialogHeader>

          <div className="max-h-80 space-y-1 overflow-y-auto rounded-md border p-2">
            {localOrder.map((name, index) => {
              const key = isKey(name);
              return (
                <div key={name} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent/60">
                  <Checkbox
                    checked={key || !localHidden.has(name.toLowerCase())}
                    disabled={key}
                    onCheckedChange={(value) => toggle(name, value === true)}
                    aria-label={labelOf(name)}
                  />
                  <span className="flex-1 truncate text-sm">{labelOf(name)}</span>
                  <span className="hidden text-xs text-muted-foreground sm:inline">{name}</span>
                  <select
                    className="h-6 rounded border border-input bg-background px-1 text-[11px]"
                    value={localFixed[name] ?? ''}
                    onChange={(event) => {
                      const value = event.target.value as '' | 'left' | 'right';
                      setLocalFixed((prev) => {
                        const next = { ...prev };
                        if (!value) delete next[name];
                        else next[name] = value;
                        return next;
                      });
                    }}
                    aria-label={`${labelOf(name)} ${t('固定列')}`}
                  >
                    <option value="">{t('不固定')}</option>
                    <option value="left">{t('左固定')}</option>
                    <option value="right">{t('右固定')}</option>
                  </select>
                  <Button variant="ghost" size="icon" className="h-6 w-6" disabled={index === 0} onClick={() => move(index, -1)} title={t('上移')}>
                    <ArrowUp className="h-3 w-3" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-6 w-6" disabled={index === localOrder.length - 1} onClick={() => move(index, 1)} title={t('下移')}>
                    <ArrowDown className="h-3 w-3" />
                  </Button>
                </div>
              );
            })}
          </div>

          <DialogFooter className="sm:justify-between">
            <Button
              variant="ghost"
              onClick={() => {
                onReset();
                setOpen(false);
              }}
            >
              <RotateCcw className="mr-1 h-4 w-4" />
              {t('恢复默认')}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>{t('取消')}</Button>
              <Button onClick={save}>{t('保存')}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
