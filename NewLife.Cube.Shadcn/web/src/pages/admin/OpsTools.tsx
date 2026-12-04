/**
 * 运维工具（H-06）
 *
 * 数据库 / 模型 / 值集 / 定时作业 / 工作台部件 / 通知发送，六个 Tab 全部对接现有接口：
 * `/api/Admin/Db*`、`/api/Admin/Lov`、`/api/Cube/CronJob`、`/api/Cube/Widget`、`/api/Admin/NotificationSend/*`。
 * 表格按返回字段动态出列，不做硬编码实体模型。
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Database, ExternalLink, Loader2, RefreshCw, Send } from 'lucide-react';
import { asRecord, getFieldValue } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

/** 行数据 */
type Row = Record<string, unknown>;

/** 读取列表接口（兼容数组与 {data} 信封） */
async function readList(url: string, params?: Record<string, unknown>): Promise<Row[]> {
  const res = await api.client.get(url, { params });
  const body = res.data as unknown;
  if (Array.isArray(body)) return body as Row[];
  const data = asRecord(body).data;
  if (Array.isArray(data)) return data as Row[];
  return [];
}

/** 动态列：取前 6 个标量字段 */
function columnsOf(rows: Row[]): string[] {
  const first = rows[0];
  if (!first) return [];
  return Object.keys(first)
    .filter((key) => {
      const value = first[key];
      return value === null || typeof value !== 'object';
    })
    .slice(0, 6);
}

