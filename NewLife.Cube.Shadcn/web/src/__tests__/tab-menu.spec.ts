import { describe, expect, it } from 'vitest';
import { createTab, openTab } from '@newlifex/cube';
import { clampTabMenuPosition, getTabMenuState } from '@/lib/tabMenu';

const home = () => createTab('/home', '/home', '首页');
const tab = (path: string) => createTab(path, path, path);

describe('getTabMenuState', () => {
  it('固定首页可刷新、关闭其他和关闭全部，但不可关闭当前', () => {
    const tabs = openTab(openTab([home()], tab('/A')), tab('/B'));

    expect(getTabMenuState(tabs, '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('仅剩固定首页时关闭类菜单全部禁用', () => {
    expect(getTabMenuState([home()], '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });

  it('目标不存在时全部禁用', () => {
    expect(getTabMenuState([home()], '/missing')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });

  it('只有一个可关闭标签时禁用关闭其他', () => {
    const state = getTabMenuState(openTab([home()], tab('/A')), '/A');
    expect(state.closeOthers).toBe(false);
    expect(state.closeAll).toBe(true);
  });
});

describe('clampTabMenuPosition', () => {
  it('靠近右下角时回收到视口内', () => {
    expect(clampTabMenuPosition(1010, 790, 160, 170, 1024, 768)).toEqual({ left: 856, top: 590 });
  });

  it('常规位置保持鼠标坐标', () => {
    expect(clampTabMenuPosition(40, 50, 160, 170, 1024, 768)).toEqual({ left: 40, top: 50 });
  });
});
