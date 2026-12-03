/**
 * 菜单搜索（Ctrl+K 命令面板）
 *
 * 数据来自 /Cube/MenuTree 的扁平菜单，支持显示名、拼音、首字母与父级路径匹配。
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { searchMenus, useMenuStore } from '@/stores/menu';
import { useT } from '@/stores/app';

export default function MenuSearch() {
  const navigate = useNavigate();
  const t = useT();
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [highlight, setHighlight] = useState(0);

  const results = useMemo(() => searchMenus(flatMenus, keyword, 12), [flatMenus, keyword]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setKeyword('');
      setHighlight(0);
    }
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [keyword]);

  const go = (index: number) => {
    const hit = results[index];
    if (!hit) return;
    setOpen(false);
    if (hit.menu.newWindow) window.open(hit.menu.path, '_blank', 'noopener');
    else navigate(hit.menu.path);
  };

  return (
    <>
      <button
        type="button"
        data-testid="menu-search-trigger"
        title={t('打开菜单搜索（Ctrl+K）')}
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm text-muted-foreground hover:bg-accent"
      >
        <Search className="h-4 w-4" />
        <span className="hidden md:inline">{t('搜索菜单')}</span>
        <kbd className="hidden rounded border bg-muted px-1.5 text-[10px] md:inline">Ctrl K</kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl gap-0 p-0" showClose={false}>
          <DialogHeader className="sr-only">
            <DialogTitle>{t('搜索菜单')}</DialogTitle>
            <DialogDescription>{t('搜索菜单或功能')}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              data-testid="menu-search-input"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlight((v) => Math.min(v + 1, Math.max(results.length - 1, 0)));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlight((v) => Math.max(v - 1, 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  go(highlight);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
              placeholder={t('搜索菜单或功能')}
              className="h-11 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="max-h-80 overflow-y-auto p-2" data-testid="menu-search-results">
            {results.length ? (
              results.map((hit, index) => (
                <button
                  key={hit.menu.id}
                  type="button"
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => go(index)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm',
                    index === highlight ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{hit.menu.title || hit.menu.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{hit.path}</span>
                  </span>
                  {index === highlight ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
                </button>
              ))
            ) : (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                {keyword ? t('没有匹配的菜单') : t('搜索菜单或功能')}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
