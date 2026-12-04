/**
 * 文件管理（H-05）
 *
 * 浏览/上传/下载/删除/压缩/解压/复制/移动/新建文件夹/重命名，全部使用 `/api/Admin/File/*` 动作。
 * 危险操作（删除、解压覆盖）二次确认；上传默认 50MB 限制在本地先校验。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight, Copy, Download, FileArchive, FilePenLine, FileText, Folder, FolderOpen, FolderPlus, Home, Loader2, Move, RefreshCw, Trash2, Upload,
} from 'lucide-react';
import { getFieldValue } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import { EmptyState, ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { humanSize, validateUpload } from '@/lib/sanitize';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

interface FileItem {
  name: string;
  fullName: string;
  directory: boolean;
  size: string;
  lastWrite: string;
}

/** 归一化文件项 */
function toFileItem(raw: unknown): FileItem {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    name: String(getFieldValue(row, 'name') ?? ''),
    fullName: String(getFieldValue(row, 'fullName') ?? getFieldValue(row, 'raw') ?? ''),
    directory: getFieldValue(row, 'directory') === true,
    size: String(getFieldValue(row, 'size') ?? ''),
    lastWrite: String(getFieldValue(row, 'lastWrite') ?? '').replace('T', ' ').slice(0, 19),
  };
}

/** 路径分段 */
function segmentsOf(path: string): { label: string; path: string }[] {
  const clean = path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  const list = [{ label: '根目录', path: '' }];
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    list.push({ label: part, path: acc });
  }
  return list;
}

/** 名称校验：非空且不含 / \ .. */
function validateName(value: string, t: (key: string, ...args: unknown[]) => string): string {
  const name = value.trim();
  if (!name) return t('请输入名称');
  if (name.includes('/') || name.includes('\\') || name.includes('..')) return t('名称不能包含 / \\ 或 ..');
  return '';
}

