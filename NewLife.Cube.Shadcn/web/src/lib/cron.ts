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

/** 英文星期缩写 → 数字（SUN 兼容 0/7 两种约定，统一为 0） */
const WEEK_MAP: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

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

/** 把一段文本里的星期缩写替换为数字（只处理整段中出现的字母） */
export function normalizeWeekTokens(segment: string): string {
  return segment.replace(/[A-Za-z]+/g, (word) => WEEK_MAP[word.toUpperCase()] ?? word);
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
    // 带缩写（MON）时先归一为数字再取名，避免预览里露出英文缩写
    const normalized = WEEK_LABEL_KEYS[normalizeWeekTokens(value)];
    return normalized && t ? t(normalized) : (normalized ? fallback(normalized) : value);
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

  if (segment === 'week' && value === '?') return tr('cron.anyWeek');
  if (value === '*') return tr('cron.everyUnit', { unit });
  if (value === '?') return tr('cron.anyUnit', { unit });

  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return tr('cron.everyStep', { step: step[1]!, unit });

  const range = /^(\S+)-(\S+)$/.exec(value);
  if (range) {
    const from = segment === 'week' ? weekName(range[1]!, t) : range[1]!;
    const to = segment === 'week' ? weekName(range[2]!, t) : range[2]!;
    return tr('cron.rangeUnit', { from, to, unit });
  }

  const list = value.split(',');
  if (list.length > 1) {
    const names = list.map((item) => (segment === 'week' ? weekName(item, t) : item));
    return tr('cron.listUnit', { list: names.join(' / '), unit });
  }

  if (segment === 'week') return weekName(value, t);
  return tr('cron.atUnit', { value, unit });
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
