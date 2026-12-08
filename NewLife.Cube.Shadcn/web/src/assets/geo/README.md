# 中国地图离线边界数据（china.json）

## 来源

- 上游项目：<https://github.com/antvis/china-geojson>（包名 `china-geojson`，版本 1.0.0）
- 数据文件：`china-geojson/src/geojson/china.json`
- 复制时间：2026-12（随皮肤仓库内置，避免运行时依赖在线地图服务）

## 许可

上游包在 `package.json` 中声明 `"licenses": "MIT"`，本仓库按 MIT 许可分发该数据文件。
原始数据为省级行政区划边界的 GeoJSON `FeatureCollection`，属性仅含 `id` / `name` / `cp`（中心点），不含任何在线瓦片或地图服务引用。

## 使用方式

- `src/lib/chinaMap.ts` 通过 `import chinaGeoJson from '@/assets/geo/china.json'` 静态打包；
- 仅在 `charts` 返回 `series.type=map` 时才注册并渲染，未含地图的列表不额外加载；
- 省份名在渲染前做简称/全称归一（如「广东省」→「广东」），与 GeoJSON 的 `properties.name` 对齐。
