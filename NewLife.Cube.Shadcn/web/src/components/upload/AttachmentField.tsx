/**
 * 附件字段（D-05）
 *
 * 图片/文件字段的上传、预览、下载与删除。上传走 `api.page.uploadFile`（POST {type}/attachments），
 * 返回 `filePath` 回填字段值；只回填地址，不在表单里保存二进制。
 * 类型与大小在本地先校验（J-04），避免把明显不合规的文件传到服务端。
 */
import { useRef, useState, type DragEvent } from 'react';
import { Download, FileText, ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { asRecord, type FieldMapping } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { humanSize, validateUpload, type UploadLimit } from '@/lib/sanitize';
import { attachmentHref, fileNameOf } from '@/components/items/CellValue';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

interface AttachmentFieldProps {
  mapping: FieldMapping;
  value: unknown;
  onChange: (value: unknown) => void;
  /** 实体路径（上传接口前缀），如 `/Admin/User` */
  type?: string;
  /** 主记录主键（0 表示新增） */
  recordId?: number;
  disabled?: boolean;
}

/** 读取上传限制 */
function limitsOf(mapping: FieldMapping, image: boolean): UploadLimit {
  const raw = asRecord(mapping.field);
  const props = ((raw.props ?? mapping.props ?? {}) as Record<string, unknown>);
  const accept = (props.accept as string | undefined) ?? (raw.accept as string | undefined) ?? (image ? 'image/*' : '');
  const maxSize = Number(props.maxSize ?? raw.maxSize ?? 0) || undefined;
  return { accept, maxSize };
}

export default function AttachmentField({ mapping, value, onChange, type, recordId, disabled }: AttachmentFieldProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const image = mapping.widget === 'image';
  const href = attachmentHref(value);
  const limits = limitsOf(mapping, image);
  const label = mapping.field.displayName ?? mapping.field.name;

  const upload = async (file: File) => {
    const check = validateUpload(file, limits);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }
    if (!type) {
      toast.error(t('当前字段不支持上传，请填写文件地址'));
      return;
    }
    setUploading(true);
    try {
      const res = await api.page.uploadFile(type, file, { id: recordId ?? 0 });
      const data = (res.data ?? {}) as Record<string, unknown>;
      const filePath = data.filePath ?? data.FilePath ?? data.path ?? data.Path;
      if (!filePath) throw new Error(t('上传失败'));
      onChange(String(filePath));
      toast.success(t('上传成功'));
    } catch (err) {
      toast.error((err as Error)?.message || t('上传失败'));
    } finally {
      setUploading(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void upload(file);
  };

  const remove = () => onChange('');

  if (!type) {
    // 无实体上下文（例如公共配置页）时退化为地址输入
    return (
      <Input value={String(value ?? '')} placeholder={t('文件地址')} onChange={(event) => onChange(event.target.value)} disabled={disabled} />
    );
  }

  return (
    <div
      data-testid="attachment-field"
        className={cn(
          'flex flex-col gap-2 rounded-md border border-dashed p-2 transition-colors',
          dragging ? 'border-primary bg-accent/40' : 'border-input',
          disabled && 'opacity-60',
        )}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {href ? (
          <div className="flex items-center gap-2">
            {image ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                <img src={href} alt={label} className="h-12 w-12 rounded border object-cover" />
              </a>
            ) : (
              <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1 truncate text-sm" title={href}>
              {image ? String(value) : fileNameOf(value)}
            </span>
            <Button variant="ghost" size="icon" className="h-7 w-7" asChild title={t('下载')}>
              <a href={href} target="_blank" rel="noopener noreferrer" download>
                <Download className="h-3.5 w-3.5" />
              </a>
            </Button>
            {!disabled ? (
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={remove} title={t('删除')}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="px-1 text-xs text-muted-foreground">
            {image ? t('拖拽图片到此处，或点击上传') : t('拖拽文件到此处，或点击上传')}
          </p>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={limits.accept || undefined}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button variant="outline" size="sm" disabled={disabled || uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : image ? <ImagePlus className="mr-1 h-3.5 w-3.5" /> : <Upload className="mr-1 h-3.5 w-3.5" />}
            {uploading ? t('上传中...') : t('上传')}
          </Button>
          <span className="text-[11px] text-muted-foreground">
            {limits.accept ? `${limits.accept} · ` : ''}
            {t('最大')} {humanSize(limits.maxSize ?? 50 * 1024 * 1024)}
          </span>
        </div>
      </div>
  );
}
