/**
 * AI 系统诊断弹窗（E-03）
 *
 * 管理员可见；SSE 流式展示诊断报告，支持重新诊断、复制与停止。
 * AI 未开启或接口不可达时就地提示，不白屏。
 */
import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Sparkles, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { streamDiagnose } from '@/lib/diagnose';
import MarkdownView from '@/components/ai/MarkdownView';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';

/** AI 诊断弹窗 */
export default function AiDiagnoseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [model, setModel] = useState('');
  const controller = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const start = () => {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setText('');
    setError('');
    setModel('');
    setRunning(true);
    streamDiagnose({
      signal: ctrl.signal,
      onMeta: (meta) => setModel(meta.model ?? ''),
      onChunk: (chunk) => setText((prev) => prev + chunk),
    })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setError((err as Error)?.message || t('AI 调用失败'));
      })
      .finally(() => {
        if (controller.current === ctrl) setRunning(false);
      });
  };

  useEffect(() => {
    if (open) start();
    return () => {
      controller.current?.abort();
    };
    // 打开时启动一次；重新诊断由按钮触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 自动滚动到底部
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);

  const stop = () => {
    controller.current?.abort();
    setRunning(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) stop(); onOpenChange(next); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />{t('AI 系统诊断')}
            {model ? <span className="text-xs font-normal text-muted-foreground">{model}</span> : null}
          </DialogTitle>
          <DialogDescription>{t('根据服务器运行指标生成健康诊断报告，仅管理员可见。')}</DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>
        ) : null}

        <div ref={bodyRef} className="max-h-96 overflow-y-auto rounded-md border bg-muted/20 p-3">
          {text ? (
            <MarkdownView text={text} />
          ) : running ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />{t('正在采集数据并生成诊断…')}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t('暂无诊断结果')}</p>
          )}
        </div>

        <DialogFooter className="gap-2">
          {running ? (
            <Button variant="outline" onClick={stop}><Square className="mr-1 h-4 w-4" />{t('停止')}</Button>
          ) : (
            <Button variant="outline" onClick={start}><RefreshCw className="mr-1 h-4 w-4" />{t('重新诊断')}</Button>
          )}
          <Button
            variant="ghost"
            disabled={!text}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => toast.success(t('已复制')));
            }}
          >
            {t('复制报告')}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('关闭')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
