/**
 * 动态实体页（C-01 列表 / D-01 表单 / D-06 配置页 / H-07 降级）
 *
 * 业务编排复用 `@newlifex/cube` 的 PageLogic（字段加载、分页、CRUD、权限、导入导出、图表），
 * 本组件负责 shadcn 渲染与皮肤增强：
 * - 搜索区全控件（布尔/枚举/多选/日期/数值/地区/LOV/时长）
 * - 表格全 ItemType、树形、列设置（显隐/顺序/固定列）、统计行、排序、行/批量操作
 * - 导出 5 格式（带失败反馈）、导入单入口（Excel/Csv/Json/Xml/Zip）与结果面板
 * - 开发操作（备份/还原/清空，二次确认 + 输入确认短语）
 * - 单对象配置页分流、无 `/meta` 降级、403/404 状态页
 * - AI 表单智能填充（fill_form 事件桥）、自定义工具栏与字段渲染器、preset
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronRight, Download, Eye, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Upload, Wrench,
} from 'lucide-react';
import {
  ApiError, EXPORT_FORMATS, asRecord, getFieldValue, hasPermissionAction, normalizeChartList, parsePermissionString,
  resolveColumnAlign, resolveColumnWidth, toggleListView, type ApiResponse, type FieldError, type FieldMapping, type ToolbarItem,
} from '@newlifex/cube';
import { createPageStore } from '@newlifex/cube/zustand';
import * as echarts from 'echarts';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import FormPanel, { type FormMode } from '@/components/form/FormPanel';
import SearchBar from '@/components/list/SearchBar';
import CellValue, { preferredValue, rowClassNameOf } from '@/components/items/CellValue';
import type { CellRenderExtras } from '@/components/items/CellValue';
import ColumnSetting from '@/components/list/ColumnSetting';
import ConfigPage from '@/pages/dynamic/ConfigPage';
import { EmptyState, ForbiddenPage, LoadingPage, NotFoundPage, UnsupportedPage } from '@/pages/status/StatusPages';
import { applyColumnPrefs, clearColumnPrefs, fieldNameOf, loadColumnPrefs, saveColumnPrefs, visibleFields, type ColumnPrefs } from '@/lib/columnPrefs';
import { buildTreeRows, collectExpandableKeys, detectTreeField, flattenTreeRows } from '@/lib/treeData';
import { resolveTreeLabelField } from '@/lib/treeSelect';
import type { TreeSelectContext } from '@/components/items/TreeSelect';
import { buildSubmitData, columnWidthHint, formatStatValue, isBooleanField, resolveColumnWidthRange } from '@/lib/fieldControls';
import { applyQueryDefaults } from '@/lib/queryDefaults';
import { ensureChinaMap, hasMapChart, normalizeMapOption } from '@/lib/chinaMap';
import { subscribeAiFill } from '@/lib/aiFill';
import { clearAiListQuery, setAiListQuery } from '@/lib/aiContext';
import {
  buildListParams,
  hasIndependentBusinessFilter,
  isSameViewOperation,
  isTenantMemberPath,
  pageScopeKey,
  parsePageScope,
  type ViewOperation,
} from '@/lib/listScope';
import { getCellRenderer, getPageComponent, getToolbarRenderer, registerPageComponent } from '@/lib/renderers';
import TenantMembers from '@/pages/admin/TenantMembers';
import AuditLogs from '@/pages/admin/AuditLogs';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { resolveListHeader, useMenuStore } from '@/stores/menu';
import api, { silentApi } from '@/api';

// 审计日志 / 成员管理按用途单独排版（SPA-66r / SPA-63r）。必须在模块加载时注册：
// 若放到组件 useEffect 中，直接刷新这两个地址时首次渲染取不到组件，加载 effect 又会提前返回，
// 页面会停在“正在加载页面与元数据…”。
registerPageComponent('/admin/audit-logs', AuditLogs);
registerPageComponent('/Admin/TenantUser/Manage', TenantMembers);
registerPageComponent('/admin/tenant-members', TenantMembers);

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

/** 导出格式 → 文件扩展名 */
const EXPORT_EXT: Record<string, string> = { Excel: 'xlsx', Csv: 'csv', Json: 'json', Xml: 'xml', Zip: 'zip' };

/** 导入失败行（后端 C-07 逐行明细） */
interface ImportRowError {
  row: number;
  message: string;
  sheet: string;
}

/** 导入结果报告 */
interface ImportReport {
  total: number;
  success: number;
  invalid: number;
  failed: number;
  errors: ImportRowError[];
}

/** 归一化后端导入报告，缺失字段按 0/空处理，兼容旧版只回 message 的响应 */
function normalizeImportReport(data: unknown): ImportReport {
  const source = (data ?? {}) as Record<string, unknown>;
  const rawErrors = Array.isArray(source.errors) ? (source.errors as Array<Record<string, unknown>>) : [];
  const errors = rawErrors.map((item) => ({
    row: Number(item.row ?? 0) || 0,
    message: String(item.message ?? ''),
    sheet: item.sheet == null ? '' : String(item.sheet),
  }));
  return {
    total: Number(source.total ?? 0) || 0,
    success: Number(source.success ?? 0) || 0,
    invalid: Number(source.invalid ?? 0) || 0,
    failed: Number(source.failed ?? errors.length) || 0,
    errors,
  };
}

/** 单元格转 Csv：含逗号/引号/换行时加引号并转义 */
function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 元数据加载状态 */
type MetaState = 'loading' | 'ready' | 'notFound' | 'forbidden' | 'failed' | 'unsupported';

/** 二次确认配置 */
interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  requireText?: string;
  danger?: boolean;
}

