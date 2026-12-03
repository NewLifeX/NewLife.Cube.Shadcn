// 界面语言与词条占位替换
import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, normalizeLanguage, setLanguage, translate } from '@/lib/i18n';

afterEach(() => setLanguage('zh-CN'));

describe('界面语言', () => {
  it('规范化语言标识', () => {
    expect(normalizeLanguage('en-US')).toBe('en-US');
    expect(normalizeLanguage('en')).toBe('en-US');
    expect(normalizeLanguage('zh-TW')).toBe('zh-CN');
    expect(normalizeLanguage(undefined)).toBe('zh-CN');
    expect(normalizeLanguage('fr-FR')).toBe('en-US');
  });

  it('中文原样返回，英文按词条翻译并替换占位', () => {
    setLanguage('zh-CN');
    expect(translate('保存')).toBe('保存');
    expect(translate('共 {0} 条', 3)).toBe('共 3 条');

    setLanguage('en-US');
    expect(getLanguage()).toBe('en-US');
    expect(translate('保存')).toBe('Save');
    expect(translate('共 {0} 条', 3)).toBe('3 items');
    // 未收录词条回退原文
    expect(translate('未收录的词条')).toBe('未收录的词条');
  });
});
