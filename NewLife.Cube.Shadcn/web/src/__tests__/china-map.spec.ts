// 离线中国地图与省份名归一（SPA-30r）
import { describe, expect, it } from 'vitest';
import { CHINA_MAP_NAME, hasMapChart, normalizeMapOption, normalizeProvinceName, toProvinceShortName } from '@/lib/chinaMap';

describe('省份名归一', () => {
  it('全称与简称互转', () => {
    expect(toProvinceShortName('广东省')).toBe('广东');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('北京')).toBe('北京');
    expect(normalizeProvinceName('广西')).toBe('广西壮族自治区');
    expect(normalizeProvinceName('香港特别行政区')).toBe('香港特别行政区');
  });

  it('无法识别时保留可读名称', () => {
    expect(toProvinceShortName('测试区域')).toBe('测试区域');
    expect(normalizeProvinceName('')).toBe('');
  });
});

describe('地图图表归一', () => {
  it('地图系列数据名归一为简称并补注册名', () => {
    const option = normalizeMapOption({
      series: [{ type: 'map', data: [{ name: '广东省', value: 12 }, { name: '内蒙古自治区', value: 3 }] }],
    });
    const series = (option.series as Record<string, unknown>[])[0]!;
    expect(series.map).toBe(CHINA_MAP_NAME);
    expect((series.data as { name: string }[]).map((item) => item.name)).toEqual(['广东', '内蒙古']);
  });

  it('非地图图表原样返回', () => {
    const bar = { series: [{ type: 'bar', data: [1, 2, 3] }] };
    expect(normalizeMapOption(bar)).toBe(bar);
    expect(hasMapChart(bar)).toBe(false);
  });

  it('地图系列统一注册到共享的中国地图名', () => {
    // 各皮肤渲染的是同一份离线中国地图，系列上的 map 名统一为共享常量，
    // 否则散点 geo 与地图系列会指向两张不同的地图
    const custom = normalizeMapOption({ series: [{ type: 'map', map: 'custom', data: [{ name: '北京市' }] }] });
    expect((custom.series as Record<string, unknown>[])[0]!.map).toBe(CHINA_MAP_NAME);
    expect(hasMapChart(custom)).toBe(true);
  });
});
