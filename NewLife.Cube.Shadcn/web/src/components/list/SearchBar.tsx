/**
 * 搜索区（C-02）
 *
 * 按 `/meta.search` 的字段元数据渲染全部搜索控件：
 * 布尔单选、枚举单选/多选、数据源单选/多选、日期/时间区间、数值区间、地区级联、LOV、用户模糊选择、时长区间。
 * 关联字段（`mapProvider` 无 dataSource）渲染远程模糊搜索，外键不再退化成数字区间；无数据源的纯数值列不渲染。
 * 关键字项从普通条件中拆出，固定在「搜索」按钮左侧且不显示标签；只有关键字项时也保留搜索区。
 * 条件较多时默认折叠为两行，可展开；重置一键清空。
 */
import { useMemo, useState } from 'react';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import type { FieldMapping } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { splitSearchControls, type SearchControl } from '@/lib/fieldControls';
import MultiSelect from '@/components/items/MultiSelect';
import LovSelect from '@/components/items/LovSelect';
import MapSearchSelect from '@/components/list/MapSearchSelect';
import UserSearchSelect from '@/components/list/UserSearchSelect';
import FieldInput from '@/components/FieldInput';
import { useT } from '@/stores/app';

interface SearchBarProps {
  fields: FieldMapping[];
  values: Record<string, unknown>;
  onChange: (name: string, value: unknown) => void;
  onSearch: () => void;
  onReset: () => void;
  loading?: boolean;
}

/** 折叠阈值：超过该数量的条件默认只显示前两行 */
const COLLAPSE_AT = 6;

/** 时长单位标签 */
const UNIT_LABEL: Record<string, string> = { milliseconds: 'ms', seconds: 's', minutes: 'min', hours: 'h' };

interface ControlProps {
  field: FieldMapping;
  control: SearchControl;
  values: Record<string, unknown>;
  onChange: (name: string, value: unknown) => void;
  onSearch: () => void;
}

/** 区间输入（开始/结束同一行） */
function RangeInputs({ control, values, onChange, onSearch }: Omit<ControlProps, 'field'>) {
  const t = useT();
  const type =
    control.type === 'dateRange' ? 'date'
      : control.type === 'datetimeRange' ? 'datetime-local'
        : control.type === 'timeRange' ? 'time'
          : control.type === 'text' ? 'text'
            : 'number';
  const step = control.type === 'numberRange' || control.type === 'timeSpanRange' ? (control.scale ? 10 ** -control.scale : 1) : undefined;
  const unit = control.type === 'timeSpanRange' ? UNIT_LABEL[control.unit ?? 'seconds'] ?? '' : '';
  const end = control.end;

  const toValue = (raw: string) => (raw === '' ? '' : type === 'number' ? Number(raw) : raw);
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onSearch();
    }
  };

  return (
    <div className="flex items-center gap-1">
      <Input
        type={type}
        step={step}
        value={String(values[control.name] ?? '')}
        placeholder={end ? t('最小') : unit || t('数值')}
        onChange={(event) => onChange(control.name, toValue(event.target.value))}
        onKeyDown={onEnter}
        className="h-9 px-2"
      />
      {end ? (
        <>
          <span className="shrink-0 text-xs text-muted-foreground">~</span>
          <Input
            type={type}
            step={step}
            value={String(values[end] ?? '')}
            placeholder={t('最大')}
            onChange={(event) => onChange(end, toValue(event.target.value))}
            onKeyDown={onEnter}
            className="h-9 px-2"
          />
        </>
      ) : null}
    </div>
  );
}

