/**
 * LOV 表格选择弹窗
 *
 * 复用既有 `/api/Admin/Lov/*` 接口：弹窗内表格 + 关键字搜索 + 分页 + 单选/多选。
 * 单选点击行即回填并关闭；多选跨页保留勾选，底部确认后回填逗号串。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  lovValuesOf,
  toggleLovValue,
  type LovColumn,
  type LovOptionRow,
  type LovTableMeta,
} from '@/lib/lovTable';
import { loadLovRows, loadLovTableMeta } from '@/lib/lovTableApi';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

export interface LovSelectTableProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 值集编码 */
  code?: string;
  multiple?: boolean;
  /** 当前值：单选为单值，多选为逗号串 */
  value: unknown;
  onChange: (value: string) => void;
}

const PAGE_SIZE = 10;

/** LOV 表格选择弹窗 */
export default function LovSelectTable({ open, onOpenChange, code, multiple, value, onChange }: LovSelectTableProps) {
  const t = useT();
  const [meta, setMeta] = useState<LovTableMeta | null>(null);
  const [rows, setRows] = useState<LovOptionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);

  /** 最近一次请求序号：丢弃过期响应 */
  const requestSeq = useRef(0);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (!open || !code) return;
    setKeyword('');
    setPage(1);
    setSelected(multiple ? lovValuesOf(value) : []);
  }, [open, code, multiple, value]);

  useEffect(() => {
    if (!open || !code) return;
    let cancelled = false;
    setLoading(true);
    void loadLovTableMeta(code)
      .then((result) => {
        if (cancelled) return;
        setMeta(result);
        if (!result) {
          setRows([]);
          setTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, code]);

  useEffect(() => {
    if (!open || !meta) return;
    const seq = ++requestSeq.current;
    setLoading(true);
    void loadLovRows(meta, { keyword, page, pageSize: PAGE_SIZE })
      .then((result) => {
        if (seq !== requestSeq.current) return;
        setRows(result.rows);
        setTotal(result.total);
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
  }, [open, meta, keyword, page]);

  /** 表格列：ENUM 用标签/值两列；LIST 用元数据列，缺失时取首行字段 */
  const columns = useMemo<LovColumn[]>(() => {
    if (!meta) return [];
    if (meta.columns.length) return meta.columns;
    const first = rows[0]?.raw ?? {};
    return Object.keys(first)
      .filter((key) => typeof first[key] !== 'object')
      .slice(0, 6)
      .map((key) => ({ field: key, title: key }));
  }, [meta, rows]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const confirm = () => {
    onChange(selected.join(','));
    onOpenChange(false);
  };

  const pickSingle = (row: LovOptionRow) => {
    onChange(row.value);
    onOpenChange(false);
  };

  const cellText = (row: LovOptionRow, field: string): string => {
    if (field === meta?.valueField) return row.value;
    if (field === meta?.labelField) return row.label;
    const value = row.raw[field];
    return value === null || value === undefined ? '' : String(value);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="lov-table-dialog">
        <DialogHeader>
          <DialogTitle>{t('选择值集：{0}', meta?.name || code || '')}</DialogTitle>
          <DialogDescription>{t('关键字搜索后点击行选择；多选可跨页勾选。')}</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Input
            className="h-8"
            value={keyword}
            placeholder={t('搜索关键字')}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
            data-testid="lov-table-search"
          />
          <span className="shrink-0 text-xs text-muted-foreground">{t('共 {0} 条', total)}</span>
        </div>

        <div className="max-h-80 overflow-y-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                {columns.map((column) => (
                  <TableHead key={column.field} style={column.width ? { width: column.width } : undefined}>
                    {column.title || column.field}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={columns.length + 1} className="py-8 text-center text-muted-foreground">
                    <Loader2 className="mr-1 inline h-4 w-4 animate-spin" />
                    {t('加载中')}
                  </TableCell>
                </TableRow>
              ) : rows.length ? (
                rows.map((row) => (
                  <TableRow
                    key={row.value}
                    className={cn('cursor-pointer', !multiple && row.value === String(value ?? '') && 'bg-primary/10')}
                    onClick={() => !multiple && pickSingle(row)}
                    data-testid="lov-table-row"
                  >
                    <TableCell className="w-10">
                      {multiple ? (
                        <Checkbox
                          checked={selectedSet.has(row.value)}
                          onCheckedChange={(checked) => setSelected((prev) => toggleLovValue(prev, row.value, checked === true))}
                          aria-label={row.label}
                        />
                      ) : (
                        <input
                          type="radio"
                          name="lov-table-radio"
                          className="h-4 w-4"
                          checked={row.value === String(value ?? '')}
                          onChange={() => pickSingle(row)}
                          aria-label={row.label}
                        />
                      )}
                    </TableCell>
                    {columns.map((column) => (
                      <TableCell key={column.field} className="max-w-64 truncate text-sm">
                        {cellText(row, column.field)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length + 1} className="py-8 text-center text-muted-foreground">
                    {t('暂无数据')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {multiple ? t('已选 {0} 项', selected.length) : ''}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page <= 1 || loading}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              title={t('上一页')}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="text-xs text-muted-foreground">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page >= pages || loading}
              onClick={() => setPage((prev) => prev + 1)}
              title={t('下一页')}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>{t('取消')}</Button>
            {multiple ? (
              <Button size="sm" onClick={confirm} data-testid="lov-table-confirm">
                {t('确定')}
              </Button>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
