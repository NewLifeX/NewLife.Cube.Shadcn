/**
 * 轻量 Toast（无第三方依赖）
 *
 * 全局 store 记录消息队列，`<Toaster />` 在根组件渲染。
 * 供 API 拦截器与页面操作复用，避免各页面各写一套提示。
 */
import { create } from 'zustand';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastState {
  items: ToastItem[];
  push: (kind: ToastKind, message: string) => void;
  remove: (id: number) => void;
}

let seq = 0;

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (kind, message) => {
    if (!message) return;
    const id = ++seq;
    set((s) => ({ items: [...s.items, { id, kind, message }].slice(-4) }));
    setTimeout(() => {
      set((s) => ({ items: s.items.filter((item) => item.id !== id) }));
    }, kind === 'error' ? 5000 : 3000);
  },
  remove: (id) => set((s) => ({ items: s.items.filter((item) => item.id !== id) })),
}));

/** 快捷提示 */
export const toast = {
  success: (message: string) => useToastStore.getState().push('success', message),
  error: (message: string) => useToastStore.getState().push('error', message),
  info: (message: string) => useToastStore.getState().push('info', message),
  warning: (message: string) => useToastStore.getState().push('warning', message),
};
