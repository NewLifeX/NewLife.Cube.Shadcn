import { CheckCircle2, Info, TriangleAlert, XCircle } from 'lucide-react';
import { useToastStore, type ToastKind } from '@/lib/toast';
import { cn } from '@/lib/utils';

const ICONS: Record<ToastKind, typeof Info> = {
  success: CheckCircle2,
  error: XCircle,
  warning: TriangleAlert,
  info: Info,
};

const STYLES: Record<ToastKind, string> = {
  success: 'border-green-500/40 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100',
  error: 'border-destructive/50 bg-destructive/10 text-destructive',
  warning: 'border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
  info: 'border-border bg-popover text-popover-foreground',
};

/** 全局提示容器：固定在右上角，最多同时显示 4 条 */
export default function Toaster() {
  const items = useToastStore((s) => s.items);
  const remove = useToastStore((s) => s.remove);

  if (!items.length) return null;

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[5000] flex w-80 flex-col gap-2" role="status" aria-live="polite">
      {items.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => remove(item.id)}
            className={cn('pointer-events-auto flex items-start gap-2 rounded-md border p-3 text-left text-sm shadow-lg', STYLES[item.kind])}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-all">{item.message}</span>
          </button>
        );
      })}
    </div>
  );
}
