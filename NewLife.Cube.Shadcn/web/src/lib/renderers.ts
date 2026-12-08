/**
 * 前端扩展点（C-13）
 *
 * - `registerCellRenderer`：字段渲染器，对应元数据 `view` 名称；
 * - `registerPageComponent`：M3 自定义页面，按路由路径覆盖 `DynamicPage`。
 *
 * 皮肤只提供注册表与默认回退，具体渲染器由业务模块在启动时注册，
 * 不把业务判断写进列表页。
 */
import type { ComponentType, ReactNode } from 'react';
import type { FieldMapping } from '@newlifex/cube';

/**
 * 单元格渲染器入参
 *
 * `extras` 供审计类页面定制排版：当前视图 rows / fields 让同一渲染器适配不同布局，
 * 默认渲染器可忽略。
 */
export interface CellRendererProps {
  mapping: FieldMapping;
  row: Record<string, unknown>;
  value: unknown;
  /** 当前列表视图上下文（可选） */
  extras?: Record<string, unknown>;
}

/** 单元格渲染器 */
export type CellRenderer = (props: CellRendererProps) => ReactNode;

const cellRenderers = new Map<string, CellRenderer>();
const pageComponents = new Map<string, ComponentType>();

/**
 * 注册字段渲染器
 *
 * @param name 元数据 `view` 名称（大小写不敏感）
 * @param renderer 渲染函数
 */
export function registerCellRenderer(name: string, renderer: CellRenderer): void {
  if (!name) return;
  cellRenderers.set(name.toLowerCase(), renderer);
}

/**
 * 取字段渲染器
 *
 * @param name 元数据 `view` 名称
 * @returns 渲染器；未注册返回 undefined（回退到通用单元格）
 */
export function getCellRenderer(name?: string | null): CellRenderer | undefined {
  if (!name) return undefined;
  return cellRenderers.get(String(name).toLowerCase());
}

/**
 * 注册 M3 自定义页面
 *
 * @param path 路由路径（如 `/Admin/Dashboard`）
 * @param component 页面组件
 */
export function registerPageComponent(path: string, component: ComponentType): void {
  if (!path) return;
  pageComponents.set(path.toLowerCase(), component);
}

/** 取自定义页面组件 */
export function getPageComponent(path: string): ComponentType | undefined {
  return pageComponents.get((path || '').toLowerCase());
}

/** 清空注册表（测试用） */
export function clearExtensions(): void {
  cellRenderers.clear();
  pageComponents.clear();
  toolbarRenderers.clear();
}

/** 工具栏渲染器入参 */
export interface ToolbarRendererProps {
  item: { name: string; displayName?: string; icon?: string; renderer?: string };
  selected: string[];
  run: () => void;
}

/** 工具栏渲染器 */
export type ToolbarRenderer = (props: ToolbarRendererProps) => ReactNode;

const toolbarRenderers = new Map<string, ToolbarRenderer>();

/** 注册自定义工具栏渲染器（对应 `meta.toolbar[].renderer`） */
export function registerToolbarRenderer(name: string, renderer: ToolbarRenderer): void {
  if (!name) return;
  toolbarRenderers.set(name.toLowerCase(), renderer);
}

/** 取自定义工具栏渲染器 */
export function getToolbarRenderer(name?: string | null): ToolbarRenderer | undefined {
  if (!name) return undefined;
  return toolbarRenderers.get(String(name).toLowerCase());
}