/** 单个搜索控件 */
function ControlInput({ field, control, values, onChange, onSearch }: ControlProps) {
  const t = useT();
  const value = values[control.name] ?? '';
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onSearch();
    }
  };

  switch (control.type) {
    case 'bool':
      return (
        <Select
          value={value === '' ? '__all__' : String(value)}
          onValueChange={(next) => onChange(control.name, next === '__all__' ? '' : next)}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t('全部')}</SelectItem>
            <SelectItem value="true">{t('是')}</SelectItem>
            <SelectItem value="false">{t('否')}</SelectItem>
          </SelectContent>
        </Select>
      );
    case 'single':
      return (
        <Select
          value={value === '' ? '__all__' : String(value)}
          onValueChange={(next) => onChange(control.name, next === '__all__' ? '' : next)}
        >
          <SelectTrigger><SelectValue placeholder={t('全部')} /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t('全部')}</SelectItem>
            {control.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case 'multi':
      return (
        <MultiSelect
          options={control.options}
          value={Array.isArray(value) ? value.map(String) : String(value ?? '').split(',').filter(Boolean)}
          onChange={(next) => onChange(control.name, next.join(','))}
          placeholder={t('全部')}
        />
      );
    case 'lov':
    case 'lovMulti':
      return (
        <LovSelect
          code={field.field.lovCode}
          multiple={control.type === 'lovMulti'}
          value={value}
          onChange={(next) => onChange(control.name, next)}
          allowEmpty
        />
      );
    case 'user':
      return <UserSearchSelect value={value} onChange={(next) => onChange(control.name, next)} />;
    case 'map':
      return control.provider ? (
        <MapSearchSelect
          provider={control.provider}
          value={value}
          onChange={(next) => onChange(control.name, next)}
        />
      ) : null;
    case 'area':
      return (
        <FieldInput
          mapping={{ widget: 'area', field: { name: control.name }, props: { areaLevel: control.areaLevel ?? 3 } }}
          value={value}
          onChange={(next) => onChange(control.name, next)}
          compact
        />
      );
    case 'number':
    case 'numberRange':
    case 'dateRange':
    case 'datetimeRange':
    case 'timeRange':
    case 'timeSpanRange':
      return <RangeInputs control={control} values={values} onChange={onChange} onSearch={onSearch} />;
    case 'text':
    default:
      if (control.end) return <RangeInputs control={control} values={values} onChange={onChange} onSearch={onSearch} />;
      return (
        <Input
          value={String(value ?? '')}
          placeholder={t('请输入')}
          onChange={(event) => onChange(control.name, event.target.value)}
          onKeyDown={onEnter}
          className="h-9"
        />
      );
  }
}

/** 搜索区 */
export default function SearchBar({ fields, values, onChange, onSearch, onReset, loading }: SearchBarProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const { keyword, controls } = useMemo(() => splitSearchControls(fields), [fields]);
  const visible = expanded ? controls : controls.slice(0, COLLAPSE_AT);
  const hiddenCount = controls.length - visible.length;
  const hasValue = Object.values(values).some(
    (value) => value !== '' && value !== null && value !== undefined && (!Array.isArray(value) || value.length > 0),
  );
  const onKeywordKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onSearch();
    }
  };

  return (
    <div className="rounded-lg border bg-card p-3" data-testid="search-bar">
      {controls.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map(({ field, control }) => (
            <div key={`${field.field.name}-${control.name}`} className="min-w-0 space-y-1">
              <Label className="block truncate text-xs text-muted-foreground" title={field.field.description}>
                {t(field.field.displayName ?? field.field.name)}
              </Label>
              <ControlInput field={field} control={control} values={values} onChange={onChange} onSearch={onSearch} />
            </div>
          ))}
        </div>
      ) : null}

      <div className={cn('flex flex-wrap items-center gap-2', controls.length > 0 && 'mt-3')}>
        {keyword ? (
          <Input
            value={String(values[keyword.control.name] ?? '')}
            placeholder={t('请输入关键字')}
            onChange={(event) => onChange(keyword.control.name, event.target.value)}
            onKeyDown={onKeywordKeyDown}
            className="h-9 w-full sm:w-56"
            aria-label={t(keyword.field.field.displayName ?? '关键字')}
            data-testid="search-keyword"
          />
        ) : null}
        <Button size="sm" onClick={onSearch} disabled={loading}>
          <Search className="mr-1 h-3.5 w-3.5" />
          {t('搜索')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onReset} disabled={!hasValue && !loading}>
          <X className="mr-1 h-3.5 w-3.5" />
          {t('重置')}
        </Button>
        {hiddenCount > 0 || expanded ? (
          <Button variant="ghost" size="sm" className={cn('ml-auto text-muted-foreground')} onClick={() => setExpanded((prev) => !prev)}>
            <SlidersHorizontal className="mr-1 h-3.5 w-3.5" />
            {expanded ? t('收起条件') : t('更多条件（{0}）', hiddenCount)}
            <ChevronDown className={cn('ml-1 h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
