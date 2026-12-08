// Cron 表达式规则（SPA-34r）
import { describe, expect, it } from 'vitest';
import {
  cronSegmentsOf,
  describeCron,
  describeCronSegment,
  isCompleteCron,
  normalizeCron,
  setCronSegment,
  splitCron,
} from '@/lib/cron';

describe('Cron 归一（SPA-34r）', () => {
  it('星期英文缩写归一为数字', () => {
    expect(normalizeCron('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCron('0 0 9 * * sun')).toBe('0 0 9 * * 0');
    expect(normalizeCron(' 0  30 2  * * * ')).toBe('0 30 2 * * *');
  });

  it('只归一星期段，日/月段里的字母保持原样', () => {
    expect(normalizeCron('0 0 9 MON * TUE')).toBe('0 0 9 MON * 2');
  });

  it('段数判定与六段展开', () => {
    expect(isCompleteCron('0 0 9 * * *')).toBe(true);
    expect(isCompleteCron('0 0 9 * *')).toBe(false);
    expect(splitCron('0 0 9')).toEqual(['0', '0', '9']);
    expect(cronSegmentsOf('0 0 9')).toEqual(['0', '0', '9', '*', '*', '*']);
  });

  it('修改单段返回新表达式，空值回落通配', () => {
    expect(setCronSegment('0 0 9 * * MON', 0, '5')).toBe('5 0 9 * * 1');
    expect(setCronSegment('0 0 9 * * *', 1, '')).toBe('0 * 9 * * *');
  });
});

describe('Cron 人话预览', () => {
  it('常见写法逐段翻译', () => {
    expect(describeCronSegment('minute', '*/5')).toBe('每 5 分');
    expect(describeCronSegment('hour', '9')).toBe('时 9');
    // 星期区间用整词（周一～周五），比裸数字更容易核对
    expect(describeCronSegment('week', '1-5')).toBe('星期 周一 到 周五');
    expect(describeCronSegment('week', '?')).toBe('任意星期');
  });

  it('完整表达式给出预览，段数不足返回空串', () => {
    const summary = describeCron('0 0 9 * * MON');
    expect(summary).toContain('周一');
    expect(summary).toContain('时 9');
    expect(describeCron('0 0 9')).toBe('');
  });});
