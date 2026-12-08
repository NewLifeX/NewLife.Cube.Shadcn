// 关联字段远程搜索与纯数值列隐藏（SPA-20r）
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { mapProviderOf, resolveSearchControl, splitSearchControls } from '@/lib/fieldControls';
import { toMapOption, normalizeMapOptions, isUserProvider, mapApiPath, mapSearchParams } from '@/lib/mapSearch';

function mapping(field: Record<string, unknown>, widget: FieldMapping['widget'] = 'text'): FieldMapping {
  return { widget, field: { name: String(field.name ?? 'F'), ...field } } as unknown as FieldMapping;
}

describe('关联字段搜索（SPA-20r）', () => {
  it('有 dataSource 的外键渲染下拉，不退化成数值区间', () => {
    const control = resolveSearchControl(
      mapping({ name: 'TenantId', typeName: 'Int32', mapField: 'TenantId', dataSource: { '1': '总部', '2': '分公司' } }),
    );
    expect(control.type).toBe('single');
    expect(control.options.map((item) => item.label)).toEqual(['总部', '分公司']);
  });

  it('有 mapProvider 无 dataSource 时渲染远程模糊搜索', () => {
    const control = resolveSearchControl(
      mapping({
        name: 'TenantId',
        typeName: 'Int32',
        mapField: 'TenantId',
        mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' },
      }),
    );
    expect(control.type).toBe('map');
    expect(control.provider).toMatchObject({ entity: 'Tenant', key: 'Id', display: 'Name' });
  });

  it('结构化 range 的外键同样走远程搜索而不是数字区间', () => {
    const control = resolveSearchControl(
      mapping({
        name: 'UserId',
        end: 'UserIdEnd',
        kind: 'range',
        typeName: 'Int32',
        mapProvider: { entity: 'User', key: 'Id', display: 'DisplayName' },
      }),
    );
    expect(control.type).toBe('map');
  });

  it('mapProvider 兼容 PascalCase，缺 entity 视为无效', () => {
    expect(mapProviderOf({ name: 'TenantId', MapProvider: { Entity: 'Tenant', Key: 'Id', Display: 'Name' } } as never)).toMatchObject({
      entity: 'Tenant',
    });
    expect(mapProviderOf({ name: 'X', mapProvider: { key: 'Id' } } as never)).toBeUndefined();
  });

  it('无数据源无映射的纯数值列不渲染搜索项', () => {
    expect(resolveSearchControl(mapping({ name: 'Sort', typeName: 'Int32' }, 'number')).type).toBe('hidden');
    expect(resolveSearchControl(mapping({ name: 'Count', typeName: 'Int64' }, 'text')).type).toBe('hidden');

    const { controls } = splitSearchControls([
      mapping({ name: 'Name', typeName: 'String' }),
      mapping({ name: 'Sort', typeName: 'Int32' }, 'text'),
    ]);
    expect(controls.map((item) => item.control.name)).toEqual(['Name']);
  });
});

describe('关联搜索选项归一', () => {
  const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };

  it('按键与显示字段归一，数字键提交数字', () => {
    expect(toMapOption(provider, { Id: 7, Name: '总部' })).toEqual({ value: 7, label: '总部' });
    expect(toMapOption(provider, { id: 'abc', name: '租户A' })).toEqual({ value: 'abc', label: '租户A' });
    expect(toMapOption(provider, { Name: '无主键' })).toBeNull();
  });

  it('解包信封、兼容 PascalCase 并去重', () => {
    const list = normalizeMapOptions(provider, {
      data: [
        { Id: 1, Name: '甲' },
        { Id: 1, Name: '甲（重复）' },
        { Id: 2, Name: '乙' },
        { Id: null, Name: '空键' },
      ],
    });
    expect(list).toEqual([
      { value: 1, label: '甲' },
      { value: 2, label: '乙' },
    ]);
  });

  it('按区域拼实体路径，不带 /Index，Area 归 Cube 区', () => {
    expect(isUserProvider({ entity: 'user', key: 'Id', display: 'Name' })).toBe(true);
    expect(mapApiPath({ entity: 'User', key: 'Id', display: 'Name' })).toBe('/Cube/UserSearch');
    // 实测：/api/{entity} 404、/api/{area}/{entity} 200、带 /Index 报 500
    expect(mapApiPath(provider)).toBe('/Admin/Tenant');
    expect(mapApiPath({ entity: 'Department', key: 'Id', display: 'Name' })).toBe('/Admin/Department');
    expect(mapApiPath({ entity: 'Role', key: 'Id', display: 'Name' })).toBe('/Admin/Role');
    expect(mapApiPath({ entity: 'area', key: 'Id', display: 'Name' })).toBe('/Cube/Area');
    expect(mapApiPath({ entity: 'Cube/Area', key: 'Id', display: 'Name' })).toBe('/Cube/Area');
    expect(mapApiPath(provider)).not.toContain('/Index');
  });

  it('优先使用后端下发的 area，缺失时回退静态表', () => {
    // 新版后端：mapProvider 带 area
    expect(mapApiPath({ entity: 'Tenant', key: 'Id', display: 'Name', area: 'Admin' })).toBe('/Admin/Tenant');
    expect(mapApiPath({ entity: 'Area', key: 'Id', display: 'Name', area: 'Cube' })).toBe('/Cube/Area');
    expect(mapApiPath({ entity: 'Area', key: 'Id', display: 'Name', area: 'cube' })).toBe('/Cube/Area');
    // area 优先于静态表：即使实体名不在表里，也按后端声明走
    expect(mapApiPath({ entity: 'TenantUser', key: 'Id', display: 'Name', area: 'Admin' })).toBe('/Admin/TenantUser');

    // 旧版后端：无 area 时回退静态表
    expect(mapApiPath(provider)).toBe('/Admin/Tenant');
    expect(mapApiPath({ entity: 'Area', key: 'Id', display: 'Name' })).toBe('/Cube/Area');
    expect(mapApiPath({ entity: 'CronJob', key: 'Id', display: 'Name' })).toBe('/Cube/CronJob');
    expect(mapApiPath({ entity: 'Department', key: 'Id', display: 'Name' })).toBe('/Admin/Department');
  });

  it('mapProvider 解析 area（兼容 PascalCase），缺失时为 undefined', () => {
    expect(mapProviderOf({ name: 'TenantId', mapProvider: { entity: 'Area', key: 'Id', display: 'Name', area: 'Cube' } } as never)?.area).toBe('Cube');
    expect(mapProviderOf({ name: 'TenantId', mapProvider: { Entity: 'Area', Key: 'Id', Display: 'Name', Area: 'Cube' } } as never)?.area).toBe('Cube');
    expect(mapProviderOf({ name: 'TenantId', mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name' } } as never)?.area).toBeUndefined();
  });

  it('关键字统一用 key，不再带 q（q 会在部分实体上静默 0 行）', () => {
    const params = mapSearchParams('默认');
    expect(params).toEqual({ key: '默认', pageSize: 20 });
    expect(params).not.toHaveProperty('q');
    expect(mapSearchParams('  ')).toEqual({ pageSize: 20 });
  });
});
