/**
 * 离线中国地图与省份名归一（SPA-30r）
 *
 * 地区库的省名是「广东省」「内蒙古自治区」这类全称，GeoJSON 用「广东」「内蒙古」简称，
 * 两边对不上时地图不会有颜色，因此渲染前统一归一。地图边界随包内置（`assets/geo/china.json`），
 * 不引用任何在线地图服务。
 */
import * as echarts from 'echarts';
import chinaGeoJson from '@/assets/geo/china.json';

/** 地图注册名。与 ECharts map 类型、散点 coordinateSystem 共用 */
export const CHINA_MAP_NAME = 'china';

/** 简称 → 全称 */
const PROVINCE_FULL_NAMES: Record<string, string> = {
  北京: '北京市',
  天津: '天津市',
  上海: '上海市',
  重庆: '重庆市',
  河北: '河北省',
  山西: '山西省',
  辽宁: '辽宁省',
  吉林: '吉林省',
  黑龙江: '黑龙江省',
  江苏: '江苏省',
  浙江: '浙江省',
  安徽: '安徽省',
  福建: '福建省',
  江西: '江西省',
  山东: '山东省',
  河南: '河南省',
  湖北: '湖北省',
  湖南: '湖南省',
  广东: '广东省',
  海南: '海南省',
  四川: '四川省',
  贵州: '贵州省',
  云南: '云南省',
  陕西: '陕西省',
  甘肃: '甘肃省',
  青海: '青海省',
  台湾: '台湾省',
  内蒙古: '内蒙古自治区',
  广西: '广西壮族自治区',
  西藏: '西藏自治区',
  宁夏: '宁夏回族自治区',
  新疆: '新疆维吾尔自治区',
  香港: '香港特别行政区',
  澳门: '澳门特别行政区',
};

/** 行政区划后缀（长的在前，避免「自治区」抢先匹配） */
const PROVINCE_SUFFIX = /(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u;

/**
 * 把地区名称统一成简称，供地图数据与 GeoJSON 对照。
 *
 * @param name 地区名（全称、简称均可）
 * @returns 简称；无法识别时去掉后缀原样返回
 * @example toProvinceShortName('广东省') // '广东'
 * @example toProvinceShortName('内蒙古自治区') // '内蒙古'
 */
export function toProvinceShortName(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return text;
  const short = text.replace(PROVINCE_SUFFIX, '');
  if (PROVINCE_FULL_NAMES[short]) return short;
  if (PROVINCE_FULL_NAMES[text]) return text;
  return short || text;
}

/**
 * 把地区名称归一成全称（供需要全称的展示）。
 *
 * @param name 地区名
 * @returns 全称；无法识别时原样返回
 */
export function normalizeProvinceName(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return text;
  for (const full of Object.values(PROVINCE_FULL_NAMES)) {
    if (text === full) return full;
  }
  const short = toProvinceShortName(text);
  return PROVINCE_FULL_NAMES[short] ?? text;
}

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

/** 地图系列（ECharts option 里的 series 元素） */
export interface MapSeriesLike {
  type?: string;
  map?: string;
  data?: unknown;
  [key: string]: unknown;
}

/**
 * 是否为地图系列
 *
 * @param series 单个 series 元素
 */
export function isMapSeries(series: unknown): boolean {
  return !!series && typeof series === 'object' && (series as MapSeriesLike).type === 'map';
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

/**
 * 地图数据对齐 GeoJSON 简称，并补齐离线地图注册名。
 *
 * 地区库下发的数据是「北京市」「内蒙古自治区」，不改名则地图上不会有任何区域被着色；
 * 未指定 `map` 的地图系列补上 `china`，避免后端漏配时渲染空白。
 *
 * @param option 原始 ECharts option
 * @returns 地图系列归一后的新 option；非地图图表原样返回
 */
export function normalizeMapOption(option: Record<string, unknown>): Record<string, unknown> {
  const series = option?.series;
  if (!Array.isArray(series)) return option;

  let changed = false;
  const nextSeries = series.map((one) => {
    if (!isMapSeries(one)) return one;
    const s = one as MapSeriesLike;
    const data = Array.isArray(s.data)
      ? s.data.map((item) => {
          if (!item || typeof item !== 'object') return item;
          const row = item as Record<string, unknown>;
          if (row.name === undefined || row.name === null) return item;
          return { ...row, name: toProvinceShortName(String(row.name)) };
        })
      : s.data;
    changed = true;
    // 只在地图系列上补注册名与默认着色；visualMap 由后端配置决定（含 min/max/inRange）
    return { ...s, map: s.map || CHINA_MAP_NAME, data };
  });
  return changed ? { ...option, series: nextSeries } : option;
}
