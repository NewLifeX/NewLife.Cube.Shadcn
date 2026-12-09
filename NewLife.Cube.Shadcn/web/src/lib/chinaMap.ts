/**
 * 离线中国地图（SPA-30r）
 *
 * 省份名归一与 option 组装已上收到 `@newlifex/cube`，各皮肤同一份口径；
 * 本文件只保留 Shadcn 宿主相关部分：GeoJSON 随包内置、注册到本皮肤的 echarts 实例。
 */
import * as echarts from 'echarts';
import chinaGeoJson from '@/assets/geo/china.json';
import { CHINA_MAP_NAME, isMapSeries } from '@newlifex/cube';

export {
  CHINA_MAP_NAME,
  PROVINCE_FULL_NAMES,
  toProvinceShortName,
  normalizeProvinceName,
  isMapSeries,
  normalizeMapOption,
} from '@newlifex/cube';

/** 地图注册状态 */
let registered = false;

/**
 * 注册离线中国地图（幂等）。
 *
 * @returns 是否注册成功
 */
export function ensureChinaMap(): boolean {
  if (registered) return true;
  try {
    echarts.registerMap(CHINA_MAP_NAME, chinaGeoJson as Parameters<typeof echarts.registerMap>[1]);
    registered = true;
    return true;
  } catch {
    registered = false;
    return false;
  }
}

/**
 * 图表项是否含地图系列
 *
 * @param option ECharts option
 */
export function hasMapChart(option: Record<string, unknown>): boolean {
  const series = option?.series;
  return Array.isArray(series) && series.some(isMapSeries);
}
