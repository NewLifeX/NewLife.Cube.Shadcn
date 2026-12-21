/**
 * 标签页右键菜单。
 *
 * 右键任意标签（或聚焦标签后按菜单键 / Shift+F10）打开，动作作用于目标标签。
 * 菜单位于视口内，支持 Esc、点击外部、滚动、窗口缩放或失焦关闭。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleX, ListX, RotateCw, X, type LucideIcon } from 'lucide-react';
import type { TabItem } from '@newlifex/cube';
import { clampTabMenuPosition, getTabMenuState, type TabMenuAction } from '@/lib/tabMenu';
import { useT } from '@/stores/app';
import { cn } from '@/lib/utils';

/** 打开菜单的请求（标签 + 视口坐标） */
export interface TabMenuRequest {
  tabId: string;
  x: number;
  y: number;
}

interface TabContextMenuProps {
  tabs: TabItem[];
  request: TabMenuRequest | null;
  onClose: () => void;
  onAction: (action: TabMenuAction, tab: TabItem) => void;
}

const MENU_ITEMS: { action: TabMenuAction; label: string; testId: string; icon: LucideIcon; danger?: boolean }[] = [
  { action: 'refresh', label: '刷新当前', testId: 'tab-menu-refresh', icon: RotateCw },
  { action: 'close', label: '关闭', testId: 'tab-menu-close', icon: X },
  { action: 'closeOthers', label: '关闭其他', testId: 'tab-menu-close-others', icon: ListX },
  { action: 'closeAll', label: '关闭全部', testId: 'tab-menu-close-all', icon: CircleX },
];

export default function TabContextMenu({ tabs, request, onClose, onAction }: TabContextMenuProps) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const target = useMemo(
    () => (request ? tabs.find((tab) => tab.id === request.tabId) ?? null : null),
    [request, tabs],
  );
  const state = useMemo(() => getTabMenuState(tabs, request?.tabId ?? ''), [request?.tabId, tabs]);
  const open = !!request && !!target;

  useLayoutEffect(() => {
    if (!open || !request) return;
    const el = menuRef.current;
    const width = el?.offsetWidth || 168;
    const height = el?.offsetHeight || 164;
    setPosition(clampTabMenuPosition(request.x, request.y, width, height, window.innerWidth, window.innerHeight));
  }, [open, request]);

  useEffect(() => {
    if (!open) return;
    const inside = (node: EventTarget | null) => !!node && !!menuRef.current?.contains(node as Node);
    const onPointerDown = (event: Event) => {
      if (!inside(event.target)) onClose();
    };
    const onOutsideContextMenu = (event: MouseEvent) => {
      if (!inside(event.target)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = items.length - 1;
      else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
      else next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      items[next]?.focus();
    };

    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, true);
    document.addEventListener('contextmenu', onOutsideContextMenu, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    const frame = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
      document.removeEventListener('contextmenu', onOutsideContextMenu, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [open, onClose]);

  if (!open || !request || !target) return null;

  const run = (action: TabMenuAction) => {
    onAction(action, target);
    onClose();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('标签页菜单')}
      data-testid="tab-context-menu"
      onContextMenu={(event) => event.preventDefault()}
      className="fixed z-[9999] min-w-[10rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      style={{ left: position.left, top: position.top }}
    >
      {MENU_ITEMS.map((item) => {
        const enabled = state[item.action];
        const Icon = item.icon;
        return (
          <button
            key={item.action}
            type="button"
            role="menuitem"
            data-action={item.action}
            data-testid={item.testId}
            disabled={!enabled}
            onClick={() => run(item.action)}
            className={cn(
              'flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm outline-none transition-colors',
              'focus-visible:bg-accent focus-visible:text-accent-foreground hover:bg-accent hover:text-accent-foreground',
              'disabled:pointer-events-none disabled:opacity-50',
            )}
          >
            <Icon className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
            {t(item.label)}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
