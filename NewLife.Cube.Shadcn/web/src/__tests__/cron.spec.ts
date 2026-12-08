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

  it('枚举、步进与独立项 7 归一到数字（区间右端点保留 7，不产出倒序区间）', () => {
    expect(normalizeCron('0 0 9 ? * MON,WED')).toBe('0 0 9 ? * 1,3');
    expect(normalizeCron('0 0 9 ? * SUN/2')).toBe('0 0 9 ? * 0/2');
    expect(normalizeCron('0 0 9 ? * 7')).toBe('0 0 9 ? * 0');
    expect(normalizeCron('0 0 9 ? * 5-7')).toBe('0 0 9 ? * 5-7');
    expect(normalizeCron('0 0 9 ? * 1-7')).toBe('0 0 9 ? * 1-7');
    expect(normalizeCron('0 0 9 ? * 1,7')).toBe('0 0 9 ? * 1,0');
    expect(normalizeCron('0 0 9 ? * MON#2')).toBe('0 0 9 ? * 1#2');
  });

  it('缩写归一产生的跨周界区间写回 7，不产生倒序', () => {
    expect(normalizeCron('0 0 9 ? * SAT-SUN')).toBe('0 0 9 ? * 6-7');
    expect(normalizeCron('0 0 9 ? * MON-SUN')).toBe('0 0 9 ? * 1-7');
    // 原本就合法的小区间不受影响
    expect(normalizeCron('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
  });

  it('归一结果不含倒序区间（a-b 必须 a<=b）', () => {
    const inputs = [
      '0 0 9 ? * 5-7',
      '0 0 9 ? * 1-7',
      '0 0 9 ? * 7',
      '0 0 9 ? * MON-FRI',
      '0 0 9 ? * 1,7',
      '0 0 9 ? * 0-6',
      '0 0 9 ? * SAT-SUN',
    ];
    for (const input of inputs) {
      const expr = normalizeCron(input);
      const week = expr.split(' ')[5] ?? '';
      // 逗号分隔的每一项：不含区间就跳过；含区间要求 a<=b
      for (const item of week.split(',')) {
        const range = /^(\d+)-(\d+)$/.exec(item);
        if (range) {
          expect(Number(range[1]), `${input} -> ${expr} 出现倒序区间 ${item}`).toBeLessThanOrEqual(Number(range[2]));
        }
      }
      // 星期段不应残留英文缩写
      expect(week, `${input} -> ${expr}`).not.toMatch(/[A-Za-z]{3}/);
    }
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

  it('星期缩写与选择符不残留英文', () => {
    expect(describeCronSegment('week', 'MON-FRI')).toBe('星期 周一 到 周五');
    expect(describeCronSegment('week', 'MON,WED')).toBe('星期 周一 / 周三');
    expect(describeCronSegment('week', 'SUN/2')).toBe('周日（0/2）');
    expect(describeCronSegment('week', '7')).toBe('周日');
    expect(describeCronSegment('week', '5-7')).toBe('星期 周五 到 周日');
    expect(describeCronSegment('week', 'MON#2')).toBe('周一（1#2）');  });

  it('完整表达式给出预览，段数不足返回空串', () => {
    const summary = describeCron('0 0 9 * * MON');
    expect(summary).toContain('周一');
    expect(summary).toContain('时 9');
    expect(summary).not.toContain('MON');
    expect(describeCron('0 0 9')).toBe('');
  });});
