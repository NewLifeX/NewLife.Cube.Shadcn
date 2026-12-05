/**
 * 远程用户模糊选择
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch?key=` 取前 20 条建议，提交用户编号。
 * 不预加载全量用户；外部回填（如 URL userId）但选项尚未加载时显示 `#id` 占位。
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { searchUsers, toUserOption, type UserOption } from '@/lib/userSearch';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

/** 防抖时长 */
const DEBOUNCE_MS = 300;

export interface UserSearchSelectProps {
  /** 当前用户编号（字符串会归一为数字） */
  value?: unknown;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** 远程用户模糊选择 */
export default function UserSearchSelect({ value, onChange, placeholder, disabled, className }: UserSearchSelectProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [options, setOptions] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const numberValue = Number(value);
  const selectedId = Number.isFinite(numberValue) && numberValue > 0 ? numberValue : undefined;
  const selected = options.find((item) => item.value === selectedId);
  // 外部预填但远程结果尚未返回时，用编号占位，避免显示为空
  const label = selected?.label ?? (selectedId ? `#${selectedId}` : '');

  const load = async (key: string) => {
    const current = ++seq.current;
    setLoading(true);
    try {
      const rows = await searchUsers(key);
      if (current !== seq.current) return;
      setOptions((prev) => {
        const list = rows.map(toUserOption);
        // 新结果可能不含当前选中用户，保留原选项避免回显变成编号
        const selectedOption = prev.find((item) => item.value === selectedId);
        if (selectedOption && !list.some((item) => item.value === selectedOption.value)) list.unshift(selectedOption);
        return list;
      });
    } catch {
      if (current === seq.current) setOptions([]);
    } finally {
      if (current === seq.current) setLoading(false);
    }
  };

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

  // 外部回填（如 URL userId）但当前选项没有该用户时，补一个编号占位
  useEffect(() => {
    if (!selectedId) return;
    setOptions((prev) => (prev.some((item) => item.value === selectedId) ? prev : [{ value: selectedId, label: `#${selectedId}` }, ...prev]));
  }, [selectedId]);

  /** 清空当前选择 */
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
          data-testid="user-search-trigger"
        >
          <span className={cn('truncate', !selectedId && 'text-muted-foreground')}>{label || placeholder || t('搜索用户')}</span>
          <span className="flex items-center gap-1">
            {selectedId ? (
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
            placeholder={t('搜索用户')}
            onChange={(event) => onKeyword(event.target.value)}
            data-testid="user-search-input"
          />
        </div>
        <div className="max-h-64 overflow-y-auto" data-testid="user-search-panel">
          {loading ? (
            <p className="flex items-center justify-center gap-1 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('加载中')}
            </p>
          ) : options.length ? (
            options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={cn(
                  'flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent',
                  option.value === selectedId && 'bg-accent',
                )}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                <span className="truncate">{option.label}</span>
              </button>
            ))
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground">{t('暂无数据')}</p>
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