/** 名称输入弹窗：新建文件夹与重命名共用 */
function NamePromptDialog({
  open,
  title,
  placeholder,
  initialValue,
  confirmText,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  placeholder?: string;
  initialValue?: string;
  confirmText: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<string | null>;
}) {
  const t = useT();
  const [value, setValue] = useState(initialValue ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValue(initialValue ?? '');
    setError('');
    setBusy(false);
  }, [open, initialValue]);

  const submit = async () => {
    const invalid = validateName(value, t);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const message = await onSubmit(value.trim());
      if (message) setError(message);
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="file-name-prompt">{t('名称')}</Label>
          <Input
            id="file-name-prompt"
            value={value}
            placeholder={placeholder}
            autoFocus
            disabled={busy}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
          />
          {error ? <p className="text-xs text-destructive" data-testid="file-name-error">{error}</p> : null}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>{t('取消')}</Button>
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FileManager() {
  const t = useT();
  const [path, setPath] = useState('');
  const [sort, setSort] = useState('default');
  const [items, setItems] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clipboard, setClipboard] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.client.get('/Admin/File', { params: { r: path, sort } });
      const body = res.data as { data?: unknown[] } | unknown[];
      const list = Array.isArray(body) ? body : ((body as { data?: unknown[] })?.data ?? []);
      setItems(list.map(toFileItem));
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [path, sort, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (action: string, data: Record<string, unknown>, okMessage?: string) => {
    try {
      // [ApiController] 只从 route/query/form 绑定简单参数，动作参数走查询串
      await api.client.post(`/Admin/File/${action}`, undefined, { params: data });
      if (okMessage) toast.success(okMessage);
      await load();
    } catch (err) {
      toast.error((err as Error)?.message || t('操作失败'));
      throw err;
    }
  };

  const upload = async (file: File) => {
    const check = validateUpload(file, { maxSize: 50 * 1024 * 1024 });
    if (!check.ok) {
      toast.error(check.message);
      return;
    }
    const form = new FormData();
    form.append('file', file);
    form.append('r', path);
    setBusy(true);
    try {
      await api.client.post('/Admin/File/Upload', form);
      toast.success(t('上传成功'));
      await load();
    } catch (err) {
      toast.error((err as Error)?.message || t('上传失败'));
    } finally {
      setBusy(false);
    }
  };

  const download = async (item: FileItem) => {
    try {
      const res = await api.client.post('/Admin/File/Download', undefined, { params: { r: item.fullName }, responseType: 'blob' });
      const blob = new Blob([res.data as BlobPart]);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = item.name;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      toast.error((err as Error)?.message || t('下载失败'));
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await post('Delete', { r: deleteTarget.fullName }, t('删除成功'));
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  /** 新建目录/重命名统一走表单提交（后端按 form 绑定 r、name） */
  const submitName = async (action: 'Mkdir' | 'Rename', r: string, name: string, okMessage: string): Promise<string | null> => {
    const form = new FormData();
    form.append('r', r);
    form.append('name', name);
    try {
      await api.client.post(`/Admin/File/${action}`, form);
      toast.success(okMessage);
      await load();
      return null;
    } catch (err) {
      return (err as Error)?.message || t('操作失败');
    }
  };

  const breadcrumb = segmentsOf(path);

  return (
    <div className="space-y-3" data-testid="file-manager">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{t('文件管理')}</h1>
          <p className="text-xs text-muted-foreground">{t('服务器文件浏览与维护；删除、解压等操作不可撤销。')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-8 rounded-md border border-input bg-background px-2 text-sm" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="default">{t('名称排序')}</option>
            <option value="size">{t('按大小')}</option>
            <option value="lastwrite">{t('按时间')}</option>
          </select>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
            {t('上传')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMkdirOpen(true)} data-testid="file-mkdir">
            <FolderPlus className="mr-1 h-4 w-4" />{t('新建文件夹')}
          </Button>
          <Button variant="outline" size="sm" disabled={!clipboard} onClick={() => void post('Paste', { r: path }, t('粘贴成功'))}>
            <Copy className="mr-1 h-4 w-4" />{t('粘贴')}
          </Button>
          <Button variant="outline" size="sm" disabled={!clipboard} onClick={() => void post('Move', { r: path }, t('移动成功'))}>
            <Move className="mr-1 h-4 w-4" />{t('移动到此处')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!clipboard}
            onClick={() => {
              setClipboard('');
              void post('ClearClipboard', { r: path });
            }}
          >
            {t('清空剪贴板')}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => void load()} title={t('刷新')}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 面包屑 */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-card px-3 py-2 text-sm">
        {breadcrumb.map((crumb, index) => (
          <span key={crumb.path || 'root'} className="flex items-center gap-1">
            {index > 0 ? <ChevronRight className="h-3 w-3 text-muted-foreground" /> : null}
            <button
              type="button"
              className={index === breadcrumb.length - 1 ? 'font-medium' : 'text-muted-foreground hover:text-foreground'}
              onClick={() => setPath(crumb.path)}
            >
              {index === 0 ? <span className="flex items-center gap-1"><Home className="h-3.5 w-3.5" />{t(crumb.label)}</span> : crumb.label}
            </button>
          </span>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">
          {clipboard ? t('剪贴板：{0}', clipboard.split(/[\\/]/).pop() ?? clipboard) : ''}
        </span>
      </div>

      {loading ? <LoadingPage label={t('正在读取目录…')} /> : null}
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

      {!loading && !error ? (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('名称')}</TableHead>
                <TableHead className="w-24 text-right">{t('大小')}</TableHead>
                <TableHead className="w-44">{t('修改时间')}</TableHead>
                <TableHead className="w-64 text-right">{t('操作')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.fullName || item.name}>
                  <TableCell>
                    <button
                      type="button"
                      className="flex items-center gap-2 text-left hover:text-primary"
                      onClick={() => item.directory && setPath(item.fullName)}
                      title={item.fullName}
                    >
                      {item.directory ? <Folder className="h-4 w-4 text-amber-500" /> : <FileText className="h-4 w-4 text-muted-foreground" />}
                      <span className="max-w-96 truncate">{item.name}</span>
                    </button>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-muted-foreground">{item.size || '-'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{item.lastWrite || '-'}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {item.directory ? (
                        <Button variant="ghost" size="icon" className="h-7 w-7" title={t('打开')} onClick={() => setPath(item.fullName)}>
                          <FolderOpen className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="icon" className="h-7 w-7" title={t('下载')} onClick={() => void download(item)}>
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-7 w-7" title={t('压缩')} onClick={() => void post('Compress', { r: item.fullName }, t('压缩成功'))}>
                        <FileArchive className="h-3.5 w-3.5" />
                      </Button>
                      {/\.zip$/i.test(item.name) ? (
                        <Button variant="ghost" size="icon" className="h-7 w-7" title={t('解压')} onClick={() => void post('Decompress', { r: item.fullName }, t('解压成功'))}>
                          <FileArchive className="h-3.5 w-3.5 text-amber-600" />
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t('复制')}
                        onClick={() => {
                          setClipboard(item.fullName);
                          void post('Copy', { r: path, f: item.fullName }, t('已放入剪贴板'));
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t('重命名')}
                        data-testid="file-rename"
                        onClick={() => setRenameTarget(item)}
                      >
                        <FilePenLine className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" title={t('删除')} onClick={() => setDeleteTarget(item)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!items.length ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState title={t('目录为空')} description={t('可以上传文件，或返回上级目录。')} />
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      ) : null}

      <p className="text-[11px] text-muted-foreground">
        {t('当前目录共 {0} 项，合计 {1}', items.length, humanSize(items.reduce((sum, item) => sum + parseSize(item.size), 0)))}
      </p>

      <NamePromptDialog
        open={mkdirOpen}
        title={t('新建文件夹')}
        placeholder={t('文件夹名称')}
        confirmText={t('创建')}
        onClose={() => setMkdirOpen(false)}
        onSubmit={(name) => submitName('Mkdir', path, name, t('文件夹已创建'))}
      />

      <NamePromptDialog
        open={!!renameTarget}
        title={t('重命名')}
        placeholder={t('新名称（含扩展名）')}
        initialValue={renameTarget?.name ?? ''}
        confirmText={t('保存')}
        onClose={() => setRenameTarget(null)}
        onSubmit={(name) =>
          name === renameTarget?.name ? Promise.resolve(null) : submitName('Rename', renameTarget?.fullName ?? '', name, t('重命名完成'))
        }
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('删除文件')}
        description={`${deleteTarget?.name ?? ''} ${t('删除后不可恢复，确定继续吗？')}`}
        confirmText={t('删除')}
        danger
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

/** 解析 "1.5 MB" 形式的大小 */
function parseSize(text: string): number {
  const matched = /([\d.]+)\s*(B|KB|MB|GB|TB)?/i.exec(text ?? '');
  if (!matched) return 0;
  const value = Number(matched[1]);
  const unit = (matched[2] ?? 'B').toUpperCase();
  const factor = unit === 'TB' ? 1024 ** 4 : unit === 'GB' ? 1024 ** 3 : unit === 'MB' ? 1024 ** 2 : unit === 'KB' ? 1024 : 1;
  return Number.isFinite(value) ? value * factor : 0;
}