export default function DynamicPage() {
  const location = useLocation();
  const routePath = location.pathname;
  /** 审计日志列表沿用通用表格元数据顺序，只额外启用成功/失败徽章与详情满列显示 */
  const auditMode = routePath.replace(/\/+$/, '').toLowerCase() === '/admin/log';
  // 仅租户成员入口启用路由 tenantId 作用域；普通实体 URL 上的 tenantId 按原逻辑保留，不强制覆盖筛选
  const isTenantMemberPage = isTenantMemberPath(routePath);
  const pageScope = useMemo(
    () => (isTenantMemberPage ? parsePageScope(location.search) : {}),
    [isTenantMemberPage, location.search],
  );
  const scopeKey = useMemo(() => pageScopeKey(pageScope), [pageScope]);
  const viewKey = `${routePath}|${scopeKey}`;
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);
  const flatMenus = useMenuStore((s) => s.flatMenus);

  // 每个实体路径一个页面 Store；菜单权限与用户权限动态读取（菜单异步加载）
  const usePage = useMemo(
    () =>
      createPageStore(
        api,
        routePath,
        20,
        () => useUserStore.getState().getMenuPermission(routePath),
        () => useUserStore.getState().userInfo?.permission,
        () => useUserStore.getState().userInfo?.isSystemAdmin === true,
      ),
    [routePath, scopeKey],
  );
  const page = usePage();
  const CustomPage = useMemo(() => getPageComponent(routePath), [routePath]);

  const [metaState, setMetaState] = useState<MetaState>('loading');
  const [metaError, setMetaError] = useState('');
  const [listError, setListError] = useState('');
  const [searchForm, setSearchForm] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [chartOptions, setChartOptions] = useState<Record<string, unknown>[]>([]);
  /** 是否有图表数据：挂载时探测 `/charts`，无数据不显示图表按钮，避免每个列表多一个空入口 */
  const [hasCharts, setHasCharts] = useState(false);
  const probeSeqRef = useRef(0);
  const chartRefs = useRef<(HTMLDivElement | null)[]>([]);
  const chartInstances = useRef<echarts.ECharts[]>([]);
  const [sort, setSort] = useState<{ field: string; desc: boolean } | null>(null);

  // 列偏好
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [columnHidden, setColumnHidden] = useState<string[]>([]);
  const [columnFixed, setColumnFixed] = useState<Record<string, 'left' | 'right'>>({});

  // 表单/详情
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>('add');
  const [formModel, setFormModel] = useState<Record<string, unknown>>({});
  const [formErrors, setFormErrors] = useState<FieldError[]>([]);
  const [formGeneralError, setFormGeneralError] = useState('');
  const [recordId, setRecordId] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  // 树形
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // 二次确认
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & {
    /** 每次确认唯一令牌；取消或新开确认后旧回调失效 */
    token: number;
    operation: ViewOperation;
    action: (operation: ViewOperation, isActive: () => boolean) => void | Promise<void>;
  }) | null>(null);
  const [confirmValue, setConfirmValue] = useState('');
  const [confirmLoading, setConfirmLoading] = useState(false);

  // 导入结果
  const [importResult, setImportResult] = useState<{ ok: boolean; message: string; file: string; report: ImportReport } | null>(null);

  const searchRef = useRef<Record<string, unknown>>({});
  const importRef = useRef<HTMLInputElement>(null);
  const userKey = userInfo?.id ?? userInfo?.name;

  /** 搜索/排序参数合并；入口 tenantId 始终保留且不可被筛选条件覆盖 */
  const queryParams = useCallback(
    (extra?: Record<string, unknown>) => buildListParams(pageScope, { search: searchRef.current, sort, extra }),
    [pageScope, sort],
  );

  const viewKeyRef = useRef(viewKey);
  const scopeEpochRef = useRef(0);
  const listSeqRef = useRef(0);
  const confirmSeqRef = useRef(0);
  const activeConfirmTokenRef = useRef(0);

  /** 绑定当前视图作用域，供确认与异步操作在执行前后校验 */
  const captureOperation = useCallback(
    (): ViewOperation => ({ viewKey, epoch: scopeEpochRef.current }),
    [viewKey],
  );

  /** 仅当路由与 tenantId 代数均未变化时继续应用结果 */
  const isOperationCurrent = useCallback(
    (operation: ViewOperation) => isSameViewOperation(operation, viewKeyRef.current, scopeEpochRef.current),
    [],
  );

  const loadData = useCallback(
    async (extra?: Record<string, unknown>) => {
      const operation = captureOperation();
      const seq = ++listSeqRef.current;
      if (isOperationCurrent(operation)) setListError('');
      usePage.setState({ loading: true });
      try {
        const pagination = usePage.getState().pagination;
        const params: Record<string, unknown> = {
          ...(pagination.pageIndex > 1 ? { pageIndex: pagination.pageIndex } : {}),
          ...(pagination.pageSize !== 20 ? { pageSize: pagination.pageSize } : {}),
          ...queryParams(extra),
        };
        const res = await silentApi.page.getList(routePath, params);
        // 只接受最新一次请求且仍在同一作用域的结果，防止快速排序与 A→B→A 旧响应回填
        if (seq !== listSeqRef.current || !isOperationCurrent(operation)) return;

        const nextPagination = res.page
          ? { totalCount: res.page.totalCount, pageIndex: res.page.pageIndex, pageSize: res.page.pageSize }
          : pagination;
        usePage.setState({ tableData: res.data ?? [], pagination: nextPagination, statData: res.stat ?? null, loading: false });
        setListError('');
      } catch (err) {
        if (seq !== listSeqRef.current || !isOperationCurrent(operation)) return;
        usePage.setState({ loading: false });
        // 列表错误（含租户入口参数缺失、无权限等）留在页面内展示，不依赖全局 toast
        setListError((err as Error)?.message || t('加载失败'));
      }
    },
    [captureOperation, isOperationCurrent, queryParams, routePath, t, usePage],
  );

  // 初始化：字段 → 数据 → 列偏好；layout 阶段更新作用域引用并关闭弹窗，避免旧异步响应在提交与 effect 之间回填
  useLayoutEffect(() => {
    viewKeyRef.current = viewKey;
    scopeEpochRef.current += 1;
    listSeqRef.current += 1;
    setListError('');
    activeConfirmTokenRef.current = 0;
    setConfirmState(null);
    setConfirmValue('');
    setConfirmLoading(false);
    setFormOpen(false);
    setFormModel({});
    setFormErrors([]);
    setFormGeneralError('');
    setRecordId(0);
    setImportResult(null);
    setSubmitting(false);
    setSearchForm({});
    setSelected(new Set());
    setViewMode('table');
    setChartOptions([]);
    setHasCharts(false);
    setSort(null);
    setMetaState('loading');
    setMetaError('');
    clearAiListQuery(routePath);
    const prefs = loadColumnPrefs(routePath, userKey);
    setColumnOrder(prefs?.order ?? []);
    setColumnHidden(prefs?.hidden ?? []);
    setColumnFixed(prefs?.fixed ?? {});
    searchRef.current = {};

    let cancelled = false;
    void (async () => {
      if (getPageComponent(routePath)) return;
      try {
        await usePage.getState().loadFields();
        if (cancelled) return;
        const state = usePage.getState();
        if (!state.listFields.length && !state.addFields.length && !state.editFields.length) {
          setMetaState('unsupported');
          return;
        }
        setMetaState('ready');
        if (state.listFields.length) await loadData({});
        // 图表入口按数据出现：只有 `/charts` 有数据时才显示「图表」按钮
        void probeCharts();
      } catch (err) {
        if (cancelled) return;
        const apiError = err as ApiError;
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (apiError?.code === 404 || status === 404) setMetaState('notFound');
        else if (apiError?.code === 403 || status === 403) setMetaState('forbidden');
        else {
          setMetaState('failed');
          setMetaError((err as Error)?.message || t('加载失败'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routePath, userKey, scopeKey]);

  // AI 智能填充：合并到表单并打开弹窗
  useEffect(
    () =>
      subscribeAiFill((values) => {
        if (!values || !Object.keys(values).length) return false;
        setFormModel((prev) => ({ ...prev, ...values }));
        setFormMode('add');
        setFormErrors([]);
        setFormGeneralError('');
        setFormOpen(true);
        return true;
      }),
    [],
  );

  const allListFields = page.listFields;
  const appliedFields = useMemo(
    () => applyColumnPrefs(allListFields, columnOrder.length || columnHidden.length || Object.keys(columnFixed).length ? { order: columnOrder, hidden: columnHidden, fixed: columnFixed } : null),
    [allListFields, columnOrder, columnHidden, columnFixed],
  );
  const listFields = useMemo(() => visibleFields(appliedFields), [appliedFields]);

  const pkField = page.pkField || 'id';
  const treeField = useMemo(() => {
    if (page.preset?.treeBy === false) return undefined;
    if (typeof page.preset?.treeBy === 'string') return page.preset.treeBy;
    const explicit = asRecord(page.pageSetting).tree === true;
    const candidates = explicit ? [...allListFields, ...page.addFields, ...page.editFields] : allListFields;
    return detectTreeField(candidates, pkField);
  }, [page.preset, page.pageSetting, allListFields, page.addFields, page.editFields, pkField]);

  const treeRows = useMemo(
    () => (treeField ? buildTreeRows(page.tableData as Record<string, unknown>[], pkField, treeField) : []),
    [treeField, page.tableData, pkField],
  );

  // 展开按钮所在列：优先父字段列；父字段被列设置隐藏时退回名称列或首个可见列，保证树形仍可展开
  const treeToggleField = useMemo(() => {
    if (!treeField) return undefined;
    const names = listFields.map((field) => fieldNameOf(field));
    const parent = names.find((name) => name.toLowerCase() === treeField.toLowerCase());
    if (parent) return parent;
    const label = resolveTreeLabelField(treeRows as Record<string, unknown>[], pkField);
    return names.find((name) => name.toLowerCase() === label.toLowerCase()) ?? names[0];
  }, [treeField, listFields, treeRows, pkField]);

  // 父级选择需要完整树：列表分页只有当前页，这里单独拉取一次（不改动表格数据）
  const [treeSourceRows, setTreeSourceRows] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    if (!treeField) {
      setTreeSourceRows([]);
      return;
    }
    let cancelled = false;
    void silentApi.page
      .getList(routePath, buildListParams(pageScope, { extra: { pageSize: 500 } }))
      .then((res) => {
        if (!cancelled) setTreeSourceRows(Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : []);
      })
      .catch(() => {
        if (!cancelled) setTreeSourceRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [treeField, routePath, pageScope]);

  const formTreeRows = useMemo(
    () =>
      treeField
        ? buildTreeRows(treeSourceRows.length ? treeSourceRows : (page.tableData as Record<string, unknown>[]), pkField, treeField)
        : [],
    [treeField, treeSourceRows, page.tableData, pkField],
  );

  // 表单父级字段的树选择上下文：编辑时排除自身分支
  const formRecordKey = formMode === 'edit' ? String(getFieldValue(formModel as Record<string, unknown>, pkField) ?? '') : '';
  const formTree = useMemo<TreeSelectContext | undefined>(() => {
    if (!treeField || !formTreeRows.length) return undefined;
    return {
      rows: formTreeRows,
      keyField: pkField,
      parentField: treeField,
      labelField: resolveTreeLabelField(formTreeRows as Record<string, unknown>[], pkField),
      excludeKey: formRecordKey || undefined,
    };
  }, [treeField, formTreeRows, pkField, formRecordKey]);

  useEffect(() => {
    if (treeField && treeRows.length) setExpanded(collectExpandableKeys(treeRows, pkField));
  }, [treeField, treeRows, pkField]);

  const displayRows = useMemo(() => {
    if (!treeField) return (page.tableData as Record<string, unknown>[]).map((row) => ({ row, level: 0, hasChildren: false }));
    return flattenTreeRows(treeRows, expanded, pkField);
  }, [treeField, page.tableData, treeRows, expanded, pkField]);

  // 图表视图：加载并渲染
  const switchView = async (mode: 'table' | 'chart') => {
    setViewMode(toggleListView(mode));
  };

  /** 探测图表数据：挂载时调用一次，无数据则隐藏图表入口 */
  const probeCharts = useCallback(async () => {
    const seq = ++probeSeqRef.current;
    try {
      const data = await usePage.getState().loadChart();
      if (seq !== probeSeqRef.current) return;
      setHasCharts(normalizeChartList(data).length > 0);
    } catch {
      if (seq === probeSeqRef.current) setHasCharts(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usePage]);

  useEffect(() => {
    if (viewMode !== 'chart') return;
    let cancelled = false;
    usePage
      .getState()
      .loadChart()
      .then((data) => {
        if (!cancelled) setChartOptions(normalizeChartList(data));
      })
      .catch(() => setChartOptions([]));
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
      // 含地图系列时先注册离线中国地图，再渲染（GeoJSON 随包内置，不走网络）
      if (hasMapChart(option)) ensureChinaMap();
      chartInstances.current[index]?.dispose();
      const instance = echarts.init(el);
      instance.setOption(normalizeMapOption(option));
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
  const isDeletedRow = (row: Record<string, unknown>) => {
    const value = getFieldValue(row, 'deleted');
    return value === true || value === 1 || value === '1' || value === 'true';
  };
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

  /** 打开二次确认：绑定创建时的路由 + tenantId，并用唯一 token 限制异步回调 */
  const openConfirm = useCallback(
    (options: ConfirmOptions, action: (operation: ViewOperation, isActive: () => boolean) => void | Promise<void>) => {
      const operation = captureOperation();
      const token = ++confirmSeqRef.current;
      activeConfirmTokenRef.current = token;
      const isActive = () => activeConfirmTokenRef.current === token && isOperationCurrent(operation);
      setConfirmValue('');
      setConfirmLoading(false);
      setConfirmState({
        ...options,
        token,
        operation,
        action: async (current) => {
          if (!isActive() || !isOperationCurrent(current)) return;
          await action(current, isActive);
        },
      });
    },
    [captureOperation, isOperationCurrent],
  );

  // CRUD
  const openAdd = () => {
    setFormMode('add');
    setRecordId(0);
    // 新增表单支持用查询参数预填（如从租户列表「成员管理」带 tenantId 进入）
    setFormModel(applyQueryDefaults(page.addFields.length ? page.addFields : page.editFields, {}, location.search));
    setFormErrors([]);
    setFormGeneralError('');
    setFormOpen(true);
  };
  const openEdit = async (row: Record<string, unknown>) => {
    const operation = captureOperation();
    try {
      const id = getFieldValue(row, pkField) as string | number;
      const data = await usePage.getState().getDetail(id);
      // 切换租户/路由后旧详情响应不得回填到当前视图
      if (!isOperationCurrent(operation)) return;
      setFormMode('edit');
      setRecordId(Number(id) || 0);
      setFormModel({ ...(data as Record<string, unknown>) });
      setFormErrors([]);
      setFormGeneralError('');
      setFormOpen(true);
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      toast.error((err as Error)?.message || t('加载失败'));
    }
  };
  const openDetail = async (row: Record<string, unknown>) => {
    const operation = captureOperation();
    try {
      const id = getFieldValue(row, pkField) as string | number;
      const data = await usePage.getState().getDetail(id);
      if (!isOperationCurrent(operation)) return;
      setFormMode('detail');
      setRecordId(Number(id) || 0);
      setFormModel({ ...((data as Record<string, unknown>) ?? {}) });
      setFormOpen(true);
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      toast.error((err as Error)?.message || t('加载失败'));
    }
  };

  const doSubmit = async (keepOpen = false, override?: Record<string, unknown>) => {
    const operation = captureOperation();
    const model = override ?? formModel;
    setSubmitting(true);
    setFormErrors([]);
    setFormGeneralError('');
    try {
      const fields = formMode === 'edit'
        ? (page.editFields.length ? page.editFields : page.addFields)
        : (page.addFields.length ? page.addFields : page.editFields);
      // 控件输出字符串，提交前按字段类型规范化（数值/枚举/映射键），否则后端模型绑定失败
      const payload = buildSubmitData(fields, model, pkField, formMode === 'edit');
      if (formMode === 'edit') await usePage.getState().update(payload);
      else await usePage.getState().add(payload);
      if (!isOperationCurrent(operation)) return;
      toast.success(t('保存成功'));
      if (keepOpen) {
        setFormModel({});
      } else {
        setFormOpen(false);
      }
      loadData();
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      const apiError = err as ApiError;
      if (apiError?.fieldErrors?.length) setFormErrors(apiError.fieldErrors);
      setFormGeneralError(apiError?.message || t('保存失败请检查表单'));
    } finally {
      if (isOperationCurrent(operation)) setSubmitting(false);
    }
  };

  const removeRow = (row: Record<string, unknown>) => {
    const id = getFieldValue(row, pkField) as string | number;
    const label = getFieldValue(row, 'name') ?? getFieldValue(row, 'Name') ?? getFieldValue(row, 'title') ?? id;
    openConfirm(
      { title: t('确认删除'), message: `${t('确认删除')} ${label}？`, danger: true, confirmText: t('删除') },
      async (operation, isActive) => {
        await usePage.getState().remove(id);
        if (!isActive() || !isOperationCurrent(operation)) return;
        toast.success(t('删除成功'));
        loadData();
      },
    );
  };

  const restoreRow = async (row: Record<string, unknown>) => {
    const operation = captureOperation();
    const id = getFieldValue(row, pkField) as string | number;
    try {
      await usePage.getState().restore(id);
      if (!isOperationCurrent(operation)) return;
      toast.success(t('恢复成功'));
      loadData();
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const removeSelected = () => {
    if (!selected.size) return;
    // 捕获当时的选中键，确认后不再随选中集变化扩大删除范围
    const keys = [...selected];
    openConfirm(
      { title: t('删除选中'), message: t('确定删除选中的 {0} 条记录吗？', keys.length), danger: true, confirmText: t('删除') },
      async (operation, isActive) => {
        await usePage.getState().deleteSelect(keys);
        if (!isActive() || !isOperationCurrent(operation)) return;
        toast.success(t('删除成功'));
        setSelected(new Set());
        loadData();
      },
    );
  };

  /** 行内启用/停用成功：仅在同一视图作用域内提示并刷新 */
  const toggleEnableRow = (next: boolean) => {
    const operation = captureOperation();
    if (!isOperationCurrent(operation)) return;
    toast.success(next ? t('已启用') : t('已停用'));
    loadData();
  };

  /** 批量启用/停用（/enableSelect、/disableSelect）：确认后执行，成功后清空勾选并刷新 */
  const setEnabledSelected = (enable: boolean) => {
    if (!selected.size) return;
    // 捕获确认时的勾选集合，确认后不再随勾选变化扩大范围
    const keys = [...selected];
    openConfirm(
      {
        title: enable ? t('批量启用') : t('批量停用'),
        message: enable ? t('确定启用选中的 {0} 条记录吗？', keys.length) : t('确定停用选中的 {0} 条记录吗？', keys.length),
        confirmText: enable ? t('批量启用') : t('批量停用'),
      },
      async (operation, isActive) => {
        const res = await api.client.post<ApiResponse<unknown>>(`${routePath}/${enable ? 'enableSelect' : 'disableSelect'}`, { keys: keys.join(',') });
        const body = res?.data;
        if (body && typeof body.code === 'number' && body.code !== 0) throw new Error(body.message || t('操作失败'));
        if (!isActive() || !isOperationCurrent(operation)) return;
        toast.success(body?.message || (enable ? t('批量启用成功') : t('批量停用成功')));
        setSelected(new Set());
        loadData();
      },
    );
  };

  /** 导出：带鉴权下载 + 失败提示；沿用当前查询条件，导出结果与列表一致 */
  const exportFile = async (format: string) => {
    const operation = captureOperation();
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(buildListParams(pageScope, { search: searchRef.current }))) {
      if (value === null || value === undefined || value === '') continue;
      params.append(key, String(value));
    }
    const query = params.toString();
    const url = usePage.getState().getExportUrl(format) + (query ? `&${query}` : '');
    try {
      const token = api.tokenManager.getToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const contentType = res.headers.get('content-type') ?? '';
      const disposition = res.headers.get('content-disposition') ?? '';
      // Json 导出本身就是 application/json，只有缺少下载文件名时才按业务错误信封处理
      if (contentType.includes('application/json') && !/attachment/i.test(disposition)) {
        const body = (await res.json()) as { message?: string };
        throw new Error(body?.message || t('导出失败'));
      }
      const blob = await res.blob();
      if (!isOperationCurrent(operation)) return;
      const matched = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      const name = matched?.[1] ? decodeURIComponent(matched[1]) : `${page.entity?.name || 'data'}_${Date.now()}.${EXPORT_EXT[format] ?? 'dat'}`;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      URL.revokeObjectURL(link.href);
      if (isOperationCurrent(operation)) toast.success(t('导出成功'));
    } catch (err) {
      if (isOperationCurrent(operation)) toast.error((err as Error)?.message || t('导出失败'));
    }
  };

  /** 导入：单入口自动识别格式 */
  const doImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const operation = captureOperation();
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportResult(null);
    try {
      const res = await usePage.getState().importFile(file);
      if (!isOperationCurrent(operation)) return;
      const message = res?.message || t('导入成功');
      setImportResult({ ok: true, message, file: file.name, report: normalizeImportReport(res?.data) });
      toast.success(message);
      loadData();
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      const message = (err as Error)?.message || t('导入失败');
      setImportResult({ ok: false, message, file: file.name, report: normalizeImportReport(null) });
      toast.error(message);
    }
  };

  /** 下载失败行 Csv（带 BOM，便于 Excel 打开） */
  const downloadImportErrors = () => {
    const errors = importResult?.report.errors ?? [];
    if (!errors.length) return;
    const header = [t('行号'), t('来源'), t('原因')].map(csvCell).join(',');
    const lines = errors.map((item) => [item.row, item.sheet, item.message].map(csvCell).join(','));
    const blob = new Blob([`\uFEFF${[header, ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${importResult?.file.replace(/\.[^.]+$/, '') || 'import'}_errors.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  /** 开发操作：备份/还原/备份导出/清空 */
  const develop = async (act: 'Backup' | 'Restore' | 'BackupAndExport' | 'Clear', isActive?: () => boolean) => {
    const operation = captureOperation();
    const stillActive = () => isOperationCurrent(operation) && (!isActive || isActive());
    if (!stillActive()) return;
    try {
      if (act === 'BackupAndExport') {
        const res = await api.client.get(`${routePath}/Develop`, { params: { act }, responseType: 'blob' });
        if (!stillActive()) return;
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
      await api.client.get(`${routePath}/Develop`, { params: { act } });
      if (!stillActive()) return;
      toast.success(act === 'Clear' ? t('删除成功') : t('保存成功'));
      loadData();
    } catch (err) {
      if (!stillActive()) return;
      toast.error((err as Error)?.message || t('修改失败'));
    }
  };

  /** 元数据自定义按钮 */
  const runMetaAction = async (item: ToolbarItem, file?: File) => {
    const operation = captureOperation();
    try {
      const include = item.include?.length ? item.include : ['keys'];
      const payload: Record<string, unknown> = {};
      for (const field of include) {
        if (field.toLowerCase() === 'keys') payload.keys = [...selected].join(',');
        else if (field in searchRef.current) payload[field] = searchRef.current[field];
      }
      // 有路由租户作用域时剔除 TenantId 大小写变体并只保留唯一 tenantId；其他实体页保留原筛选
      const scopedPayload = buildListParams(pageScope, { search: payload });
      if (!isOperationCurrent(operation)) return;
      if (file) {
        const form = new FormData();
        form.append('file', file);
        for (const [key, value] of Object.entries(scopedPayload)) form.append(key, String(value ?? ''));
        const url = item.url || `${routePath}/${item.action ?? item.name}`;
        await api.client.request({ url, method: item.method || 'POST', data: form });
      } else if (item.kind === 'request') {
        const url = item.url || `${routePath}/${item.action ?? item.name}`;
        await api.client.request({ url, method: item.method || 'GET', params: scopedPayload });
      }
      if (!isOperationCurrent(operation)) return;
      toast.success(t('操作成功'));
      loadData();
    } catch (err) {
      if (!isOperationCurrent(operation)) return;
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const saveColumns = (prefs: ColumnPrefs) => {
    setColumnOrder(prefs.order);
    setColumnHidden(prefs.hidden);
    setColumnFixed(prefs.fixed ?? {});
    saveColumnPrefs(routePath, prefs, userKey);
    toast.success(t('保存成功'));
  };

  const resetColumns = () => {
    setColumnOrder([]);
    setColumnHidden([]);
    setColumnFixed({});
    clearColumnPrefs(routePath, userKey);
    toast.success(t('恢复默认'));
  };

  const toggleSort = (field: string) => {
    setSort((prev) => {
      if (!prev || prev.field !== field) return { field, desc: false };
      if (!prev.desc) return { field, desc: true };
      return null;
    });
  };

  useEffect(() => {
    if (metaState !== 'ready') return;
    usePage.getState().setPagination(1);
    loadData();
    // 排序变化时从第一页重新查询
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);

  // ── 分流：自定义页 / 配置页 / 状态页 ──
  if (CustomPage) return <CustomPage />;
  if (metaState === 'loading') return <LoadingPage label={t('正在加载页面与元数据…')} />;
  if (metaState === 'notFound') {
    // 菜单里存在的地址却没有 /meta，说明是接口型控制器：给说明页而不是 404
    const inMenu = !!useMenuStore.getState().findMenu(routePath);
    return inMenu ? (
      <UnsupportedPage reason="interfaceOnly" path={routePath} detail={t('接口返回 404：{0}', routePath)} />
    ) : (
      <NotFoundPage detail={t('接口返回 404：{0}', routePath)} />
    );
  }
  if (metaState === 'forbidden') return <ForbiddenPage />;
  if (metaState === 'failed') return <UnsupportedPage reason="loadFailed" path={routePath} detail={metaError} onRetry={() => window.location.reload()} />;
  if (metaState === 'unsupported') return <UnsupportedPage reason="noMeta" path={routePath} />;

  const isConfigPage = !page.listFields.length && (page.addFields.length > 0 || page.editFields.length > 0);
  if (isConfigPage) return <ConfigPage type={routePath} title={page.entity?.displayName || routePath} />;

  // 查看权限：菜单存在但无查看位时直接 403，不渲染空表
  const permissionMap = parsePermissionString(userInfo?.permission);
  const menuId = page.pageSetting?.menuId;
  const detailAllowed = userInfo?.isSystemAdmin ? true : hasPermissionAction(permissionMap, menuId, 1);
  if (detailAllowed === false) return <ForbiddenPage />;

  const totalPages = Math.max(1, Math.ceil(page.pagination.totalCount / Math.max(1, page.pagination.pageSize)));
  const hasSearch = Object.keys(searchRef.current).length > 0;
  const hasBusinessSearch = hasIndependentBusinessFilter(searchRef.current, { excludeTenant: isTenantMemberPage });
  // 租户成员页没有有效路由 tenantId 时不放行危险操作；其他实体页的 TenantId 仍算有效业务筛选
  const canDeleteAll = page.canDelete && hasBusinessSearch && (!isTenantMemberPage || !!pageScope.tenantId);
  // 导入属于写入动作：必须同时具备新增权限且页面不是只读（导出只读页仍可用）
  const canImportAction = page.canImport && page.canAdd && page.pageSetting?.isReadOnly !== true;
  const hasExportImportActions = page.canExport || canImportAction;
  // 导入导出统一收在「高级」菜单；没有任何可用动作时不摆空入口
  const hasAdvancedMenu = page.canExport || canImportAction || canDeleteAll || page.canDevelop;
  const fallbackTitle = page.entity?.displayName || routePath.split('/').filter(Boolean).pop() || '';
  const header = resolveListHeader(flatMenus, routePath, fallbackTitle);

  const doSearch = () => {
    const params = compact(searchForm);
    searchRef.current = params;
    setAiListQuery(routePath, params);
    usePage.getState().setPagination(1);
    loadData();
  };

  const resetSearch = () => {
    setSearchForm({});
    searchRef.current = {};
    clearAiListQuery(routePath);
    usePage.getState().setPagination(1);
    loadData();
  };

  const changePage = (pageIndex: number, pageSize?: number) => {
    usePage.getState().setPagination(pageIndex, pageSize ?? page.pagination.pageSize);
    loadData();
  };

  const batchActions = page.toolbar.filter((item) => item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys'));
  // 批量启停要求存在布尔型 Enable 列，且允许编辑、页面非只读
  const enableField = allListFields.find((field) => fieldNameOf(field).toLowerCase() === 'enable');
  const hasEnableField = !!enableField && isBooleanField(enableField.field) && page.canEdit && page.pageSetting?.isReadOnly !== true;
  // 行内启停：同样要求编辑权限与可写；字段自身只读时也禁用
  const canToggleEnable = hasEnableField && enableField?.field.readOnly !== true;
  const enableExtras: CellRenderExtras = {
    type: routePath,
    idField: pkField,
    canToggle: canToggleEnable,
    onChanged: (next) => toggleEnableRow(next),
    onToggleError: (message) => toast.error(message || t('操作失败')),
  };

  const renderCell = (row: Record<string, unknown>, mapping: FieldMapping) => {
    const renderer = getCellRenderer(asRecord(mapping.field).view as string | undefined);
    if (renderer) {
      return renderer({
        mapping,
        row,
        value: preferredValue(mapping, row),
        extras: { type: routePath, fields: listFields, rows: page.tableData, pkField },
      });
    }
    return <CellValue mapping={mapping} row={row} audit={auditMode} extras={{ ...enableExtras, recordKey: getFieldValue(row, pkField) }} />;
  };

  return (
    <div className="space-y-3" data-testid="entity-page">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2" data-testid="list-page-header">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="truncate text-lg font-semibold" title={header.title} data-testid="list-page-title">
            {header.title}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t('共 {0} 条', page.pagination.totalCount)}
            {page.pageSetting?.isReadOnly ? ` · ${t('只读')}` : ''}
            {treeField ? ` · ${t('树形')}` : ''}
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-col items-stretch gap-1 sm:w-auto sm:items-end">
          {header.remark && (
            <p
              className="max-w-full truncate text-xs text-muted-foreground sm:max-w-[60vw]"
              title={header.remark}
              data-testid="list-page-remark"
            >
              {header.remark}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ColumnSetting fields={allListFields} order={columnOrder} hidden={columnHidden} fixed={columnFixed} onSave={saveColumns} onReset={resetColumns} />
            {hasCharts ? (
              <Button variant="outline" size="sm" onClick={() => void switchView(viewMode)} data-testid="chart-toggle">
                {viewMode === 'table' ? t('图表') : t('表格')}
              </Button>
            ) : null}
            <Button variant="ghost" size="icon" onClick={() => loadData()} title={t('刷新')}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {page.searchFields.length > 0 && (
        <SearchBar
          fields={page.searchFields}
          values={searchForm}
          onChange={(name, value) => setSearchForm((prev) => ({ ...prev, [name]: value }))}
          onSearch={doSearch}
          onReset={resetSearch}
          loading={page.loading}
        />
      )}

      {listError && (
        <div
          role="alert"
          data-testid="list-error"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {listError}
        </div>
      )}

      {/* 工具栏 */}
      <div className="flex flex-wrap items-center gap-2">
        {page.canAdd && !page.pageSetting?.isReadOnly && (
          <Button size="sm" data-testid="add-button" onClick={openAdd}>
            <Plus className="mr-1 h-3.5 w-3.5" />{t('新增')}
          </Button>
        )}

        {/* 后端声明的自定义按钮（非批量） */}
        {page.toolbar.filter((item) => !batchActions.includes(item)).map((item) => {
          if (item.kind === 'custom') {
            const Renderer = getToolbarRenderer(item.renderer);
            if (Renderer) {
              return <Renderer key={item.name} item={item} selected={[...selected]} run={() => void runMetaAction(item)} />;
            }
            return (
              <Button key={item.name} variant="outline" size="sm" onClick={() => void runMetaAction(item)}>
                {item.displayName || item.name}
              </Button>
            );
          }
          if (item.kind === 'link') {
            return (
              <Button key={item.name} variant="outline" size="sm" asChild>
                <a href={item.url ?? '#'} target={item.target || '_self'} rel="noopener noreferrer">{item.displayName || item.name}</a>
              </Button>
            );
          }
          if (item.kind === 'upload') {
            return (
              <Button
                key={item.name}
                variant="outline"
                size="sm"
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = item.accept ?? '';
                  input.onchange = () => {
                    const file = input.files?.[0];
                    if (file) void runMetaAction(item, file);
                  };
                  input.click();
                }}
              >
                <Upload className="mr-1 h-3.5 w-3.5" />{item.displayName || item.name}
              </Button>
            );
          }
          return (
            <Button
              key={item.name}
              variant="outline"
              size="sm"
              onClick={() => {
                if (item.confirm && !window.confirm(item.confirm)) return;
                void runMetaAction(item);
              }}
            >
              {item.displayName || item.name}
            </Button>
          );
        })}

        <div className="flex-1" />

        {/* 高级菜单：导入导出唯一入口 → 删除全部 → 开发 */}
        {hasAdvancedMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" data-testid="advanced-menu-trigger">
                {t('高级')} <ChevronDown className="ml-1 h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {page.canExport && EXPORT_FORMATS.map((format) => (
                <DropdownMenuItem key={format.key} onClick={() => void exportFile(format.key)}>
                  <Download className="mr-2 h-3.5 w-3.5" />{t(format.label)}
                </DropdownMenuItem>
              ))}
              {canImportAction && (
                <DropdownMenuItem onClick={() => importRef.current?.click()}>
                  <Upload className="mr-2 h-3.5 w-3.5" />{t('导入')}
                </DropdownMenuItem>
              )}
              {canDeleteAll && (
                <>
                  {hasExportImportActions && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => {
                      // 确认时使用的筛选条件在这里固化，切换租户后不得重新计算或扩大范围
                      const params = buildListParams(pageScope, { search: searchRef.current });
                      const businessSearch = hasIndependentBusinessFilter(searchRef.current, { excludeTenant: isTenantMemberPage });
                      const routeScopeValid = !isTenantMemberPage || !!pageScope.tenantId;
                      if (!businessSearch || !routeScopeValid) return;
                      openConfirm(
                        { title: t('删除全部'), message: t('确定删除当前筛选条件下的全部数据吗？'), danger: true, confirmText: t('删除') },
                        async (operation, isActive) => {
                          if (!businessSearch || !routeScopeValid || !isActive() || !isOperationCurrent(operation)) return;
                          await usePage.getState().deleteAll(params);
                          if (!isActive() || !isOperationCurrent(operation)) return;
                          toast.success(t('删除成功'));
                          loadData();
                        },
                      );
                    }}
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />{t('删除全部')}
                  </DropdownMenuItem>
                </>
              )}
              {page.canDevelop && (
                <>
                  {(hasExportImportActions || canDeleteAll) && <DropdownMenuSeparator />}
                  <DropdownMenuItem onClick={() => void develop('Backup')}>{t('备份')}</DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      openConfirm(
                        { title: t('还原数据'), message: t('确定使用备份还原数据表吗？当前数据会被覆盖。'), danger: true, confirmText: t('还原') },
                        async (_operation, isActive) => develop('Restore', isActive),
                      )
                    }
                  >
                    {t('还原')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void develop('BackupAndExport')}>{t('备份导出')}</DropdownMenuItem>
                  {!hasSearch && (
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={() =>
                        openConfirm(
                          {
                            title: t('清空数据表'),
                            message: t('确定清空数据表全部数据吗？此操作不可恢复！'),
                            requireText: 'DELETE',
                            danger: true,
                            confirmText: t('清空'),
                          },
                          async (_operation, isActive) => develop('Clear', isActive),
                        )
                      }
                    >
                      <Wrench className="mr-2 h-3.5 w-3.5" />{t('清空数据表')}
                    </DropdownMenuItem>
                  )}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <input
          ref={importRef}
          type="file"
          accept=".xlsx,.xls,.csv,.json,.xml,.zip"
          className="hidden"
          onChange={(e) => void doImport(e)}
          data-testid="import-input"
        />
      </div>

      {/* 导入结果（C-07：汇总 + 逐行失败明细） */}
      <Dialog open={!!importResult} onOpenChange={(open) => !open && setImportResult(null)}>
        <DialogContent className="max-w-2xl" data-testid="import-result">
          <DialogHeader>
            <DialogTitle>{t('导入结果')}</DialogTitle>
          </DialogHeader>
          {importResult ? (
            <div className="space-y-3">
              <p className="break-all text-xs text-muted-foreground">{importResult.file}</p>
              {importResult.ok ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { label: t('总计'), value: importResult.report.total, tone: '' },
                      { label: t('成功'), value: importResult.report.success, tone: 'text-emerald-600 dark:text-emerald-400' },
                      { label: t('无效'), value: importResult.report.invalid, tone: 'text-amber-600 dark:text-amber-400' },
                      { label: t('失败'), value: importResult.report.failed, tone: 'text-destructive' },
                    ].map((item) => (
                      <div key={item.label} className="rounded-md border bg-muted/30 px-3 py-2">
                        <p className="text-xs text-muted-foreground">{item.label}</p>
                        <p className={`text-xl font-semibold leading-tight ${item.tone}`}>{item.value}</p>
                      </div>
                    ))}
                  </div>
                  <div
                    className={
                      importResult.report.failed
                        ? 'rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-300'
                        : 'rounded-md border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    {importResult.message}
                  </div>
                  {importResult.report.errors.length ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium">{t('失败明细（{0} 行）', importResult.report.errors.length)}</span>
                        <Button variant="outline" size="sm" onClick={downloadImportErrors} data-testid="import-errors-download">
                          <Download className="mr-1 h-3.5 w-3.5" />{t('下载失败行 CSV')}
                        </Button>
                      </div>
                      <div className="max-h-56 overflow-auto rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-20 text-center">{t('行号')}</TableHead>
                              <TableHead className="w-40">{t('来源')}</TableHead>
                              <TableHead>{t('原因')}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {importResult.report.errors.map((item, index) => (
                              <TableRow key={`${item.row}-${index}`}>
                                <TableCell className="text-center tabular-nums">
                                  {item.row > 0 ? item.row : t('批次')}
                                </TableCell>
                                <TableCell className="max-w-40 truncate text-xs text-muted-foreground" title={item.sheet}>
                                  {item.sheet || '-'}
                                </TableCell>
                                <TableCell className="text-xs">{item.message || '-'}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('没有失败行。')}</p>
                  )}
                </>
              ) : (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {importResult.message}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setImportResult(null)}>{t('关闭')}</Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* 批量条 */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm" data-testid="batch-bar">
          <span className="font-medium">{t('已选择 {0} 项', selected.size)}</span>
          {page.canEdit && hasEnableField && <Button variant="outline" size="sm" onClick={() => void setEnabledSelected(true)}>{t('批量启用')}</Button>}
          {page.canEdit && hasEnableField && <Button variant="outline" size="sm" onClick={() => void setEnabledSelected(false)}>{t('批量停用')}</Button>}
          {batchActions.map((item) => {
            const Renderer = getToolbarRenderer(item.renderer);
            if (item.kind === 'custom' && Renderer) {
              return <Renderer key={item.name} item={item} selected={[...selected]} run={() => void runMetaAction(item)} />;
            }
            if (item.kind === 'link') {
              const href = item.url
                ? `${item.url}${item.appendQuery ? `${item.url.includes('?') ? '&' : '?'}keys=${encodeURIComponent([...selected].join(','))}` : ''}`
                : '#';
              return (
                <Button key={item.name} variant="outline" size="sm" asChild>
                  <a href={href} target={item.target || '_self'} rel="noopener noreferrer">{item.displayName || item.name}</a>
                </Button>
              );
            }
            return (
              <Button key={item.name} variant="outline" size="sm" onClick={() => void runMetaAction(item)}>
                {item.displayName || item.name}
              </Button>
            );
          })}
          {page.canDelete && (
            <Button variant="destructive" size="sm" className="bg-destructive text-white hover:bg-destructive/90" onClick={removeSelected}>
              <Trash2 className="mr-1 h-3.5 w-3.5" />{t('删除选中')}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>{t('取消选择')}</Button>
        </div>
      )}

      {/* 表格视图 */}
      {viewMode === 'table' && (
        <>
          {page.loading && !displayRows.length ? (
            <LoadingPage label={t('正在加载数据…')} />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              {/* min-w-max：列按内容宽度铺开并横向滚动，避免窄屏把「角色组」等表头压成竖排 */}
              <Table data-testid="data-table" className="min-w-max">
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
                    {listFields.map((field) => {
                      const name = fieldNameOf(field);
                      const fixed = field.field.fixed;
                      // 声明了列宽区间的列切到 auto 列宽（内容撑开、上限省略），未声明的列保持原定宽
                      const hint = columnWidthHint(resolveColumnWidthRange(field.field));
                      return (
                        <TableHead
                          key={name}
                          style={{
                            width: Object.keys(hint).length ? 'auto' : resolveColumnWidth(field.field),
                            minWidth: hint.minWidth ?? resolveColumnWidth(field.field),
                            maxWidth: hint.maxWidth,
                            textAlign: resolveColumnAlign(field.field),
                          }}
                          title={field.field.headerTitle}
                          className={fixed === 'left' ? 'sticky left-10 z-10 bg-card' : fixed === 'right' ? 'sticky right-32 z-10 bg-card' : undefined}
                        >
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 hover:text-foreground"
                            onClick={() => toggleSort(name)}
                            title={field.field.description}
                          >
                            {field.field.header ?? field.field.displayName ?? name}
                            {sort?.field === name ? (sort.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />) : null}
                          </button>
                        </TableHead>
                      );
                    })}
                    <TableHead className="sticky right-0 z-10 bg-card text-right">{t('操作')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayRows.map(({ row, level, hasChildren }) => {
                    const key = keyOf(row);
                    return (
                      <TableRow
                        key={key || Math.random().toString(36)}
                        data-state={selected.has(key) ? 'selected' : undefined}
                        className={rowClassNameOf(listFields, row)}
                        onDoubleClick={() => {
                          if (page.pageSetting?.enableTableDoubleClick !== true) return;
                          if (page.canEdit) void openEdit(row);
                          else void openDetail(row);
                        }}
                      >
                        {page.pageSetting?.enableSelect !== false && (
                          <TableCell>
                            <Checkbox checked={selected.has(key)} onCheckedChange={() => toggleSelect(key)} aria-label={t('选择')} />
                          </TableCell>
                        )}
                        {listFields.map((field) => {
                          const name = fieldNameOf(field);
                          const fixed = field.field.fixed;
                          return (
                            <TableCell
                              key={name}
                              style={{ textAlign: resolveColumnAlign(field.field) }}
                              className={fixed === 'left' ? 'sticky left-10 z-10 bg-card' : fixed === 'right' ? 'sticky right-32 z-10 bg-card' : undefined}
                            >
                              <span className="inline-flex items-center gap-1">
                                {treeToggleField && name.toLowerCase() === treeToggleField.toLowerCase() && (
                                  hasChildren ? (
                                    <button
                                      type="button"
                                      data-testid="tree-toggle"
                                      className="text-muted-foreground"
                                      onClick={() =>
                                        setExpanded((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(key)) next.delete(key);
                                          else next.add(key);
                                          return next;
                                        })
                                      }
                                    >
                                      {expanded.has(key) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                    </button>
                                  ) : <span className="inline-block w-3.5" />
                                )}
                                <span style={level && name.toLowerCase() !== (treeField ?? '').toLowerCase() ? { paddingLeft: 0 } : undefined}>
                                  {level > 0 && name.toLowerCase() !== (treeField ?? '').toLowerCase() ? (
                                    <span className="inline-block" style={{ width: level * 16 }} />
                                  ) : null}
                                  {renderCell(row, field)}
                                </span>
                              </span>
                            </TableCell>
                          );
                        })}
                        <TableCell className="sticky right-0 z-10 bg-card text-right">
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
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" title={t('更多')}>
                                  <ChevronDown className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => void openDetail(row)}>
                                  <Eye className="mr-2 h-3.5 w-3.5" />{t('查看')}
                                </DropdownMenuItem>
                                {page.canEdit && (
                                  <DropdownMenuItem onClick={() => void openEdit(row)}>
                                    <Pencil className="mr-2 h-3.5 w-3.5" />{t('编辑')}
                                  </DropdownMenuItem>
                                )}
                                {page.canDelete && isDeletedRow(row) && (
                                  <DropdownMenuItem onClick={() => void restoreRow(row)}>
                                    <RotateCcw className="mr-2 h-3.5 w-3.5" />{t('恢复')}
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {!displayRows.length && (
                    <TableRow>
                      <TableCell colSpan={listFields.length + 2}>
                        <EmptyState
                          title={hasSearch ? t('没有匹配的记录') : t('暂无数据')}
                          description={hasSearch ? t('试试清空筛选条件。') : t('可以新增第一条记录。')}
                          action={
                            <div className="flex gap-2">
                              {hasSearch ? <Button variant="outline" size="sm" onClick={resetSearch}>{t('清空筛选')}</Button> : null}
                              {page.canAdd ? <Button size="sm" onClick={openAdd}><Plus className="mr-1 h-3.5 w-3.5" />{t('新增')}</Button> : null}
                            </div>
                          }
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                {page.statData && (
                  <TableFooter>
                    <TableRow>
                      {page.pageSetting?.enableSelect !== false && <TableCell />}
                      {listFields.map((field) => (
                        <TableCell key={fieldNameOf(field)} className="font-semibold" style={{ textAlign: resolveColumnAlign(field.field) }}>
                          {formatStatValue(field, getFieldValue(page.statData, field.field.name))}
                        </TableCell>
                      ))}
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}

          {/* 分页 */}
          {treeField ? null : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>{t('共 {0} 条', page.pagination.totalCount)}</span>
              <div className="flex items-center gap-2">
                <select
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                  value={String(page.pagination.pageSize)}
                  onChange={(e) => changePage(1, Number(e.target.value))}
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
          )}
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
            <EmptyState title={t('暂无图表')} description={t('后端未提供图表配置。')} />
          )}
        </div>
      )}

      {/* 新增/编辑/详情 */}
      <FormPanel
        open={formOpen}
        mode={formMode}
        title={formMode === 'add' ? t('新建记录') : formMode === 'edit' ? t('编辑记录') : t('记录详情')}
        description={formMode === 'add' ? t('填写新记录信息') : formMode === 'edit' ? t('修改记录信息') : t('查看记录详细信息')}
        fields={formMode === 'add' ? page.addFields : formMode === 'edit' ? page.editFields : page.detailFields}
        model={formModel}
        onChange={setFormModel}
        onSubmit={(next) => void doSubmit(false, next)}
        onSubmitContinue={formMode === 'add' ? (next) => void doSubmit(true, next) : undefined}
        onClose={() => setFormOpen(false)}
        submitting={submitting}
        fieldErrors={formErrors}
        generalError={formGeneralError}
        type={routePath}
        recordId={recordId}
        tree={formTree}
      />

      {/* 二次确认 */}
      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title ?? ''}
        description={confirmState?.message}
        confirmText={confirmState?.confirmText}
        danger={confirmState?.danger}
        requireText={confirmState?.requireText}
        confirmValue={confirmValue}
        onConfirmValueChange={setConfirmValue}
        loading={confirmLoading}
        onCancel={() => {
          activeConfirmTokenRef.current = 0;
          setConfirmState(null);
          setConfirmValue('');
          setConfirmLoading(false);
        }}
        onConfirm={async () => {
          const active = confirmState;
          const stillActive = () =>
            !!active && activeConfirmTokenRef.current === active.token && isOperationCurrent(active.operation);
          // 最终执行前复核：确认已取消、被新确认替换或作用域变化时，禁止旧操作继续回调
          if (!active || !stillActive()) {
            if (active && activeConfirmTokenRef.current === active.token) {
              activeConfirmTokenRef.current = 0;
              setConfirmState(null);
              setConfirmValue('');
              setConfirmLoading(false);
            }
            return;
          }
          setConfirmLoading(true);
          try {
            await active.action(active.operation, stillActive);
            if (stillActive()) {
              setConfirmLoading(false);
              activeConfirmTokenRef.current = 0;
              setConfirmState(null);
              setConfirmValue('');
            }
          } catch (err) {
            if (stillActive()) {
              setConfirmLoading(false);
              toast.error((err as Error)?.message || t('操作失败'));
            }
          }
        }}
      />
    </div>
  );
}
