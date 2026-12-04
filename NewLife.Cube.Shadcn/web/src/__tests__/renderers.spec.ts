// 前端扩展点：字段渲染器与自定义页面注册表
import { beforeEach, describe, expect, it } from 'vitest';
import { clearExtensions, getCellRenderer, getPageComponent, getToolbarRenderer, registerCellRenderer, registerPageComponent, registerToolbarRenderer } from '@/lib/renderers';
import type { FieldMapping } from '@newlifex/cube';

const mapping = { widget: 'text', field: { name: 'Name' } } as FieldMapping;

beforeEach(() => clearExtensions());

describe('扩展点注册表', () => {
  it('按名称注册字段渲染器（大小写不敏感）并支持未命中回退', () => {
    registerCellRenderer('StatusBadge', ({ value }) => String(value));
    expect(getCellRenderer('statusbadge')).toBeTypeOf('function');
    expect(getCellRenderer('missing')).toBeUndefined();
    const renderer = getCellRenderer('STATUSBADGE')!;
    expect(renderer({ mapping, row: {}, value: 'ok' })).toBe('ok');
  });

  it('按路径注册自定义页面', () => {
    const Component = () => null;
    registerPageComponent('/Admin/Dashboard', Component);
    expect(getPageComponent('/admin/dashboard')).toBe(Component);
    expect(getPageComponent('/Admin/User')).toBeUndefined();
  });

  it('注册自定义工具栏渲染器', () => {
    registerToolbarRenderer('BatchAudit', ({ selected }) => String(selected.length));
    expect(getToolbarRenderer('batchaudit')).toBeTypeOf('function');
    expect(getToolbarRenderer(undefined)).toBeUndefined();
  });
});