/** 值文本 */
function textOf(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? '✓' : '✗';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** 通用表格 */
function SimpleTable({ rows, loading, error, onRetry, actions }: {
  rows: Row[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  actions?: (row: Row) => React.ReactNode;
}) {
  const t = useT();
  if (loading) return <LoadingPage label={t('正在加载…')} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows.length) return <EmptyState title={t('暂无数据')} />;
  const columns = columnsOf(rows);
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => <TableHead key={column}>{column}</TableHead>)}
            {actions ? <TableHead className="text-right">{t('操作')}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={String(getFieldValue(row, 'id') ?? getFieldValue(row, 'name') ?? index)}>
              {columns.map((column) => (
                <TableCell key={column} className="max-w-72 truncate text-xs" title={textOf(row[column])}>
                  {textOf(row[column])}
                </TableCell>
              ))}
              {actions ? <TableCell className="text-right">{actions(row)}</TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function OpsTools() {
  const t = useT();
  const navigate = useNavigate();
  const [tab, setTab] = useState('db');

  // 数据库
  const [databases, setDatabases] = useState<Row[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState('');
  const [dbName, setDbName] = useState('');
  const [entities, setEntities] = useState<Row[]>([]);
  const [entityLoading, setEntityLoading] = useState(false);
  const [entityError, setEntityError] = useState('');

  // 值集
  const [lovs, setLovs] = useState<Row[]>([]);
  const [lovLoading, setLovLoading] = useState(false);
  const [lovError, setLovError] = useState('');

  // 定时作业
  const [jobs, setJobs] = useState<Row[]>([]);
  const [jobLoading, setJobLoading] = useState(false);
  const [jobError, setJobError] = useState('');

  // 工作台部件
  const [widgets, setWidgets] = useState<Row[]>([]);
  const [widgetLoading, setWidgetLoading] = useState(false);
  const [widgetError, setWidgetError] = useState('');

  // 通知发送
  const [templates, setTemplates] = useState<Row[]>([]);
  const [form, setForm] = useState({ title: '', content: '', userIds: '', category: 'System', level: 'Info' });
  const [sending, setSending] = useState(false);

  const guard = useCallback(async <T,>(loader: () => Promise<T>, setLoading: (v: boolean) => void, setError: (v: string) => void) => {
    setLoading(true);
    setError('');
    try {
      return await loader();
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
      return undefined as unknown as T;
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadDatabases = useCallback(async () => {
    const list = await guard(() => readList('/Admin/Db'), setDbLoading, setDbError);
    if (list) {
      setDatabases(list);
      if (!dbName && list.length) setDbName(String(getFieldValue(list[0]!, 'name') ?? ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guard]);

  const loadEntities = useCallback(async (name: string) => {
    if (!name) return;
    const list = await guard(() => readList('/Admin/Db/entities', { name }), setEntityLoading, setEntityError);
    if (list) setEntities(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guard]);

  const loadLovs = useCallback(async () => {
    const list = await guard(() => readList('/Admin/Lov'), setLovLoading, setLovError);
    if (list) setLovs(list);
  }, [guard]);

  const loadJobs = useCallback(async () => {
    const list = await guard(() => readList('/Cube/CronJob', { pageIndex: 1, pageSize: 50 }), setJobLoading, setJobError);
    if (list) setJobs(list);
  }, [guard]);

  const loadWidgets = useCallback(async () => {
    setWidgetLoading(true);
    setWidgetError('');
    try {
      const res = await api.client.get('/Cube/Widget');
      // 该动作返回 { widgets, groupOrder, groupItems }，不是数组
      const body = res.data as { data?: { widgets?: Row[] } } | undefined;
      setWidgets(body?.data?.widgets ?? []);
    } catch (err) {
      setWidgetError((err as Error)?.message || t('加载失败'));
      setWidgets([]);
    } finally {
      setWidgetLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (tab === 'db') void loadDatabases();
    if (tab === 'lov') void loadLovs();
    if (tab === 'cron') void loadJobs();
    if (tab === 'widget') void loadWidgets();
    if (tab === 'notify') {
      readList('/Admin/NotificationSend/Templates').then(setTemplates).catch(() => setTemplates([]));
    }
  }, [tab, loadDatabases, loadLovs, loadJobs, loadWidgets]);

  useEffect(() => {
    if (tab === 'model') void loadEntities(dbName);
  }, [tab, dbName, loadEntities]);

  const backup = async (row: Row) => {
    const name = String(getFieldValue(row, 'name') ?? '');
    try {
      await api.client.post('/Admin/Db/Backup', null, { params: { name } });
      toast.success(t('备份已开始'));
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
    }
  };

  const toggleWidget = async (row: Row, enable: boolean) => {
    const name = String(getFieldValue(row, 'name') ?? '');
    try {
      await api.client.post('/Cube/Widget/Enable', null, { params: { name, enable } });
      toast.success(t('保存成功'));
      await loadWidgets();
    } catch (err) {
      toast.error((err as Error)?.message || t('保存失败'));
    }
  };

  const sendNotify = async () => {
    if (!form.title.trim()) {
      toast.error(t('请输入标题'));
      return;
    }
    setSending(true);
    try {
      await api.client.post('/Admin/NotificationSend/Send', {
        title: form.title,
        content: form.content,
        userIds: form.userIds.split(',').map((item) => Number(item.trim())).filter((id) => id > 0),
        channels: ['InApp'],
        category: form.category,
        level: form.level,
      });
      toast.success(t('发送成功'));
      setForm({ title: '', content: '', userIds: '', category: form.category, level: form.level });
    } catch (err) {
      toast.error((err as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="ops-tools">
      <div>
        <h1 className="text-lg font-semibold">{t('运维工具')}</h1>
        <p className="text-xs text-muted-foreground">{t('数据库、模型、值集、定时作业、工作台部件与通知发送；均使用现有接口。')}</p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="db">{t('数据库')}</TabsTrigger>
          <TabsTrigger value="model">{t('模型')}</TabsTrigger>
          <TabsTrigger value="lov">{t('值集')}</TabsTrigger>
          <TabsTrigger value="cron">{t('定时作业')}</TabsTrigger>
          <TabsTrigger value="widget">{t('工作台部件')}</TabsTrigger>
          <TabsTrigger value="notify">{t('通知发送')}</TabsTrigger>
        </TabsList>

        <TabsContent value="db">
          <div className="mb-2 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => void loadDatabases()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('刷新')}
            </Button>
          </div>
          <SimpleTable
            rows={databases}
            loading={dbLoading}
            error={dbError}
            onRetry={() => void loadDatabases()}
            actions={(row) => (
              <Button variant="outline" size="sm" onClick={() => void backup(row)}>
                <Database className="mr-1 h-3.5 w-3.5" />{t('备份')}
              </Button>
            )}
          />
        </TabsContent>

        <TabsContent value="model">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t('数据库连接名')}</Label>
              <Input value={dbName} onChange={(event) => setDbName(event.target.value)} className="w-48" list="ops-db-names" />
              <datalist id="ops-db-names">
                {databases.map((item, index) => (
                  <option key={index} value={String(getFieldValue(item, 'name') ?? '')} />
                ))}
              </datalist>
            </div>
            <Button size="sm" onClick={() => void loadEntities(dbName)}>{t('查询实体')}</Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/Admin/Db')}>
              {t('打开数据库页')}<ExternalLink className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          <SimpleTable rows={entities} loading={entityLoading} error={entityError} onRetry={() => void loadEntities(dbName)} />
        </TabsContent>

        <TabsContent value="lov">
          <SimpleTable rows={lovs} loading={lovLoading} error={lovError} onRetry={() => void loadLovs()} />
        </TabsContent>

        <TabsContent value="cron">
          <div className="mb-2 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => void loadJobs()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('刷新')}
            </Button>
            <Button variant="outline" size="sm" className="ml-2" onClick={() => navigate('/Cube/CronJob')}>
              {t('完整页面')}<ExternalLink className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          <SimpleTable rows={jobs} loading={jobLoading} error={jobError} onRetry={() => void loadJobs()} />
        </TabsContent>

        <TabsContent value="widget">
          <div className="mb-2 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => void loadWidgets()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />{t('刷新')}
            </Button>
            <Button variant="outline" size="sm" className="ml-2" onClick={() => navigate('/Cube/Widget')}>
              {t('完整页面')}<ExternalLink className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          <SimpleTable
            rows={widgets}
            loading={widgetLoading}
            error={widgetError}
            onRetry={() => void loadWidgets()}
            actions={(row) => (
              <Switch
                checked={getFieldValue(row, 'enable') !== false}
                onCheckedChange={(checked) => void toggleWidget(row, checked)}
                aria-label={String(getFieldValue(row, 'name') ?? 'widget')}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="notify">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-2 rounded-lg border bg-card p-4">
              <h2 className="text-sm font-semibold">{t('发送站内信')}</h2>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{t('用户编号（逗号分隔，空为全体）')}</Label>
                <Input value={form.userIds} onChange={(event) => setForm((prev) => ({ ...prev, userIds: event.target.value }))} placeholder="1,2,3" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{t('标题')}</Label>
                <Input value={form.title} onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{t('内容')}</Label>
                <textarea
                  className="min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
                  value={form.content}
                  onChange={(event) => setForm((prev) => ({ ...prev, content: event.target.value }))}
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('分类')}</Label>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={form.category}
                    onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
                  >
                    {['System', 'Business', 'Security', 'Task', 'Marketing'].map((item) => <option key={item} value={item}>{t(item)}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('级别')}</Label>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={form.level}
                    onChange={(event) => setForm((prev) => ({ ...prev, level: event.target.value }))}
                  >
                    {['Info', 'Success', 'Warning', 'Error', 'Urgent'].map((item) => <option key={item} value={item}>{t(item)}</option>)}
                  </select>
                </div>
                <Button size="sm" className="ml-auto" disabled={sending} onClick={() => void sendNotify()} data-testid="notify-send">
                  {sending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                  {t('发送')}
                </Button>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border bg-card p-4">
              <h2 className="text-sm font-semibold">{t('通知模板')}</h2>
              <SimpleTable rows={templates} loading={false} error="" onRetry={() => undefined} />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
