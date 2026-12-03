/**
 * 动态实体页（列表 + 表单 + 详情）
 *
 * 业务编排复用 `@newlifex/cube` 的 PageLogic（字段加载、分页、CRUD、权限、导入导出、图表），
 * 本组件只负责 shadcn 渲染与皮肤增强：
 * - 列设置（用户级持久化）、树形表格、开发操作（备份/还原/清空）
 * - 表格/图表视图切换、统计行、搜索栏、元数据自定义工具栏按钮
 * - AI 表单智能填充（fill_form 事件桥）
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ChevronDown, ChevronRight, Download, Eye, Pencil, Plus, RefreshCw, Search, Trash2, Upload, Wrench,
} from 'lucide-react';
import {
  EXPORT_FORMATS, asRecord, formatCell, getFieldValue, normalizeChartList, resolveColumnAlign, resolveColumnWidth,
  resolveModelKey, toggleListView, validateRequiredFields,
  type FieldMapping, type ToolbarItem,
} from '@newlifex/cube';
import { createPageStore } from '@newlifex/cube/zustand';
import * as echarts from 'echarts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import FieldInput from '@/components/FieldInput';
import ColumnSetting from '@/components/list/ColumnSetting';
import { applyColumnPrefs, clearColumnPrefs, fieldNameOf, loadColumnPrefs, saveColumnPrefs, visibleFields } from '@/lib/columnPrefs';
import { buildTreeRows, collectExpandableKeys, detectTreeField, flattenTreeRows } from '@/lib/treeData';
import { subscribeAiFill } from '@/lib/aiFill';
import { clearAiListQuery, setAiListQuery } from '@/lib/aiContext';
import { translate } from '@/lib/i18n';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { toast } from '@/lib/toast';
import api from '@/api';

/** 仅保留有值的查询参数 */
function compact(values: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value) && !value.length) continue;
    result[key] = value;
  }
  return result;
}

