/**
 * Cron 表达式规则（SPA-34r / D-03r）
 *
 * 后端把 Cron 字段标记为 `itemType=cron`，前端用六段编辑器呈现：
 * 秒 分 时 日 月 周。本文件只放纯函数（分段、归一、模板、人话预览），便于单测。
 *
 * 星期允许英文缩写（MON 等）与 SUN=0/SUN=7 两种编号，提交前统一归一为数字。
 */

/** 六段名称，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** 段名 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段取值范围提示 */
export const CRON_RANGES: Record<CronSegment, string> = {
  second: '0-59',
  minute: '0-59',
  hour: '0-23',
  day: '1-31',
  month: '1-12',
  week: '0-6',
};

/** 常用模板：名称为词条键，值为六段表达式 */
export const CRON_PRESETS: { key: string; value: string }[] = [
  { key: 'cron.presetEveryMinute', value: '* * * * * *' },
  { key: 'cron.presetEvery5Minutes', value: '0 */5 * * * *' },
  { key: 'cron.presetEveryHour', value: '0 0 * * * *' },
  { key: 'cron.presetEveryDay9', value: '0 0 9 * * *' },
  { key: 'cron.presetWorkday9', value: '0 0 9 ? * 1-5' },
  { key: 'cron.presetMonday9', value: '0 0 9 ? * 1' },
  { key: 'cron.presetMonthly1', value: '0 0 0 1 * *' },
];

/** 星期缩写 → 数字（SUN 兼容 0/7 两种约定，统一为 0） */
const WEEK_MAP: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

