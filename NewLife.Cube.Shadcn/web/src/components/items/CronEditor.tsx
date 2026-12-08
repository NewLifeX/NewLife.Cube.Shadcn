/**
 * Cron 表达式编辑器（SPA-34r / D-03r）
 *
 * 后端把 Cron 字段标记为 `itemType=cron`，本组件替代纯文本框：
 * - 六段输入（秒 分 时 日 月 周），每段单独编辑；
 * - 常用模板一键套用；
 * - 当前表达式的人话预览；
 * - 星期支持 `MON` 等英文缩写，提交前统一归一为数字；
 * - 段数不足六段时给出明确提示，不静默按补 `*` 提交。
 */
import { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  CRON_PRESETS,
  CRON_RANGES,
  CRON_SEGMENTS,
  cronSegmentsOf,
  describeCron,
  normalizeCron,
  setCronSegment,
} from '@/lib/cron';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

export interface CronEditorProps {
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** Cron 表达式编辑器 */
export default function CronEditor({ value, onChange, disabled, placeholder }: CronEditorProps) {
  const t = useT();
  const text = String(value ?? '');
  const segments = useMemo(() => cronSegmentsOf(text), [text]);
  const summary = useMemo(() => describeCron(text, t), [text, t]);

  const commit = (next: string) => {
    if (disabled) return;
    onChange(normalizeCron(next.trim()));
  };

  return (
    <div className="cron-editor space-y-2" data-testid="cron-editor">
      <div className="flex flex-wrap gap-1">
        {CRON_PRESETS.map((preset) => {
          const active = normalizeCron(text) === preset.value;
          return (
            <Button
              key={preset.value}
              type="button"
              variant={active ? 'default' : 'outline'}
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => commit(preset.value)}
              data-testid={`cron-preset-${preset.value.replace(/\s+/g, '_')}`}
            >
              {t(preset.key)}
            </Button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {CRON_SEGMENTS.map((segment, index) => (
          <label key={segment} className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            <span>{t(`cron.seg.${segment}`)}</span>
            <Input
              className="h-8 font-mono text-xs"
              value={segments[index]}
              placeholder={CRON_RANGES[segment]}
              disabled={disabled}
              onChange={(event) => commit(setCronSegment(text, index, event.target.value))}
              aria-label={t(`cron.seg.${segment}`)}
              data-testid={`cron-seg-${segment}`}
            />
          </label>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span className="shrink-0 text-[11px] text-muted-foreground">{t('cron.expression')}</span>
        <Input
          className="h-8 font-mono text-xs"
          value={text}
          placeholder={placeholder || t('cron.placeholder')}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          data-testid="cron-raw"
        />
      </div>

      {summary ? (
        <p className="text-[11px] text-muted-foreground" data-testid="cron-summary">{summary}</p>
      ) : text.trim() ? (
        <p className={cn('text-[11px] text-amber-600 dark:text-amber-400')} data-testid="cron-incomplete">
          {t('cron.incomplete')}
        </p>
      ) : null}
    </div>
  );
}
