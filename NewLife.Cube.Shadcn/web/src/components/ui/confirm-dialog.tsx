/**
 * 危险确认弹窗
 *
 * 删除、批量删除、清空表、关闭账号等操作统一走这里：
 * Radix Dialog 提供焦点陷阱与 Esc 关闭；确认按钮默认使用危险色 + 白字（`--destructive-foreground` 令牌为红色，避免红底红字）。
 */
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** 危险操作（红色实底） */
  danger?: boolean;
  /** 需要输入的确认短语（如表的 DELETE） */
  requireText?: string;
  /** 已输入的确认短语 */
  confirmValue?: string;
  onConfirmValueChange?: (value: string) => void;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 通用二次确认 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmText,
  cancelText,
  danger,
  requireText,
  confirmValue = '',
  onConfirmValueChange,
  loading,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const t = useT();
  const blocked = !!requireText && confirmValue.trim() !== requireText;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {danger ? <AlertTriangle className="h-4 w-4 text-destructive" /> : null}
            {title}
          </DialogTitle>
          {description ? <DialogDescription asChild><div className="text-sm text-muted-foreground">{description}</div></DialogDescription> : null}
        </DialogHeader>
        {requireText ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              {t('请输入 {0} 以确认', requireText)}
            </p>
            <Input value={confirmValue} onChange={(event) => onConfirmValueChange?.(event.target.value)} placeholder={requireText} autoFocus />
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>{cancelText ?? t('取消')}</Button>
          <Button
            variant={danger ? 'destructive' : 'default'}
            className={cn(danger && 'bg-destructive text-white hover:bg-destructive/90')}
            disabled={loading || blocked}
            onClick={onConfirm}
          >
            {loading ? t('处理中...') : confirmText ?? t('确定')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