export default function DynamicPage() {
  const location = useLocation();
  const type = location.pathname;
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);

  // 每个实体路径一个页面 Store；菜单权限与用户权限动态读取（菜单异步加载）
  const usePage = useMemo(
    () =>
      createPageStore(
        api,
        type,
        20,
        () => useUserStore.getState().getMenuPermission(type),
        () => useUserStore.getState().userInfo?.permission,
        () => useUserStore.getState().userInfo?.isSystemAdmin === true,
      ),
    [type],
  );
  const page = usePage();

  const [searchForm, setSearchForm] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [chartOptions, setChartOptions] = useState<Record<string, unknown>[]>([]);
  const chartRefs = useRef<(HTMLDivElement | null)[]>([]);
  const chartInstances = useRef<echarts.ECharts[]>([]);

  // 列偏好
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [columnHidden, setColumnHidden] = useState<string[]>([]);

  // 表单/详情
  const [formOpen, setFormOpen] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [formModel, setFormModel] = useState<Record<string, unknown>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailModel, setDetailModel] = useState<Record<string, unknown>>({});

  // 树形
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // 二次确认
  const [confirmState, setConfirmState] = useState<{ message: string; action: () => void | Promise<void> } | null>(null);
  const searchRef = useRef<Record<string, unknown>>({});
  const importRef = useRef<HTMLInputElement>(null);

  const userKey = userInfo?.id ?? userInfo?.name;

  useEffect(() => {
    setSearchForm({});
    setSelected(new Set());
    setViewMode('table');
    setChartOptions([]);
    clearAiListQuery(type);
    const prefs = loadColumnPrefs(type, userKey);
    setColumnOrder(prefs?.order ?? []);
    setColumnHidden(prefs?.hidden ?? []);
    usePage.getState().loadFields().catch(() => {});
    // 初次进入按默认分页加载
    usePage.getState().loadData({}).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, userKey]);

  // AI 智能填充：合并到表单并打开弹窗
  useEffect(() => {
    return subscribeAiFill((values) => {
      if (!values || !Object.keys(values).length) return false;
      setFormModel((prev) => ({ ...prev, ...values }));
      setIsEdit(false);
      setFormError('');
      setFormOpen(true);
      return true;
    });
  }, []);

  const allListFields = page.listFields;
  const appliedFields = useMemo(
    () => applyColumnPrefs(allListFields, columnOrder.length || columnHidden.length ? { order: columnOrder, hidden: columnHidden } : null),
    [allListFields, columnOrder, columnHidden],
  );
  const listFields = useMemo(() => visibleFields(appliedFields), [appliedFields]);

  const pkField = page.pkField || 'id';
  const treeField = useMemo(() => {
    if (page.preset?.treeBy === false) return undefined;
    if (typeof page.preset?.treeBy === 'string') return page.preset.treeBy;
    const explicit = asRecord(page.pageSetting).tree === true;
    // 后端声明树形时，父字段可能只在表单字段里（列表未下发），合并后再识别
    const candidates = explicit ? [...allListFields, ...page.addFields, ...page.editFields] : allListFields;
    return detectTreeField(candidates, pkField);
  }, [page.preset, page.pageSetting, allListFields, page.addFields, page.editFields, pkField]);

  const treeRows = useMemo(
    () => (treeField ? buildTreeRows(page.tableData as Record<string, unknown>[], pkField, treeField) : []),
    [treeField, page.tableData, pkField],
  );

  useEffect(() => {
    if (treeField && treeRows.length) setExpanded(collectExpandableKeys(treeRows, pkField));
  }, [treeField, treeRows, pkField]);

  const displayRows = useMemo(() => {
    if (!treeField) return (page.tableData as Record<string, unknown>[]).map((row) => ({ row, level: 0, hasChildren: false }));
    return flattenTreeRows(treeRows, expanded, pkField);
  }, [treeField, page.tableData, treeRows, expanded, pkField]);

  /** 当前搜索条件（提交给接口的已压缩版本） */
  const doSearch = useCallback(() => {
    const params = compact(searchForm);
    searchRef.current = params;
    setAiListQuery(type, params);
    usePage.getState().setPagination(1);
    usePage.getState().loadData(params).catch(() => {});
  }, [searchForm, type, usePage]);

  const resetSearch = () => {
    setSearchForm({});
    searchRef.current = {};
    clearAiListQuery(type);
    usePage.getState().setPagination(1);
    usePage.getState().loadData({}).catch(() => {});
  };

  const reload = useCallback(() => {
    usePage.getState().loadData(searchRef.current).catch(() => {});
  }, [usePage]);

  const changePage = (pageIndex: number, pageSize?: number) => {
    usePage.getState().setPagination(pageIndex, pageSize ?? page.pagination.pageSize);
    usePage.getState().loadData(searchRef.current).catch(() => {});
  };

  const changePageSize = (size: number) => {
    // setPagination 同时更新页码与每页大小，回到第一页
    usePage.getState().setPagination(1, size);
    usePage.getState().loadData(searchRef.current).catch(() => {});
  };

  // 图表视图：加载并渲染
  const switchView = async (mode: 'table' | 'chart') => {
    setViewMode(toggleListView(mode));
  };

  useEffect(() => {
    if (viewMode !== 'chart') return;
    let cancelled = false;
    usePage.getState().loadChart().then((data) => {
      if (!cancelled) setChartOptions(normalizeChartList(data));
    }).catch(() => setChartOptions([]));
    return () => {
      cancelled = true;
    };
  }, [viewMode, usePage]);

  useEffect(() => {
    if (viewMode !== 'chart') {
      for (const instance of chartInstances.current) instance?.dispose();
      chartInstances.current = [];
      return;
    }
    chartOptions.forEach((option, index) => {
      const el = chartRefs.current[index];
      if (!el) return;
      chartInstances.current[index]?.dispose();
      const instance = echarts.init(el);
      instance.setOption(option);
      chartInstances.current[index] = instance;
    });
    const onResize = () => chartInstances.current.forEach((instance) => instance?.resize());
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      for (const instance of chartInstances.current) instance?.dispose();
      chartInstances.current = [];
    };
  }, [viewMode, chartOptions]);

  // 选中
  const keyOf = (row: Record<string, unknown>) => String(getFieldValue(row, pkField) ?? '');
  const toggleSelect = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toggleSelectAll = () => {
    const keys = displayRows.map(({ row }) => keyOf(row));
    setSelected((prev) => (prev.size === keys.length ? new Set() : new Set(keys)));
  };

  // CRUD
  const openAdd = () => {
    setIsEdit(false);
    setFormModel({});
    setFormError('');
    setFormOpen(true);
  };
  const openEdit = async (row: Record<string, unknown>) => {
    try {
      const id = getFieldValue(row, pkField) as string | number;
      const data = await usePage.getState().getDetail(id);
      setIsEdit(true);
      setFormModel({ ...(data as Record<string, unknown>) });
      setFormError('');
      setFormOpen(true);
    } catch (err) {
      toast.error((err as Error)?.message || t('加载失败'));
    }
  };
  const openDetail = async (row: Record<string, unknown>) => {
    try {
      const id = getFieldValue(row, pkField) as string | number;
      const data = await usePage.getState().getDetail(id);
      setDetailModel((data as Record<string, unknown>) ?? {});
      setDetailOpen(true);
    } catch (err) {
      toast.error((err as Error)?.message || t('加载失败'));
    }
  };

  const formFields = isEdit ? page.editFields : page.addFields;

  const submitForm = async () => {
    const invalid = validateRequiredFields(formFields, formModel);
    if (invalid.length) {
      setFormError(invalid.map((item) => item.message).join('；'));
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      if (isEdit) await usePage.getState().update(formModel);
      else await usePage.getState().add(formModel);
      toast.success(t('保存成功'));
      setFormOpen(false);
      reload();
    } catch (err) {
      setFormError((err as Error)?.message || t('保存失败请检查表单'));
    } finally {
      setSubmitting(false);
    }
  };

  const removeRow = (row: Record<string, unknown>) => {
    const id = getFieldValue(row, pkField) as string | number;
    setConfirmState({
      message: `${t('确认删除')} ${getFieldValue(row, 'name') ?? id}？`,
      action: async () => {
        await usePage.getState().remove(id);
        toast.success(t('删除成功'));
        reload();
      },
    });
  };

  const removeSelected = () => {
    if (!selected.size) return;
    setConfirmState({
      message: t('确定删除选中的 {0} 条记录吗？', selected.size),
      action: async () => {
        await usePage.getState().deleteSelect([...selected]);
        toast.success(t('删除成功'));
        setSelected(new Set());
        reload();
      },
    });
  };

  const doImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      await usePage.getState().importFile(file);
      toast.success(t('导入成功'));
      reload();
    } catch (err) {
      toast.error((err as Error)?.message || t('导入失败'));
    }
  };

  /** 开发操作：备份/还原/备份导出/清空 */
  const develop = async (act: 'Backup' | 'Restore' | 'BackupAndExport' | 'Clear') => {
    try {
      if (act === 'BackupAndExport') {
        const res = await api.client.get(`${type}/Develop`, { params: { act }, responseType: 'blob' });
        const blob = new Blob([res.data as BlobPart], { type: 'application/gzip' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${page.entity?.name || 'data'}_${Date.now()}.gz`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(t('导出文件'));
        return;
      }
      await api.client.get(`${type}/Develop`, { params: { act } });
      toast.success(act === 'Clear' ? t('删除成功') : t('保存成功'));
      reload();
    } catch (err) {
      toast.error((err as Error)?.message || t('修改失败'));
    }
  };

  const clearTable = () => {
    setConfirmState({
      message: t('确定清空数据表全部数据吗？此操作不可恢复！'),
      action: async () => develop('Clear'),
    });
  };

  /** 元数据自定义按钮 */
  const runMetaAction = async (item: ToolbarItem, file?: File) => {
    try {
      const include = item.include?.length ? item.include : ['keys'];
      const payload: Record<string, unknown> = {};
      for (const field of include) {
        if (field.toLowerCase() === 'keys') payload.keys = [...selected].join(',');
        else if (field in searchRef.current) payload[field] = searchRef.current[field];
      }
      if (file) {
        const form = new FormData();
        form.append('file', file);
        for (const [key, value] of Object.entries(payload)) form.append(key, String(value ?? ''));
        const url = item.url || `${type}/${item.action ?? item.name}`;
        await api.client.request({ url, method: item.method || 'POST', data: form });
      } else if (item.kind === 'request') {
        const url = item.url || `${type}/${item.action ?? item.name}`;
        await api.client.request({ url, method: item.method || 'GET', params: payload });
      }
      toast.success(t('操作成功'));
      reload();
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const saveColumns = (prefs: { order: string[]; hidden: string[] }) => {
    setColumnOrder(prefs.order);
    setColumnHidden(prefs.hidden);
    saveColumnPrefs(type, prefs, userKey);
    toast.success(t('保存成功'));
  };

  const resetColumns = () => {
    setColumnOrder([]);
    setColumnHidden([]);
    clearColumnPrefs(type, userKey);
    toast.success(t('恢复默认'));
  };

  const totalPages = Math.max(1, Math.ceil(page.pagination.totalCount / Math.max(1, page.pagination.pageSize)));
  const hasSearch = Object.keys(searchRef.current).length > 0;
  const title = page.entity?.displayName || type.split('/').filter(Boolean).pop() || '';

  return (
    <div className="space-y-3" data-testid="entity-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">{title}</h1>
        <div className="flex items-center gap-2">
          <ColumnSetting
            fields={allListFields}
            order={columnOrder}
            hidden={columnHidden}
            onSave={saveColumns}
            onReset={resetColumns}
          />
          <Button variant="outline" size="sm" onClick={() => void switchView(viewMode)}>
            {viewMode === 'table' ? t('图表') : t('表格')}
          </Button>
          <Button variant="ghost" size="icon" onClick={reload} title={t('刷新')}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 搜索栏 */}
      {page.searchFields.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3" data-testid="search-bar">
          {page.searchFields.map((field) => (
            <div key={fieldNameOf(field)} className="min-w-40 flex-1 sm:max-w-56">
              <FieldInput
                mapping={field}
                value={searchForm[resolveModelKey(field.field, searchForm)] ?? ''}
                onChange={(value) => setSearchForm((prev) => ({ ...prev, [resolveModelKey(field.field, prev)]: value }))}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <Button size="sm" onClick={doSearch}><Search className="mr-1 h-3.5 w-3.5" />{t('搜索')}</Button>
            <Button variant="ghost" size="sm" onClick={resetSearch}>{t('重置')}</Button>
          </div>
        </div>
      )}

      {/* 工具栏 */}
      <div className="flex flex-wrap items-center gap-2">
        {page.canAdd && (
          <Button size="sm" data-testid="add-button" onClick={openAdd}><Plus className="mr-1 h-3.5 w-3.5" />{t('新增')}</Button>
        )}
        {page.canDelete && selected.size > 0 && (
          <Button variant="destructive" size="sm" onClick={removeSelected}>
            <Trash2 className="mr-1 h-3.5 w-3.5" />{t('删除选中')} ({selected.size})
          </Button>
        )}

        {/* 后端声明的自定义按钮 */}
        {page.toolbar.map((item) => {
          if (item.kind === 'custom') return null;
          const needKeys = item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys');
          const disabled = needKeys && selected.size === 0;
          if (item.kind === 'link') {
            const href = item.url ?? '#';
            return (
              <Button key={item.name} variant="outline" size="sm" disabled={disabled} asChild>
                <a href={href} target={item.target || '_self'} rel="noopener noreferrer">{item.displayName || item.name}</a>
              </Button>
            );
          }
          if (item.kind === 'upload') {
            return (
              <span key={item.name}>
                <Button variant="outline" size="sm" disabled={disabled} onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = item.accept ?? '';
                  input.onchange = () => {
                    const file = input.files?.[0];
                    if (file) void runMetaAction(item, file);
                  };
                  input.click();
                }}>
                  <Upload className="mr-1 h-3.5 w-3.5" />{item.displayName || item.name}
                </Button>
              </span>
            );
          }
          return (
            <Button key={item.name} variant="outline" size="sm" disabled={disabled} onClick={() => {
              if (item.confirm && !window.confirm(item.confirm)) return;
              void runMetaAction(item);
            }}>
              {item.displayName || item.name}
            </Button>
          );
        })}

        <div className="flex-1" />

        {/* 高级菜单：导出/导入 → 删除 → 开发 */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">{t('高级')} <ChevronDown className="ml-1 h-3.5 w-3.5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {page.canExport && EXPORT_FORMATS.map((format) => (
              <DropdownMenuItem key={format.key} onClick={() => window.open(usePage.getState().getExportUrl(format.key), '_blank')}>
                <Download className="mr-2 h-3.5 w-3.5" />{t(format.label)}
              </DropdownMenuItem>
            ))}
            {page.canImport && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => importRef.current?.click()}>
                  <Upload className="mr-2 h-3.5 w-3.5" />{t('导入')}
                </DropdownMenuItem>
              </>
            )}
            {page.canDelete && hasSearch && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onClick={() => setConfirmState({
                  message: t('确定删除当前筛选条件下的全部数据吗？'),
                  action: async () => {
                    await usePage.getState().deleteAll(searchRef.current);
                    toast.success(t('删除成功'));
                    reload();
                  },
                })}>
                  <Trash2 className="mr-2 h-3.5 w-3.5" />{t('删除全部')}
                </DropdownMenuItem>
              </>
            )}
            {page.canDevelop && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void develop('Backup')}>{t('备份')}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void develop('Restore')}>{t('还原')}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void develop('BackupAndExport')}>{t('备份导出')}</DropdownMenuItem>
                {!hasSearch && (
                  <DropdownMenuItem className="text-destructive" onClick={clearTable}>
                    <Wrench className="mr-2 h-3.5 w-3.5" />{t('清空数据表')}
                  </DropdownMenuItem>
                )}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <input ref={importRef} type="file" accept=".csv,.xlsx,.xls,.json,.xml" className="hidden" onChange={(e) => void doImport(e)} />
      </div>

      {/* 表格视图 */}
      {viewMode === 'table' && (
        <>
          <div className="overflow-x-auto rounded-md border">
            <Table data-testid="data-table">
              <TableHeader>
                <TableRow>
                  {page.pageSetting?.enableSelect !== false && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={displayRows.length > 0 && selected.size === displayRows.length}
                        onCheckedChange={toggleSelectAll}
                        aria-label={t('全选')}
                      />
                    </TableHead>
                  )}
                  {listFields.map((field) => (
                    <TableHead
                      key={fieldNameOf(field)}
                      style={{ width: resolveColumnWidth(field.field), minWidth: resolveColumnWidth(field.field), textAlign: resolveColumnAlign(field.field) }}
                    >
                      {field.field.displayName ?? field.field.name}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">{t('操作')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayRows.map(({ row, level, hasChildren }) => {
                  const key = keyOf(row);
                  const nodeKey = key;
                  return (
                    <TableRow key={key || Math.random().toString(36)} data-state={selected.has(key) ? 'selected' : undefined}>
                      {page.pageSetting?.enableSelect !== false && (
                        <TableCell>
                          <Checkbox checked={selected.has(key)} onCheckedChange={() => toggleSelect(key)} aria-label={t('选择')} />
                        </TableCell>
                      )}
                      {listFields.map((field) => (
                        <TableCell
                          key={fieldNameOf(field)}
                          style={{ textAlign: resolveColumnAlign(field.field) }}
                        >
                          <span className="inline-flex items-center gap-1" style={level ? { paddingLeft: level * 16 } : undefined}>
                            {treeField && level >= 0 && (
                              hasChildren ? (
                                <button
                                  type="button"
                                  data-testid="tree-toggle"
                                  className="text-muted-foreground"
                                  onClick={() => setExpanded((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(nodeKey)) next.delete(nodeKey);
                                    else next.add(nodeKey);
                                    return next;
                                  })}
                                >
                                  {expanded.has(nodeKey) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                </button>
                              ) : <span className="inline-block w-3.5" />
                            )}
                            {renderCell(row, field)}
                          </span>
                        </TableCell>
                      ))}
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" title={t('详情')} onClick={() => void openDetail(row)}>
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {page.canEdit && (
                            <Button variant="ghost" size="icon" className="h-7 w-7" title={t('编辑')} onClick={() => void openEdit(row)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {page.canDelete && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" title={t('删除')} onClick={() => removeRow(row)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!displayRows.length && (
                  <TableRow>
                    <TableCell colSpan={listFields.length + 2} className="h-24 text-center text-muted-foreground">
                      {page.loading ? t('正在加载') : t('暂无数据')}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
              {page.statData && (
                <TableFooter>
                  <TableRow>
                    <TableCell />
                    {listFields.map((field, index) => (
                      <TableCell key={fieldNameOf(field)} className="font-semibold">
                        {index === 0 ? t('合计') : formatCell(getFieldValue(page.statData, field.field.name))}
                      </TableCell>
                    ))}
                    <TableCell />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>

          {/* 分页 */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{t('共 {0} 条', page.pagination.totalCount)}</span>
            <div className="flex items-center gap-2">
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                value={String(page.pagination.pageSize)}
                onChange={(e) => changePageSize(Number(e.target.value))}
                aria-label={t('每页')}
              >
                {[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size} / {t('每页')}</option>)}
              </select>
              <Button variant="outline" size="sm" disabled={page.pagination.pageIndex <= 1} onClick={() => changePage(page.pagination.pageIndex - 1)}>
                {t('上一页')}
              </Button>
              <span>{t('第 {0} / {1} 页', page.pagination.pageIndex, totalPages)}</span>
              <Button variant="outline" size="sm" disabled={page.pagination.pageIndex >= totalPages} onClick={() => changePage(page.pagination.pageIndex + 1)}>
                {t('下一页')}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* 图表视图 */}
      {viewMode === 'chart' && (
        <div className="space-y-3">
          {chartOptions.length ? (
            chartOptions.map((_, index) => (
              <div key={index} className="rounded-lg border bg-card p-3">
                <div ref={(el) => { chartRefs.current[index] = el; }} style={{ width: '100%', height: 380 }} />
              </div>
            ))
          ) : (
            <p className="py-12 text-center text-sm text-muted-foreground">{t('暂无图表')}</p>
          )}
        </div>
      )}

      {/* 新增/编辑弹窗 */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" data-testid="form-dialog">
          <DialogHeader>
            <DialogTitle>{isEdit ? t('编辑记录') : t('新建记录')}</DialogTitle>
            <DialogDescription>{isEdit ? t('修改记录信息') : t('填写新记录信息')}</DialogDescription>
          </DialogHeader>
          {formError ? (
            <div role="alert" data-testid="form-error" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 py-1 sm:grid-cols-2">
            {formFields.map((field) => (
              <div key={fieldNameOf(field)} className={field.field.itemType === 'Textarea' || field.widget === 'textarea' ? 'sm:col-span-2' : ''}>
                <FieldInput
                  mapping={field}
                  value={formModel[resolveModelKey(field.field, formModel)] ?? ''}
                  onChange={(value) => setFormModel((prev) => ({ ...prev, [resolveModelKey(field.field, prev)]: value }))}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>{t('取消')}</Button>
            <Button disabled={submitting} data-testid="form-submit" onClick={() => void submitForm()}>{submitting ? t('提交中...') : t('保存')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 详情弹窗 */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('记录详情')}</DialogTitle>
            <DialogDescription>{t('查看记录详细信息')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {page.detailFields.map((field) => (
              <div key={fieldNameOf(field)} className="flex gap-4 border-b py-2 text-sm last:border-0">
                <span className="w-28 shrink-0 font-medium text-muted-foreground">{field.field.displayName ?? field.field.name}</span>
                <span className="break-all">{formatCell(getFieldValue(detailModel, field.field.name))}</span>
              </div>
            ))}
            {!page.detailFields.length && <p className="text-sm text-muted-foreground">{t('暂无数据')}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailOpen(false)}>{t('关闭')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 二次确认 */}
      <Dialog open={!!confirmState} onOpenChange={(open) => { if (!open) setConfirmState(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('确认删除')}</DialogTitle>
            <DialogDescription>{confirmState?.message}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmState(null)}>{t('取消')}</Button>
            <Button
              variant="destructive"
              onClick={async () => {
                const action = confirmState?.action;
                setConfirmState(null);
                try {
                  await action?.();
                } catch (err) {
                  toast.error((err as Error)?.message || t('删除失败'));
                }
              }}
            >
              {t('确定')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** 单元格渲染：数据源映射、链接、开关 */
function renderCell(row: Record<string, unknown>, mapping: FieldMapping) {
  const val = getFieldValue(row, mapping.field.name);
  const meta = asRecord(mapping.field);
  if (mapping.widget === 'switch') {
    return <Badge variant={val ? 'default' : 'secondary'}>{translate(val ? '是' : '否')}</Badge>;
  }
  const dataSource = (mapping.props?.dataSource ?? meta.dataSource) as Record<string, string> | undefined;
  if (dataSource && Object.keys(dataSource).length) {
    return String(dataSource[String(val ?? '')] ?? val ?? '');
  }
  const url = meta.url as string | undefined;
  if (url) {
    // 虚拟链接字段没有值时不要渲染成可点击的“-”
    if (val === null || val === undefined || val === '') return '-';
    const href = url.replace(/\{(\w+)\}/g, (_, key: string) => String(getFieldValue(row, key) ?? ''));
    return <a href={href} target={String(meta.target ?? '_self')} className="text-primary underline">{formatCell(val)}</a>;
  }
  return formatCell(val);
}
