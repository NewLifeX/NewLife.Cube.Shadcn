/**
 * 关联字段远程模糊选择（SPA-20r / C-02r 搜索项）
 *
 * 外键搜索项在关联表较大时不预加载全量选项：输入关键字后远程检索前 20 条，
 * 选中即提交关联键（数字实体提交数字），显示文本取 `mapProvider.display`。
 * 外部回填（如 URL tenantId）但选项尚未加载时显示 `#id` 占位，避免空白误导。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { MapProvider } from '@/lib/fieldControls';
import { searchMapOptions, type MapOption } from '@/lib/mapSearch';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

/** 输入防抖时长 */
const DEBOUNCE_MS = 300;

export interface MapSearchSelectProps {
  /** 关联表信息（后端 mapProvider） */
  provider: MapProvider;
  /** 当前关联键 */
  value?: unknown;
  onChange: (value: number | string | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** 关联字段远程模糊选择 */
export default function MapSearchSelect({ provider, value, onChange, placeholder, disabled, className }: MapSearchSelectProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [options, setOptions] = useState<MapOption[]>([]);
  const [loading, setLoading] = useState(false);
  /** 请求失败（网络/权限）与「有关键字但零结果」区分提示，避免静默空列表 */
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const hasValue = value !== undefined && value !== null && value !== '';
  const selected = options.find((item) => String(item.value) === String(value));
  const label = selected?.label ?? (hasValue ? `#${String(value)}` : '');

  const load = useCallback(
    async (text: string) => {
      const current = ++seq.current;
      setLoading(true);
      try {
        const list = await searchMapOptions(provider, text);
        if (current !== seq.current) return;
        setFailed(false);
        setOptions((prev) => {
          // 新结果可能不含当前选中项，保留原选项避免回显退化成编号
          const kept = prev.find((item) => String(item.value) === String(value));
          if (kept && !list.some((item) => String(item.value) === String(kept.value))) list.unshift(kept);
          return list;
        });
      } catch {
        if (current === seq.current) {
          setOptions([]);
          setFailed(true);
        }
      } finally {
        if (current === seq.current) setLoading(false);
      }
    },
    [provider, value],
  );

  // 每次打开都刷新首屏建议，避免外部预填的 #id 占位挡住远程列表
  useEffect(() => {
    if (open) void load(keyword.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 输入防抖，避免每个字符都打后端
  const onKeyword = (text: string) => {
    setKeyword(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(text.trim()), DEBOUNCE_MS);
  };

  useEffect(
    () => () => {
      seq.current++;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const clear = () => onChange(undefined);

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          data-testid="map-search-trigger"
        >
          <span className={cn('truncate', !hasValue && 'text-muted-foreground')}>{label || placeholder || t('搜索关联数据')}</span>
          <span className="flex items-center gap-1">
            {hasValue ? (
              <X
                className="h-3.5 w-3.5 shrink-0 opacity-50 hover:opacity-100"
                onClick={(event) => {
                  event.stopPropagation();
                  clear();
                }}
              />
            ) : null}
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            autoFocus
            className="h-8 pl-7 text-xs"
            value={keyword}
            placeholder={t('输入关键字搜索')}
            onChange={(event) => onKeyword(event.target.value)}
            data-testid="map-search-input"
          />
        </div>
        <div className="max-h-64 overflow-y-auto" data-testid="map-search-panel">
          {loading ? (
            <p className="flex items-center justify-center gap-1 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('加载中')}
            </p>
          ) : options.length ? (
            options.map((option) => (
              <button
                key={String(option.value)}
                type="button"
                className={cn(
                  'flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent',
                  String(option.value) === String(value) && 'bg-accent',
                )}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                <span className="truncate">{option.label}</span>
              </button>
            ))
          ) : failed ? (
            <p className="py-4 text-center text-xs text-destructive" data-testid="map-search-failed">
              {t('关联数据加载失败，请稍后重试')}
            </p>
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground" data-testid="map-search-empty">
              {keyword.trim() ? t('未找到匹配项，请更换关键字') : t('暂无数据')}
            </p>
          )}
        </div>
        <div className="mt-2 flex items-center justify-end border-t pt-2">
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              clear();
              setOpen(false);
            }}
          >
            {t('清空')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
