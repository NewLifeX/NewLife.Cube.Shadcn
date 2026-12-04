/**
 * 树选择（父级字段）
 *
 * Popover 承载递归树：支持关键字搜索（保留祖先链）、展开/收起、
 * 排除自身分支（编辑时父级不能选自己或后代）与已选路径回填。
 */
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getFieldValue } from '@newlifex/cube';
import type { TreeRow } from '@/lib/treeData';
import {
  collectAllTreeKeys,
  excludeTreeBranch,
  findTreePath,
  searchTreeRows,
  treeLabelOf,
  treePathText,
} from '@/lib/treeSelect';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

export interface TreeSelectContext {
  /** 树行集（由当前列表数据重建） */
  rows: TreeRow[];
  /** 主键字段名 */
  keyField: string;
  /** 父字段名（由调用方判断哪个字段使用树选择） */
  parentField: string;
  /** 标签字段名 */
  labelField: string;
  /** 编辑记录时排除自身分支 */
  excludeKey?: string;
}

export interface TreeSelectProps extends Omit<TreeSelectContext, 'parentField'> {
  /** 当前值 */
  value: unknown;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** 树选择 */
export default function TreeSelect({
  rows,
  keyField,
  labelField,
  value,
  onChange,
  excludeKey,
  disabled,
  placeholder,
}: TreeSelectProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const baseRows = useMemo(() => excludeTreeBranch(rows, keyField, excludeKey), [rows, keyField, excludeKey]);
  const visibleRows = useMemo(
    () => searchTreeRows(baseRows, keyField, labelField, keyword),
    [baseRows, keyField, labelField, keyword],
  );
  const searchKeys = useMemo(
    () => (keyword.trim() ? collectAllTreeKeys(visibleRows, keyField) : null),
    [keyword, visibleRows, keyField],
  );
  const path = useMemo(() => findTreePath(rows, keyField, value), [rows, keyField, value]);
  const currentKey = value === null || value === undefined ? '' : String(value);

  useEffect(() => {
    if (open) setExpanded(collectAllTreeKeys(baseRows, keyField));
  }, [open, baseRows, keyField]);

  const toggle = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const select = (key: string) => {
    onChange(key);
    setOpen(false);
    setKeyword('');
  };

  const renderNodes = (list: TreeRow[], level: number) => (
    <ul className={level ? 'ml-3 border-l pl-1' : ''} role={level ? 'group' : 'tree'}>
      {list.map((row) => {
        const key = String(getFieldValue(row, keyField) ?? '');
        const children = row.children ?? [];
        const isOpen = searchKeys ? searchKeys.has(key) : expanded.has(key);
        const selected = key !== '' && key === currentKey;
        return (
          <li key={key || `${level}-${treeLabelOf(row, labelField, keyField)}`}>
            <div
              className={cn(
                'flex items-center gap-1 rounded px-1 py-0.5 text-sm',
                selected && 'bg-primary/10 font-medium text-primary',
              )}
            >
              {children.length ? (
                <button
                  type="button"
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                  onClick={() => toggle(key)}
                  aria-label={isOpen ? t('收起') : t('展开')}
                  data-testid="tree-select-toggle"
                >
                  <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-90')} />
                </button>
              ) : (
                <span className="w-4" />
              )}
              <button
                type="button"
                className="flex-1 truncate text-left hover:text-primary"
                onClick={() => select(key)}
                title={treeLabelOf(row, labelField, keyField)}
                data-testid="tree-select-node"
              >
                {treeLabelOf(row, labelField, keyField)}
              </button>
            </div>
            {children.length && isOpen ? renderNodes(children, level + 1) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="tree-select-trigger"
        >
          <span className={cn('truncate', !path.length && !currentKey && 'text-muted-foreground')}>
            {path.length
              ? treePathText(path, labelField, keyField)
              : currentKey
                ? `#${currentKey}`
                : placeholder ?? t('请选择')}
          </span>
          <span className="flex items-center gap-1">
            {currentKey ? (
              <X
                className="h-3.5 w-3.5 shrink-0 opacity-50 hover:opacity-100"
                onClick={(event) => {
                  event.stopPropagation();
                  onChange('');
                }}
              />
            ) : null}
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="h-8 pl-7 text-xs"
            value={keyword}
            placeholder={t('搜索关键字')}
            onChange={(event) => setKeyword(event.target.value)}
            data-testid="tree-select-search"
          />
        </div>
        <div className="max-h-64 overflow-y-auto" data-testid="tree-select-panel">
          {visibleRows.length ? (
            renderNodes(visibleRows, 0)
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground">{t('暂无数据')}</p>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between border-t pt-2">
          <span className="text-[11px] text-muted-foreground">
            {excludeKey ? t('已排除自身及下级') : ''}
          </span>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange('');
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
