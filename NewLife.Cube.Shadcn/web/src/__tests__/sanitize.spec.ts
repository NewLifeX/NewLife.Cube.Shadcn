// 安全清理与上传限制
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { humanSize, sanitizeHtml, sanitizeRichTextHtml, sanitizeUrl, validateUpload } from '@/lib/sanitize';
import { sanitizeRichFields } from '@/lib/richText';

describe('HTML 清理', () => {
  it('移除脚本标签、事件属性与危险协议', () => {
    const dirty = '<p onclick="steal()">hi</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">x</a>';
    const clean = sanitizeHtml(dirty);
    expect(clean).not.toMatch(/script/i);
    expect(clean).not.toMatch(/onerror|onclick/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).toContain('<p>hi</p>');
  });

  it('保留常规排版标签与安全链接', () => {
    const html = '<div><strong>标题</strong><a href="https://example.com/x">链接</a></div>';
    expect(sanitizeHtml(html)).toContain('<strong>标题</strong>');
    expect(sanitizeHtml(html)).toContain('href="https://example.com/x"');
  });

  it('链接白名单', () => {
    expect(sanitizeUrl('https://a.com')).toBe('https://a.com');
    expect(sanitizeUrl('/Admin/User')).toBe('/Admin/User');
    expect(sanitizeUrl('java\nscript:alert(1)')).toBe('');
    expect(sanitizeUrl('data:text/html,<script>')).toBe('');
  });

  it('富文本按标签白名单重建，丢弃图片/样式/未知标签', () => {
    const dirty = '<p onclick="x()"><b>Hi</b><img src="x" onerror="y"><span style="color:red">红</span><marquee>滚</marquee></p><script>1</script>';
    const clean = sanitizeRichTextHtml(dirty);
    expect(clean).toBe('<p><b>Hi</b><span>红</span>滚</p>');
    expect(clean).not.toMatch(/onclick|onerror|style|img|marquee|script/i);
    expect(sanitizeRichTextHtml('<a href="https://a.com" target="_blank" class="x">链接</a>')).toBe(
      '<a href="https://a.com" target="_blank">链接</a>',
    );
  });

  it('提交前只清理富文本字段，普通文本保持原样', () => {
    const fields = [
      { widget: 'html', field: { name: 'Content', itemType: 'html' } },
      { widget: 'text', field: { name: 'Title', itemType: 'text' } },
    ] as FieldMapping[];
    const model = { content: '<p onclick="x()"><b>Hi</b><script>1</script></p>', title: '<b>原样</b>' };
    const cleaned = sanitizeRichFields(fields, model);
    expect(cleaned.content).toBe('<p><b>Hi</b></p>');
    expect(cleaned.title).toBe('<b>原样</b>');
    const safe = { content: '<p><b>ok</b></p>' };
    expect(sanitizeRichFields(fields, safe)).toBe(safe);
  });
});

describe('上传限制', () => {
  it('大小与类型校验', () => {
    expect(validateUpload({ name: 'a.png', size: 1024, type: 'image/png' }, { accept: 'image/*', maxSize: 2048 }).ok).toBe(true);
    expect(validateUpload({ name: 'a.exe', size: 1024, type: 'application/x-msdownload' }, { accept: 'image/*' }).ok).toBe(false);
    expect(validateUpload({ name: 'a.png', size: 4096, type: 'image/png' }, { maxSize: 2048 }).message).toContain('大小限制');
    expect(validateUpload({ name: 'a.zip', size: 10, type: 'application/zip' }, { accept: '.zip' }).ok).toBe(true);
    expect(humanSize(1536)).toBe('1.5 KB');
  });
});
