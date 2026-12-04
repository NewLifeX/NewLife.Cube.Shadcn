/**
 * 多选下拉（复选框 + 已选计数）
 *
 * shadcn 没有多选原语，这里用 DropdownMenu 承载 Checkbox；
 * 值对外统一为字符串数组，调用方决定提交格式（逗号串/数组）。
 */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

export interface MultiOption {
  value: string;
  label: string;
}

interface MultiSelectProps {
  options: MultiOption[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** 多选下拉 */
export default function MultiSelect({ options, value, onChange, placeholder, disabled, className }: MultiSelectProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const selected = new Set(value);

  const toggle = (option: string) => {
    const next = new Set(selected);
    if (next.has(option)) next.delete(option);
    else next.add(option);
    onChange([...next]);
  };

  const label = value.length
    ? value
        .map((item) => options.find((option) => option.value === item)?.label ?? item)
        .join(', ')
    : placeholder ?? t('请选择');

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <span className={cn('truncate', !value.length && 'text-muted-foreground')}>{label}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-72 w-56 overflow-y-auto" align="start">
        {options.length ? (
          options.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onSelect={(event) => {
                event.preventDefault();
                toggle(option.value);
              }}
              className="gap-2"
            >
              <Checkbox checked={selected.has(option.value)} aria-label={option.label} className="pointer-events-none" />
              <span className="truncate">{option.label}</span>
            </DropdownMenuItem>
          ))
        ) : (
          <DropdownMenuItem disabled>{t('暂无数据')}</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
