/**
 * 标签页右键菜单的纯逻辑。
 *
 * 菜单动作始终作用于右键目标标签：固定首页不能单独关闭，但仍可对它
 * “关闭其他/关闭全部”；没有可关闭目标时对应菜单项置灰。
 */
import type { TabItem } from '@newlifex/cube';

/** 菜单动作 */
export type TabMenuAction = 'refresh' | 'close' | 'closeOthers' | 'closeAll';

/** 菜单各项是否可用 */
export interface TabMenuState {
  refresh: boolean;
  close: boolean;
  closeOthers: boolean;
  closeAll: boolean;
}

/** 菜单位置 */
export interface TabMenuPoint {
  left: number;
  top: number;
}

/** 菜单与视口边缘的安全距离 */
export const TAB_MENU_GAP = 8;

/**
 * 计算目标标签的菜单状态。
 *
 * @param tabs 当前标签
 * @param id 右键目标标签 id
 * @returns 菜单各项可用状态；目标不存在时全部禁用
 */
export function getTabMenuState(tabs: TabItem[], id: string): TabMenuState {
  const list = tabs ?? [];
  const target = list.find((item) => item.id === id);
  if (!target) return { refresh: false, close: false, closeOthers: false, closeAll: false };

  return {
    refresh: true,
    close: target.closable,
    closeOthers: list.some((item) => item.closable && item.id !== id),
    closeAll: list.some((item) => item.closable),
  };
}

/**
 * 将菜单收拢到视口内。
 *
 * @param x 鼠标横坐标
 * @param y 鼠标纵坐标
 * @param menuWidth 菜单宽度
 * @param menuHeight 菜单高度
 * @param viewportWidth 视口宽度
 * @param viewportHeight 视口高度
 * @param gap 视口安全边距
 * @returns 不超出视口的菜单坐标
 */
export function clampTabMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  gap = TAB_MENU_GAP,
): TabMenuPoint {
  const maxLeft = Math.max(gap, viewportWidth - menuWidth - gap);
  const maxTop = Math.max(gap, viewportHeight - menuHeight - gap);

  return {
    left: Math.min(Math.max(x, gap), maxLeft),
    top: Math.min(Math.max(y, gap), maxTop),
  };
}
