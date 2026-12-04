/**
 * 值集单选/多选（LOV）
 *
 * 选项来自 `/Cube/Lookup`；有 dataSource 的字段仍由调用方传 options，不重复请求。
 * `tablePicker` 打开 LovSelectTable 表格选择弹窗（关键字搜索 + 分页 + 单选/多选）。
 */
import { useEffect, useMemo, useState } from 'react';
import { Table2 } from 'lucide-react';
import { loadLovOptions, type LovOption } from '@/lib/lov';
import MultiSelect from '@/components/items/MultiSelect';
import LovSelectTable from '@/components/items/LovSelectTable';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT } from '@/stores/app';

interface LovSelectProps {
  code?: string;
  multiple?: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  placeholder?: string;
  /** 是否提供“全部”空选项（搜索区用） */
  allowEmpty?: boolean;
  /** 是否显示“表格选择”按钮（表单字段用） */
  tablePicker?: boolean;
}

/** 多选值归一为字符串数组 */
function toArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function LovSelect({ code, multiple, value, onChange, disabled, placeholder, allowEmpty, tablePicker }: LovSelectProps) {
  const t = useT();
  const [options, setOptions] = useState<LovOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);

  useEffect(() => {
    if (!code) {
      setOptions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadLovOptions(code).then((list) => {
      if (!cancelled) {
        setOptions(list);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const mapped = useMemo(() => options.map((item) => ({ value: item.value, label: item.label })), [options]);
  const current = value === null || value === undefined || value === '' ? '' : String(value);

  const selector = multiple ? (
    <MultiSelect
      options={mapped}
      value={toArray(value)}
      onChange={(next) => onChange(next.join(','))}
      placeholder={placeholder ?? t('请选择')}
      disabled={disabled || loading}
    />
  ) : (
    <Select
      value={current || (allowEmpty ? '__all__' : undefined)}
      onValueChange={(next) => onChange(next === '__all__' ? '' : next)}
      disabled={disabled || loading}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder ?? t('请选择')} />
      </SelectTrigger>
      <SelectContent>
        {allowEmpty ? <SelectItem value="__all__">{t('全部')}</SelectItem> : null}
        {mapped.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (!tablePicker || !code) return selector;

  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">{selector}</div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-9 w-9 shrink-0"
        title={t('表格选择')}
        disabled={disabled}
        onClick={() => setTableOpen(true)}
        data-testid="lov-table-trigger"
      >
        <Table2 className="h-4 w-4" />
      </Button>
      <LovSelectTable
        open={tableOpen}
        onOpenChange={setTableOpen}
        code={code}
        multiple={multiple}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}