/** 星期数值（允许 0 或 7 表示周日），其它值返回 undefined */
function weekNumberOf(token: string): number | undefined {
  const text = token.trim();
  if (!/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 0 && value <= 7 ? value : undefined;
}

/** 数字 → 星期值串（保留 7，后端两个值都认；只有独立枚举项才归一为 0） */
function weekToken(value: number): string {
  return String(value);
}

/**
 * 规范化星期区间右端点，保持语义不变且不产生倒序区间。
 *
 * `SUN` 归一后是 `0`，于是 `SAT-SUN` 成了 `6-0`——这在 0~6 编号里是倒序，后端解析器判非法。
 * 语义上「周六到周日」只是跨过一个周界，所以统一把右端点写回原本的 `7`（=周日，合法）：
 * `6-0` → `6-7`、`1-0` → `1-7`。左端点本来就该 <= 右端点，左端为 7 时视作 0。
 *
 * @param item 单个星期项（可能形如 `a-b`）
 * @returns 修正后的项；非区间或本来就合法时原样返回
 * @example fixWeekRange('6-0') // '6-7'
 */
export function fixWeekRange(item: string): string {
  const range = /^(\d+)-(\d+)$/.exec(item);
  if (!range) return item;
  const from = weekNumberOf(range[1]!);
  const to = weekNumberOf(range[2]!);
  if (from === undefined || to === undefined) return item;
  const left = weekToken(from);
  // 区间右侧为周日且小于左端点：跨周界，写回 7 保持「到周日为止」
  if (to === 0 && Number(left) > 0) return `${left}-7`;
  return `${left}-${weekToken(to)}`;
}

/** 数字 → 星期词条 */
const WEEK_LABEL_KEYS: Record<string, string> = {
  '0': 'cron.weekSun',
  '1': 'cron.weekMon',
  '2': 'cron.weekTue',
  '3': 'cron.weekWed',
  '4': 'cron.weekThu',
  '5': 'cron.weekFri',
  '6': 'cron.weekSat',
};

/**
 * 按空白拆分表达式；保留空段以外的全部片段。
 *
 * @param expression Cron 表达式
 * @returns 片段列表
 */
export function splitCron(expression?: string | null): string[] {
  return String(expression ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * 是否完整六段表达式
 *
 * @param expression Cron 表达式
 */
export function isCompleteCron(expression?: string | null): boolean {
  return splitCron(expression).length === 6;
}

/**
 * 把一段文本里的星期缩写替换为数字。
 *
 * 按关键字（3 位字母）整体替换，而不是要求整段都是字母：`MON-FRI` → `1-5`、
 * `MON,WED` → `1,3`、`SUN/2` → `0/2` 都要能归一（与后端 `\b[A-Za-z]{3}\b` 同口径）。
 *
 * 关于 `7`：`7` 本身是合法的星期值（等于周日），后端解析器认。
 * - 区间右端点保留 `7`：`5-7`、`1-7` 原样返回——若改成 `5-0`、`1-0` 就是**倒序区间**，
 *   `NewLife.Core` 的 Cron 解析器会判为非法，等于把能跑的表达式改坏；
 * - 缩写归一可能产出倒序（`SAT-SUN` → `6-0`），由 `fixWeekRange` 写回 `6-7` 保持语义；
 * - 独立枚举项把 `7` 换成 `0`：`7` → `0`、`1,7` → `1,0`（语义等价，形态更统一）。
 *
 * @param segment 星期段文本
 * @returns 归一后的星期段
 * @example normalizeWeekTokens('MON-FRI') // '1-5'
 * @example normalizeWeekTokens('5-7') // '5-7'（保留，避免倒序区间）
 * @example normalizeWeekTokens('1,7') // '1,0'
 */
export function normalizeWeekTokens(segment: string): string {
  const replaced = String(segment ?? '').replace(/\b[A-Za-z]{3}\b/g, (word) => WEEK_MAP[word.toUpperCase()] ?? word);
  // 逐项归一：区间（a-b）修掉跨周界产生的倒序；只有「独立枚举项」位置的 7 才换成 0
  return replaced
    .split(',')
    .map((item) => {
      // 区间、步进、选择符都带 `-`/`/`/`#`，右端点 7 保留不动
      if (item.includes('-') || item.includes('/') || item.includes('#')) return fixWeekRange(item);
      return item === '7' ? '0' : item;
    })
    .join(',');
}

/**
 * 归一 Cron 表达式：星期英文缩写 → 数字，其余段原样保留。
 *
 * @param expression Cron 表达式
 * @returns 归一后的表达式
 * @example normalizeCron('0 0 9 ? * MON-FRI') // '0 0 9 ? * 1-5'
 */
export function normalizeCron(expression?: string | null): string {
  return splitCron(expression)
    .map((part, index) => (index === 5 ? normalizeWeekTokens(part) : part))
    .join(' ');
}

/**
 * 表达式按期段展开为固定六段（缺失补 `*`）；不足六段时由调用方提示。
 *
 * @param expression Cron 表达式
 * @returns 六段表达式
 */
export function cronSegmentsOf(expression?: string | null): string[] {
  const parts = splitCron(expression);
  return CRON_SEGMENTS.map((_, index) => parts[index] ?? '*');
}

/**
 * 修改某一段并返回新的表达式（空输入回落 `*`）。
 *
 * @param expression 当前表达式
 * @param index 段序号（0~5）
 * @param value 新值
 * @returns 新表达式
 */
export function setCronSegment(expression: string | null | undefined, index: number, value: string): string {
  const parts = cronSegmentsOf(expression);
  parts[index] = value.trim() || '*';
  return normalizeCron(parts.join(' '));
}

/** 星期数值 → 本地化文本 */
function weekName(value: string, t?: (text: string) => string): string {
  const key = WEEK_LABEL_KEYS[value];
  if (!key) {
    // 带缩写（MON）或后续校验符（MON/2、MON#2）时先归一为数字再取名，避免预览里露出英文缩写；
    // 后缀（`/n`、`#n`）属于星期选择规则，展示时只取星期本身
    const base = String(value ?? '').split(/[/#]/)[0] ?? '';
    // 7 与 0 同义（都是周日），但区间本身不做改序，仅用于取显示名
    const normalized = WEEK_LABEL_KEYS[normalizeWeekTokens(base) === '7' ? '0' : normalizeWeekTokens(base)];
    const label = normalized ? (t ? t(normalized) : fallback(normalized)) : base;
    return label || value;
  }
  return t ? t(key) : fallback(key);
}

/** 默认翻译回退（未传 t 时用词条键之外的原值） */
function fallback(key: string, vars?: Record<string, string>): string {
  const text = (DEFAULT_TEXT[key] ?? key) as string;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '');
}

/** 预览用的默认中文文案（界面实际走 i18n，单测与缺省场景复用） */
const DEFAULT_TEXT: Record<string, string> = {
  'cron.seg.second': '秒',
  'cron.seg.minute': '分',
  'cron.seg.hour': '时',
  'cron.seg.day': '日',
  'cron.seg.month': '月',
  'cron.seg.week': '星期',
  'cron.everyUnit': '每{unit}',
  'cron.anyUnit': '任意{unit}',
  'cron.everyStep': '每 {step} {unit}',
  'cron.rangeUnit': '{unit} {from} 到 {to}',
  'cron.listUnit': '{unit} {list}',
  'cron.atUnit': '{unit} {value}',
  'cron.anyWeek': '任意星期',
  'cron.weekSun': '周日',
  'cron.weekMon': '周一',
  'cron.weekTue': '周二',
  'cron.weekWed': '周三',
  'cron.weekThu': '周四',
  'cron.weekFri': '周五',
  'cron.weekSat': '周六',
  'cron.joiner': '，',
};

/**
 * 把一段翻译成人话：覆盖通配、步进、区间、枚举这几种常见写法。
 *
 * 星期段会先剥离 `MON-FRI`/`MON,WED` 里的英文缩写与 `/n`、`#n` 等选择符再取名，
 * 预览里不会残留 `MON/2` 这类英文占位。
 *
 * @param segment 段名
 * @param value 段值
 * @param t 翻译函数
 * @returns 该段的人话描述
 * @example describeCronSegment('minute', '*\/5') // '每 5 分'
 */
export function describeCronSegment(segment: CronSegment, value: string, t?: (text: string, ...args: unknown[]) => string): string {
  const tr = (key: string, vars?: Record<string, string>) => {
    if (vars && t) {
      // 词条用 {name} 占位，这里转成位置参数顺序
      const names = Object.keys(vars);
      return t(key, ...names.map((name) => vars[name]));
    }
    return t ? t(key) : fallback(key, vars);
  };
  const unit = t ? t(`cron.seg.${segment}`) : fallback(`cron.seg.${segment}`);
  // 星期段统一先归一：英文缩写 → 数字、7 → 0；否则后面的正则匹配不到 `MON-FRI`
  const text = segment === 'week' ? normalizeWeekTokens(String(value ?? '')) : String(value ?? '');

  if (segment === 'week' && text === '?') return tr('cron.anyWeek');
  if (text === '*') return tr('cron.everyUnit', { unit });
  if (text === '?') return tr('cron.anyUnit', { unit });

  const step = /^\*\/(\d+)$/.exec(text);
  if (step) return tr('cron.everyStep', { step: step[1]!, unit });

  const range = /^(\S+)-(\S+)$/.exec(text);
  if (range) {
    const from = segment === 'week' ? weekName(range[1]!, t) : range[1]!;
    const to = segment === 'week' ? weekName(range[2]!, t) : range[2]!;
    return tr('cron.rangeUnit', { from, to, unit });
  }

  const list = text.split(',');
  if (list.length > 1) {
    const names = list.map((item) => (segment === 'week' ? weekName(item, t) : item));
    return tr('cron.listUnit', { list: names.join(' / '), unit });
  }

  if (segment === 'week') {
    // `1/2`、`1#2` 这类选择符：只看星期本身，后缀原样保留在括号里，避免显示成裸英文
    const suffix = /[/#]/.exec(text);
    const base = suffix ? text.slice(0, suffix.index) : text;
    const name = weekName(base, t);
    return suffix ? `${name}（${text}）` : name;
  }
  return tr('cron.atUnit', { value: text, unit });
}

/**
 * 生成当前表达式的人话预览。
 *
 * @param expression Cron 表达式
 * @param t 翻译函数
 * @returns 预览文本；段数不足时返回空串（由调用方提示「段数不足」）
 * @example describeCron('0 0 9 * * MON') // '秒 0，分 0，时 9，日 每 日，月 每 月，周一'
 */
export function describeCron(expression?: string | null, t?: (text: string, ...args: unknown[]) => string): string {
  const parts = splitCron(expression);
  if (parts.length !== 6) return '';
  return CRON_SEGMENTS.map((segment, index) => describeCronSegment(segment, parts[index]!, t)).join(
    t ? t('cron.joiner') : fallback('cron.joiner'),
  );
}
